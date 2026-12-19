import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

import { documentLocator, paging, projectLocator, show, text } from './common';

const statuses: INodePropertyOptions[] = [
	{ name: 'Archived', value: 'Archived' },
	{ name: 'Published', value: 'Published' },
	{ name: 'Shared', value: 'Shared' },
	{ name: 'WIP', value: 'WIP' },
];

const suitability: INodePropertyOptions[] = [
	{ name: 'A1 Authorized, No Comment', value: 'A1' },
	{ name: 'A2 Authorized With Comments', value: 'A2' },
	{ name: 'B1 Authorized With Reservations', value: 'B1' },
	{ name: 'B2 Partially Authorized, Resubmit', value: 'B2' },
	{ name: 'C1 Published for Client', value: 'C1' },
	{ name: 'D1 Published for Construction', value: 'D1' },
	{ name: 'S0 Work in Progress', value: 'S0' },
	{ name: 'S1 Suitable for Coordination', value: 'S1' },
	{ name: 'S2 Suitable for Information', value: 'S2' },
	{ name: 'S3 Suitable for Review and Comment', value: 'S3' },
	{ name: 'S4 Suitable for Stage Approval', value: 'S4' },
];

export const documentProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('document'),
		options: [
			{ name: 'Download', value: 'download', action: 'Download a document' },
			{ name: 'Get', value: 'get', action: 'Get a document with its history' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many documents' },
			{ name: 'Get Versions', value: 'getVersions', action: 'Get the versions of a document' },
			{ name: 'Move', value: 'move', action: 'Move a document to another status' },
			{
				name: 'Set Classification',
				value: 'setClassification',
				action: 'Set the classification code',
			},
			{ name: 'Set Gate', value: 'setGate', action: 'Review approve or verify a document' },
			{ name: 'Set Suitability', value: 'setSuitability', action: 'Set the suitability code' },
			{ name: 'Upload', value: 'upload', action: 'Upload a document' },
			{ name: 'Upload Version', value: 'uploadVersion', action: 'Upload a new version' },
		],
		default: 'getAll',
	},
	projectLocator(show('document')),
	documentLocator(
		show('document', [
			'download',
			'get',
			'getVersions',
			'move',
			'setClassification',
			'setGate',
			'setSuitability',
			'uploadVersion',
		]),
	),
	...paging('document', ['getAll']),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('document', ['getAll']),
		options: [
			{ displayName: 'File Name Contains', name: 'q', type: 'string', default: '' },
			{ displayName: 'Status', name: 'status', type: 'options', options: statuses, default: 'WIP' },
		],
	},
	{
		displayName: 'Version ID',
		name: 'versionId',
		type: 'string',
		default: '',
		description: 'As Get Versions lists it. Leave empty for the current version.',
		displayOptions: show('document', ['download']),
	},
	text('Put Output File in Field', 'outputField', show('document', ['download']), {
		default: 'data',
	}),
	text('Input Binary Field', 'binaryPropertyName', show('document', ['upload', 'uploadVersion']), {
		default: 'data',
		hint: 'The name of the input field containing the file',
	}),
	{
		displayName: 'File Name',
		name: 'fileName',
		type: 'string',
		default: '',
		description: 'Leave empty to keep the name of the input file',
		displayOptions: show('document', ['upload', 'uploadVersion']),
	},
	{
		displayName: 'Folder',
		name: 'folderPath',
		type: 'string',
		default: '',
		placeholder: 'e.g. reports/2026',
		description: 'Folder inside WIP. Leave empty for the top level.',
		displayOptions: show('document', ['upload']),
	},
	{
		displayName: 'Add Version if Name Exists',
		name: 'addVersion',
		type: 'boolean',
		default: true,
		description:
			'Whether a file with the same name in that folder gets a new version instead of failing',
		displayOptions: show('document', ['upload']),
	},
	{
		displayName: 'Move To',
		name: 'status',
		type: 'options',
		options: statuses,
		default: 'Shared',
		displayOptions: show('document', ['move']),
	},
	{
		displayName: 'Gate',
		name: 'gate',
		type: 'options',
		options: [
			{ name: 'Approve', value: 'approve' },
			{ name: 'Review', value: 'review' },
			{ name: 'Verify', value: 'verify' },
		],
		default: 'review',
		displayOptions: show('document', ['setGate']),
	},
	{
		displayName: 'Withdraw',
		name: 'withdraw',
		type: 'boolean',
		default: false,
		description: 'Whether to take the sign-off back instead of giving it',
		displayOptions: show('document', ['setGate']),
	},
	{
		displayName: 'Suitability Code',
		name: 'suitabilityCode',
		type: 'options',
		options: suitability,
		default: 'S1',
		displayOptions: show('document', ['setSuitability']),
	},
	{
		displayName: 'Classification Code',
		name: 'classificationCode',
		type: 'string',
		default: '',
		description: 'Leave empty to clear it',
		displayOptions: show('document', ['setClassification']),
	},
];
