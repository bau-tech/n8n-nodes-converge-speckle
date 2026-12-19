import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodePropertyOptions,
} from 'n8n-workflow';

import { API, BCF, convergeRequest, listProjects } from './GenericFunctions';

function matches(results: Array<{ name: string; value: string }>, filter?: string) {
	const needle = (filter ?? '').toLowerCase();
	return { results: results.filter((r) => r.name.toLowerCase().includes(needle)) };
}

const current = (ctx: ILoadOptionsFunctions, name: string) =>
	encodeURIComponent(String(ctx.getNodeParameter(name, '', { extractValue: true }) ?? ''));

export async function searchProjects(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const rows = await listProjects(this);
	return matches(
		rows.map((r) => ({
			name: `${r.name ?? r.stream_id} (${r.workspace})`,
			value: String(r.stream_id),
		})),
		filter,
	);
}

export async function searchModels(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const project = current(this, 'projectId');
	if (!project) return { results: [] };
	const rows = (await convergeRequest(
		this,
		'GET',
		`${API}/models/by-stream/${project}`,
	)) as IDataObject[];
	return matches(
		rows.map((r) => ({
			name: `${r.branch_name} (${String(r.ingested_at ?? '').slice(0, 10)})`,
			value: String(r.model_id),
		})),
		filter,
	);
}

export async function searchDocuments(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const project = current(this, 'projectId');
	if (!project) return { results: [] };
	const rows = (await convergeRequest(
		this,
		'GET',
		`${API}/projects/${project}/documents`,
	)) as IDataObject[];
	return matches(
		rows.map((r) => ({ name: `${r.filename} (${r.status})`, value: String(r.doc_id) })),
		filter,
	);
}

export async function getStoreys(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const model = current(this, 'modelId');
	if (!model) return [];
	const options = (await convergeRequest(
		this,
		'GET',
		`${API}/models/${model}/drawings/options`,
	)) as IDataObject;
	return (options.storeys as IDataObject[]).map((s) => ({
		name: String(s.name),
		value: String(s.name),
	}));
}

export async function getIdsFiles(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const model = current(this, 'modelId');
	if (!model) return [];
	const rows = (await convergeRequest(
		this,
		'GET',
		`${API}/models/${model}/ids-specs`,
	)) as IDataObject[];
	return rows.map((r) => ({ name: String(r.filename), value: String(r.spec_id) }));
}

export async function getReportTypes(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	const rows = (await convergeRequest(this, 'GET', `${API}/reports/types`)) as IDataObject[];
	return (
		rows
			// Needs elements picked in the 3D viewer.
			.filter((r) => r.report_type !== 'selection')
			.map((r) => ({ name: String(r.label), value: String(r.report_type) }))
			.sort((a, b) => a.name.localeCompare(b.name))
	);
}

export async function getRecipients(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	const project = current(this, 'projectId');
	if (!project) return [];
	const rows = (await convergeRequest(
		this,
		'GET',
		`${API}/projects/${project}/transmittals/recipients`,
	)) as IDataObject[];
	return rows.map((r) => ({ name: `${r.name} (${r.email})`, value: String(r.guid) }));
}

export async function getPurposeCodes(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	const project = current(this, 'projectId');
	if (!project) return [];
	const answer = (await convergeRequest(
		this,
		'GET',
		`${API}/projects/${project}/cde/purpose-codes`,
	)) as IDataObject;
	return (answer.codes as IDataObject[]).map((c) => ({
		name: `${c.code} ${c.description}`,
		value: String(c.code),
	}));
}

/** The values a model allows for an issue field (BCF extensions). */
async function extension(ctx: ILoadOptionsFunctions, key: string): Promise<INodePropertyOptions[]> {
	const model = current(ctx, 'modelId');
	if (!model) return [];
	const lists = (await convergeRequest(
		ctx,
		'GET',
		`${BCF}/projects/${model}/extensions`,
	)) as IDataObject;
	return ((lists[key] as string[]) ?? []).map((value) => ({ name: value, value }));
}

export async function getTopicTypes(this: ILoadOptionsFunctions) {
	return extension(this, 'topic_type');
}

export async function getTopicStatuses(this: ILoadOptionsFunctions) {
	return extension(this, 'topic_status');
}

export async function getTopicPriorities(this: ILoadOptionsFunctions) {
	return extension(this, 'priority');
}
