import type { INodeProperties } from 'n8n-workflow';

import { paging, projectLocator, show, text } from './common';

export const transmittalProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('transmittal'),
		options: [
			{ name: 'Acknowledge', value: 'acknowledge', action: 'Acknowledge a transmittal' },
			{ name: 'Download', value: 'download', action: 'Download a transmittal' },
			{ name: 'Get', value: 'get', action: 'Get a transmittal' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many transmittals' },
			{ name: 'Get Purpose Codes', value: 'getPurposeCodes', action: 'Get the purpose codes' },
			{ name: 'Get Recipients', value: 'getRecipients', action: 'Get the possible recipients' },
			{ name: 'Issue', value: 'issue', action: 'Issue documents to project members' },
		],
		default: 'getAll',
	},
	projectLocator(show('transmittal')),
	text('Transmittal ID', 'transmittalId', show('transmittal', ['acknowledge', 'download', 'get'])),
	...paging('transmittal', ['getAll']),

	// Issue
	text('Document IDs', 'documentIds', show('transmittal', ['issue']), {
		description: 'Shared or Published documents, separated by commas',
	}),
	{
		displayName: 'Recipient Names or IDs',
		name: 'recipients',
		type: 'multiOptions',
		typeOptions: { loadOptionsMethod: 'getRecipients', loadOptionsDependsOn: ['projectId.value'] },
		required: true,
		default: [],
		description:
			'Each gets a notification, and an email unless they turned emails off. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: show('transmittal', ['issue']),
	},
	{
		displayName: 'Purpose Name or ID',
		name: 'purposeCode',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: 'getPurposeCodes',
			loadOptionsDependsOn: ['projectId.value'],
		},
		required: true,
		default: 'FI',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: show('transmittal', ['issue']),
	},
	{
		displayName: 'Message',
		name: 'message',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		displayOptions: show('transmittal', ['issue']),
	},
	{
		displayName: 'Response Due',
		name: 'responseDue',
		type: 'dateTime',
		default: '',
		displayOptions: show('transmittal', ['issue']),
	},

	// Download
	{
		displayName: 'What to Download',
		name: 'part',
		type: 'options',
		options: [
			{ name: 'Cover Sheet', value: 'cover' },
			{ name: 'One Document', value: 'item' },
			{ name: 'Package (ZIP)', value: 'package' },
		],
		default: 'package',
		displayOptions: show('transmittal', ['download']),
	},
	{
		displayName: 'Document Position',
		name: 'position',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 0,
		description: 'The position of the document as Get lists it. The first one is 0.',
		displayOptions: { show: { resource: ['transmittal'], operation: ['download'], part: ['item'] } },
	},
	text('Put Output File in Field', 'outputField', show('transmittal', ['download']), {
		default: 'data',
	}),
];
