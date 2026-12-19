import type { INodeProperties } from 'n8n-workflow';

import { modelLocator, paging, projectLocator, show, text } from './common';

export const drawingProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('drawing'),
		options: [
			{ name: 'Generate', value: 'generate', action: 'Generate drawings from a model' },
			{ name: 'Get Job', value: 'getJob', action: 'Get the progress of a drawing job' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many drawings' },
			{ name: 'Get Register', value: 'getRegister', action: 'Get the drawing register' },
		],
		default: 'getAll',
	},
	projectLocator(show('drawing')),
	modelLocator(show('drawing', ['generate', 'getJob'])),

	// Generate
	{
		displayName: 'Views',
		name: 'views',
		type: 'multiOptions',
		options: [
			{ name: 'Elevations', value: 'elevations' },
			{ name: 'Floor Plans', value: 'plans' },
			{ name: 'Sections', value: 'sections' },
		],
		default: ['plans'],
		required: true,
		displayOptions: show('drawing', ['generate']),
	},
	{
		displayName: 'Storey Names or IDs',
		name: 'storeys',
		type: 'multiOptions',
		typeOptions: { loadOptionsMethod: 'getStoreys', loadOptionsDependsOn: ['modelId.value'] },
		default: [],
		description:
			'The storeys to draw floor plans of; leave empty for all. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: show('drawing', ['generate']),
	},
	{
		displayName: 'Wait for Completion',
		name: 'wait',
		type: 'boolean',
		default: true,
		description: 'Whether to wait until the drawings are made and return them',
		displayOptions: show('drawing', ['generate']),
	},
	{
		displayName: 'Options',
		name: 'drawingOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show('drawing', ['generate']),
		options: [
			{
				displayName: 'Ceiling Plans',
				name: 'ceiling_plans',
				type: 'boolean',
				default: false,
				description: 'Whether to add a ceiling plan of each storey that gets a floor plan',
			},
			{
				displayName: 'Keep Updated',
				name: 'keep_updated',
				type: 'boolean',
				default: false,
				description: 'Whether to redraw the set when a new version of the model arrives',
			},
			{
				displayName: 'Mark Open Issues',
				name: 'issues',
				type: 'boolean',
				default: false,
				description: 'Whether to add coordination plans showing clashes, issues and IDS failures',
			},
			{
				displayName: 'Paper',
				name: 'paper',
				type: 'options',
				options: [
					{ name: 'A0', value: 'A0' },
					{ name: 'A1', value: 'A1' },
					{ name: 'A2', value: 'A2' },
					{ name: 'A3', value: 'A3' },
					{ name: 'A4', value: 'A4' },
				],
				default: 'A3',
			},
			{
				displayName: 'Scale',
				name: 'scale',
				type: 'options',
				options: [
					{ name: '1:100', value: 100 },
					{ name: '1:1000', value: 1000 },
					{ name: '1:20', value: 20 },
					{ name: '1:200', value: 200 },
					{ name: '1:2000', value: 2000 },
					{ name: '1:250', value: 250 },
					{ name: '1:50', value: 50 },
					{ name: '1:500', value: 500 },
				],
				default: 100,
				description: 'Without this option Converge picks the scale that fits',
			},
			{
				displayName: 'Style',
				name: 'style',
				type: 'options',
				options: [
					{ name: 'Fire Safety', value: 'fire-safety' },
					{ name: 'MEP', value: 'mep' },
					{ name: 'Standard', value: 'standard' },
					{ name: 'Structural', value: 'structural' },
				],
				default: 'standard',
			},
			{
				displayName: 'Timeout (Seconds)',
				name: 'timeout',
				type: 'number',
				typeOptions: { minValue: 10 },
				default: 600,
				description: 'How long to wait for the drawings before giving up',
			},
		],
	},

	// Get Job
	text('Job ID', 'jobId', show('drawing', ['getJob'])),

	// Get Many
	...paging('drawing', ['getAll']),
	{
		displayName: 'PDF Only',
		name: 'pdfOnly',
		type: 'boolean',
		default: true,
		description: 'Whether to leave out the DXF files that accompany the drawings',
		displayOptions: show('drawing', ['getAll']),
	},

	// Get Register
	{
		displayName: 'Format',
		name: 'registerFormat',
		type: 'options',
		options: [
			{ name: 'PDF', value: 'pdf' },
			{ name: 'XLSX', value: 'xlsx' },
		],
		default: 'pdf',
		displayOptions: show('drawing', ['getRegister']),
	},
	{
		displayName: 'Model Name',
		name: 'modelName',
		type: 'string',
		default: '',
		description: 'Only drawings of this model, by the name the model list shows. Empty for all.',
		displayOptions: show('drawing', ['getRegister']),
	},
	text('Put Output File in Field', 'outputField', show('drawing', ['getRegister']), {
		default: 'data',
	}),
];
