import type { INodeProperties } from 'n8n-workflow';

export function show(resource: string, operation?: string[]) {
	return { show: { resource: [resource], ...(operation ? { operation } : {}) } };
}

export function locator(
	displayName: string,
	name: string,
	searchListMethod: string,
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties {
	return {
		displayName,
		name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod, searchable: true },
			},
			{ displayName: 'By ID', name: 'id', type: 'string' },
		],
	};
}

export const projectLocator = (displayOptions: INodeProperties['displayOptions']) =>
	locator('Project', 'projectId', 'searchProjects', displayOptions);

export const modelLocator = (displayOptions: INodeProperties['displayOptions']) =>
	locator('Model', 'modelId', 'searchModels', displayOptions);

export const documentLocator = (displayOptions: INodeProperties['displayOptions']) =>
	locator('Document', 'documentId', 'searchDocuments', displayOptions);

export function paging(resource: string, operation: string[]): INodeProperties[] {
	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			description: 'Whether to return all results or only up to a given limit',
			displayOptions: show(resource, operation),
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 50,
			description: 'Max number of results to return',
			displayOptions: { show: { resource: [resource], operation, returnAll: [false] } },
		},
	];
}

export function text(
	displayName: string,
	name: string,
	displayOptions: INodeProperties['displayOptions'],
	extra: Partial<INodeProperties> = {},
): INodeProperties {
	return {
		displayName,
		name,
		type: 'string',
		default: '',
		required: true,
		displayOptions,
		...extra,
	} as INodeProperties;
}
