import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { modelLocator, projectLocator } from './descriptions/common';
import { API, BCF, convergeRequest, drawingsOf, listProjects } from './GenericFunctions';
import { searchModels, searchProjects } from './methods';

const WEBHOOKS = `${API}/webhooks`;

/** What Converge calls each event of this node. Drawings are documents there. */
const SERVER_EVENT: Record<string, string> = {
	documentChanged: 'document',
	drawingChanged: 'document',
	issueChanged: 'issue',
	modelReady: 'model_ready',
	notification: 'notification',
	newModel: 'model',
	newProject: 'project',
};

function subscription(ctx: IHookFunctions) {
	const chosen = (name: string) =>
		String(ctx.getNodeParameter(name, '', { extractValue: true }) ?? '').trim();
	const event = SERVER_EVENT[ctx.getNodeParameter('event') as string];
	const project = event === 'notification' || event === 'project' ? null : chosen('projectId');
	if (project === '') throw new NodeOperationError(ctx.getNode(), 'Choose a project');
	return {
		url: ctx.getNodeWebhookUrl('default') as string,
		event,
		project_id: project,
		model_id: (event === 'issue' && chosen('modelId')) || null,
	};
}

const same = (hook: IDataObject, wanted: ReturnType<typeof subscription>) =>
	hook.url === wanted.url &&
	hook.event === wanted.event &&
	(hook.project_id ?? null) === wanted.project_id &&
	(hook.model_id ?? null) === wanted.model_id;

/** Whether the call really comes from Converge: signed with this webhook's secret, and recent. */
function signed(ctx: IWebhookFunctions, rawBody: Buffer): boolean {
	const secret = String(ctx.getWorkflowStaticData('node').secret ?? '');
	const headers = ctx.getHeaderData() as IDataObject;
	const timestamp = String(headers['x-converge-timestamp'] ?? '');
	if (!secret || Math.abs(Date.now() / 1000 - Number(timestamp || 0)) > 300) return false;
	const expected = Buffer.from(
		`sha256=${createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex')}`,
	);
	const given = Buffer.from(String(headers['x-converge-signature'] ?? ''));
	return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The thing a call is about, read with this credential. Nothing when it may not see it. */
async function itemFor(
	ctx: IWebhookFunctions,
	event: string,
	body: IDataObject,
): Promise<IDataObject | undefined> {
	const id = String(body.id);
	const list = async (path: string, qs?: IDataObject) =>
		(await convergeRequest(ctx, 'GET', `${API}${path}`, { qs })) as IDataObject[];

	if (event === 'notification') {
		const rows = await list('/notifications', { limit: 200 });
		return rows.find((row) => String(row.id) === id);
	}
	if (event === 'newProject') {
		return (await listProjects(ctx)).find((row) => String(row.stream_id) === id);
	}
	const project = encodeURIComponent(String(body.projectId));
	if (event === 'newModel') {
		// Not analysed yet, so only the Speckle server knows it.
		const answer = (await convergeRequest(ctx, 'POST', `${API}/speckle-proxy/graphql`, {
			body: {
				query:
					'query($project: String!, $model: String!) { project(id: $project) ' +
					'{ model(id: $model) { id name description createdAt } } }',
				variables: { project: body.projectId, model: id },
			},
		})) as { data?: { project?: { model?: IDataObject } } };
		const model = answer.data?.project?.model;
		return model ? { ...model, projectId: body.projectId } : undefined;
	}
	if (event === 'issueChanged') {
		// The BCF API knows an issue by the model it belongs to.
		const topic = (await convergeRequest(
			ctx,
			'GET',
			`${BCF}/projects/${encodeURIComponent(String(body.modelId))}/topics/${encodeURIComponent(id)}`,
		)) as IDataObject;
		return { ...topic, change: body.change };
	}
	if (event === 'modelReady') {
		const rows = await list(`/models/by-stream/${project}`);
		return rows.find((row) => String(row.model_id) === id);
	}
	const row = (await list(`/projects/${project}/documents`)).find((r) => String(r.doc_id) === id);
	if (!row) return undefined;
	if (
		event === 'drawingChanged' &&
		!drawingsOf([row], ctx.getNodeParameter('pdfOnly', true) as boolean).length
	) {
		return undefined;
	}
	const wanted = ctx.getNodeParameter('changes') as string[];
	const changes = body.changes as string[];
	if (!changes.some((change) => wanted.includes(change))) return undefined;
	return { ...row, changes, previousStatus: body.previousStatus };
}

export class ConvergeSpeckleTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Converge Speckle Trigger',
		name: 'convergeSpeckleTrigger',
		icon: 'file:converge.svg',
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts a workflow when something changes in Converge (converge.ing)',
		defaults: { name: 'Converge Speckle Trigger' },
		usableAsTool: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'convergeSpeckleApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Document Changed', value: 'documentChanged' },
					{ name: 'Drawing Changed', value: 'drawingChanged' },
					{ name: 'Issue Created or Updated', value: 'issueChanged' },
					{ name: 'Model Ready', value: 'modelReady' },
					{ name: 'New Model', value: 'newModel' },
					{ name: 'New Notification', value: 'notification' },
					{ name: 'New Project', value: 'newProject' },
				],
				default: 'documentChanged',
			},
			projectLocator({ hide: { event: ['notification', 'newProject'] } }),
			{
				...modelLocator({ show: { event: ['issueChanged'] } }),
				required: false,
				description: 'Leave empty to watch the issues of every model in the project',
			},
			{
				displayName: 'Changes',
				name: 'changes',
				type: 'multiOptions',
				options: [
					{ name: 'New Document', value: 'new' },
					{ name: 'New Version', value: 'newVersion' },
					{ name: 'Sign-Off or Suitability', value: 'signOff' },
					{ name: 'Status', value: 'status' },
				],
				default: ['new', 'newVersion', 'status'],
				displayOptions: { show: { event: ['documentChanged', 'drawingChanged'] } },
			},
			{
				displayName: 'PDF Only',
				name: 'pdfOnly',
				type: 'boolean',
				default: true,
				description: 'Whether to leave out the DXF files that accompany the drawings',
				displayOptions: { show: { event: ['drawingChanged'] } },
			},
		],
	};

	methods = { listSearch: { searchProjects, searchModels } };

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (!data.webhookId || !data.secret) return false;
				const wanted = subscription(this);
				const hooks = (await convergeRequest(this, 'GET', WEBHOOKS)) as IDataObject[];
				return hooks.some((hook) => hook.webhook_id === data.webhookId && same(hook, wanted));
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const wanted = subscription(this);
				// One left over for this address has a secret nobody remembers: replace it.
				const hooks = (await convergeRequest(this, 'GET', WEBHOOKS)) as IDataObject[];
				for (const hook of hooks.filter((h) => h.url === wanted.url)) {
					await convergeRequest(this, 'DELETE', `${WEBHOOKS}/${String(hook.webhook_id)}`);
				}
				const created = (await convergeRequest(this, 'POST', WEBHOOKS, {
					body: wanted,
				})) as IDataObject;
				data.webhookId = created.webhook_id;
				data.secret = created.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.webhookId) {
					const hooks = (await convergeRequest(this, 'GET', WEBHOOKS)) as IDataObject[];
					if (hooks.some((hook) => hook.webhook_id === data.webhookId)) {
						await convergeRequest(this, 'DELETE', `${WEBHOOKS}/${String(data.webhookId)}`);
					}
				}
				delete data.webhookId;
				delete data.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject() as ReturnType<
			IWebhookFunctions['getRequestObject']
		> & { rawBody?: Buffer; readRawBody?: () => Promise<void> };
		if (!request.rawBody) await request.readRawBody?.();
		if (!request.rawBody || !signed(this, request.rawBody)) {
			this.getResponseObject().status(401).send('Bad signature');
			return { noWebhookResponse: true };
		}
		const item = await itemFor(
			this,
			this.getNodeParameter('event') as string,
			this.getBodyData() as IDataObject,
		);
		return item ? { workflowData: [this.helpers.returnJsonArray([item])] } : {};
	}
}
