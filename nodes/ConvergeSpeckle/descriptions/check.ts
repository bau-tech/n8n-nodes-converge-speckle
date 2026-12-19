import type { INodeProperties } from 'n8n-workflow';

import { modelLocator, paging, projectLocator, show, text } from './common';

/** The second model of a check between two models. */
export const compareModel = (displayOptions: INodeProperties['displayOptions']): INodeProperties => ({
	...modelLocator(displayOptions),
	displayName: 'Compare With Model',
	name: 'compareModelId',
	required: false,
	description: 'Leave empty to check the model against itself',
});

export const clashRulesField = (
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties => ({
	displayName: 'Rules',
	name: 'rules',
	type: 'fixedCollection',
	typeOptions: { multipleValues: true },
	placeholder: 'Add Rule',
	default: { rule: [{ selectorA: 'IfcElement', mode: 'collision' }] },
	displayOptions,
	options: [
		{
			displayName: 'Rule',
			name: 'rule',
			values: [
				{
					displayName: 'Clearance (M)',
					name: 'clearance',
					type: 'number',
					default: 0.1,
					description: 'The minimum distance, used by the Clearance mode',
				},
				{
					displayName: 'Mode',
					name: 'mode',
					type: 'options',
					options: [
						{ name: 'Clearance (Minimum Distance)', value: 'clearance' },
						{ name: 'Collision (Overlapping Solids)', value: 'collision' },
						{ name: 'Duplicates (Same Element Twice)', value: 'duplicates' },
						{ name: 'Intersection (Crossing Faces)', value: 'intersection' },
					],
					default: 'collision',
				},
				{ displayName: 'Name', name: 'name', type: 'string', default: '' },
				{
					displayName: 'Selector A',
					name: 'selectorA',
					type: 'string',
					default: '',
					placeholder: 'e.g. IfcWall',
					description: 'IFC classes or an IfcOpenShell selector for the first group',
				},
				{
					displayName: 'Selector B',
					name: 'selectorB',
					type: 'string',
					default: '',
					placeholder: 'e.g. IfcPipeSegment',
					description: 'The second group. Leave empty to check group A against itself.',
				},
				{
					displayName: 'Tolerance (M)',
					name: 'tolerance',
					type: 'number',
					typeOptions: { numberPrecision: 3 },
					default: 0.01,
					description: 'Used by the Intersection and Duplicates modes',
				},
			],
		},
	],
});

export const idsFileField = (
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties => ({
	displayName: 'IDS File Name or ID',
	name: 'specId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getIdsFiles', loadOptionsDependsOn: ['modelId.value'] },
	required: true,
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	displayOptions,
});

function waitFields(resource: string): INodeProperties[] {
	return [
		{
			displayName: 'Wait for Completion',
			name: 'wait',
			type: 'boolean',
			default: true,
			description: 'Whether to wait until the check has finished and return its result',
			displayOptions: show(resource, ['run']),
		},
		{
			displayName: 'Timeout (Seconds)',
			name: 'timeout',
			type: 'number',
			typeOptions: { minValue: 10 },
			default: 600,
			description: 'How long to wait for the check before giving up',
			displayOptions: { show: { resource: [resource], operation: ['run'], wait: [true] } },
		},
	];
}

export const clashProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('clash'),
		options: [
			{ name: 'Get Job', value: 'getJob', action: 'Get the progress of a clash check' },
			{ name: 'Get Run', value: 'getRun', action: 'Get a saved clash check' },
			{ name: 'Get Runs', value: 'getRuns', action: 'Get the saved clash checks of a model' },
			{ name: 'Review', value: 'review', action: 'Accept or reopen clashes' },
			{ name: 'Run', value: 'run', action: 'Run a clash check' },
		],
		default: 'run',
	},
	projectLocator(show('clash')),
	modelLocator(show('clash')),
	compareModel(show('clash', ['getRun', 'getRuns', 'review', 'run'])),
	clashRulesField(show('clash', ['run'])),
	...waitFields('clash'),
	text('Job ID', 'jobId', show('clash', ['getJob'])),
	text('Run ID', 'runId', show('clash', ['getRun'])),
	{
		displayName: 'One Item per Clash',
		name: 'split',
		type: 'boolean',
		default: false,
		description: 'Whether to return each clash as its own item instead of the whole result',
		displayOptions: show('clash', ['getJob', 'getRun', 'run']),
	},
	...paging('clash', ['getRuns']),
	text('Clash Keys', 'clashKeys', show('clash', ['review']), {
		description: 'The clash_key of one or more clashes, separated by commas',
	}),
	{
		displayName: 'Review Fields',
		name: 'reviewFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('clash', ['review']),
		options: [
			{ displayName: 'Issue ID', name: 'topic_guid', type: 'string', default: '' },
			{ displayName: 'Note', name: 'note', type: 'string', default: '' },
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				options: [
					{ name: 'Accepted', value: 'accepted' },
					{ name: 'Open', value: 'open' },
				],
				default: 'accepted',
			},
		],
	},
];

export const idsProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('ids'),
		options: [
			{ name: 'Get Files', value: 'getFiles', action: 'Get the IDS files of a model' },
			{ name: 'Get Job', value: 'getJob', action: 'Get the progress of an IDS check' },
			{ name: 'Get Latest Results', value: 'getLatest', action: 'Get the latest IDS results' },
			{ name: 'Run', value: 'run', action: 'Check a model against an IDS file' },
			{ name: 'Upload File', value: 'upload', action: 'Upload an IDS file' },
		],
		default: 'run',
	},
	projectLocator(show('ids')),
	modelLocator(show('ids')),
	idsFileField(show('ids', ['run'])),
	...waitFields('ids'),
	text('Job ID', 'jobId', show('ids', ['getJob'])),
	{
		displayName: 'One Item per Failure',
		name: 'split',
		type: 'boolean',
		default: false,
		description: 'Whether to return each failed element as its own item instead of the report',
		displayOptions: show('ids', ['getJob', 'run']),
	},
	text('Input Binary Field', 'binaryPropertyName', show('ids', ['upload']), {
		default: 'data',
		hint: 'The name of the input field containing the .ids file',
	}),
	{
		displayName: 'File Name',
		name: 'fileName',
		type: 'string',
		default: '',
		description: 'Leave empty to keep the name of the input file',
		displayOptions: show('ids', ['upload']),
	},
];
