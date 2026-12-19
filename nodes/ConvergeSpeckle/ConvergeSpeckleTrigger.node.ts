import type {
	IDataObject,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { modelLocator, projectLocator } from './descriptions/common';
import { API, BCF, convergeRequest } from './GenericFunctions';
import { searchModels, searchProjects } from './methods';
import { diffDocuments, diffIssues, diffModels, diffNotifications, type Diff } from './triggerDiff';

/** All issues of the chosen model, or of every model in the project. */
async function issues(ctx: IPollFunctions, project: string, model: string): Promise<IDataObject[]> {
	const models = model
		? [model]
		: (
				(await convergeRequest(ctx, 'GET', `${API}/models/by-stream/${project}`)) as IDataObject[]
			).map((row) => encodeURIComponent(String(row.model_id)));
	const out: IDataObject[] = [];
	for (const id of models) {
		for (let skip = 0; ; skip += 500) {
			const rows = (await convergeRequest(ctx, 'GET', `${BCF}/projects/${id}/topics`, {
				qs: { $top: 500, $skip: skip },
			})) as IDataObject[];
			out.push(...rows);
			if (rows.length < 500) break;
		}
	}
	return out;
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
		polling: true,
		usableAsTool: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'convergeSpeckleApi', required: true }],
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
					{ name: 'New Notification', value: 'notification' },
				],
				default: 'documentChanged',
			},
			projectLocator({ hide: { event: ['notification'] } }),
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
				description: 'Whether to leave out the DXF and CSV files that accompany the drawings',
				displayOptions: { show: { event: ['drawingChanged'] } },
			},
		],
	};

	methods = { listSearch: { searchProjects, searchModels } };

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const event = this.getNodeParameter('event') as string;
		const chosen = (name: string) =>
			encodeURIComponent(
				String(this.getNodeParameter(name, '', { extractValue: true }) ?? '').trim(),
			);
		const project = event === 'notification' ? '' : chosen('projectId');
		if (event !== 'notification' && !project) {
			throw new NodeOperationError(this.getNode(), 'Choose a project');
		}
		const model = event === 'issueChanged' ? chosen('modelId') : '';

		// What was seen belongs to one event, project and model: changing any starts over.
		const data = this.getWorkflowStaticData('node');
		const key = `${event}:${project}:${model}`;
		const previous = data.key === key ? (data.seen as IDataObject | undefined) : undefined;

		let diff: Diff;
		if (event === 'notification') {
			const rows = (await convergeRequest(this, 'GET', `${API}/notifications`, {
				qs: { limit: 200 },
			})) as IDataObject[];
			diff = diffNotifications(rows, previous);
		} else if (event === 'issueChanged') {
			diff = diffIssues(await issues(this, project, model), previous);
		} else if (event === 'modelReady') {
			const rows = (await convergeRequest(
				this,
				'GET',
				`${API}/models/by-stream/${project}`,
			)) as IDataObject[];
			diff = diffModels(rows, previous);
		} else {
			let rows = (await convergeRequest(
				this,
				'GET',
				`${API}/projects/${project}/documents`,
			)) as IDataObject[];
			if (event === 'drawingChanged') {
				const pdfOnly = this.getNodeParameter('pdfOnly', true) as boolean;
				rows = rows.filter(
					(row) =>
						row.doc_type === 'drawing' &&
						(!pdfOnly || String(row.filename).toLowerCase().endsWith('.pdf')),
				);
			}
			diff = diffDocuments(rows, previous, this.getNodeParameter('changes') as string[]);
		}

		// A test run shows an example and leaves the remembered state alone.
		if (this.getMode() === 'manual') {
			return diff.sample ? [this.helpers.returnJsonArray([diff.sample])] : null;
		}

		data.key = key;
		data.seen = diff.seen;
		// The first poll only takes stock, so existing data does not flood the workflow.
		if (!previous || !diff.changed.length) return null;
		return [this.helpers.returnJsonArray(diff.changed)];
	}
}
