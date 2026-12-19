import type { INodeProperties } from 'n8n-workflow';

import { clashRulesField, compareModel, idsFileField } from './check';
import { modelLocator, projectLocator, show, text } from './common';

/** Shown when generating one of these report types. */
const only = (...reportType: string[]) => ({
	show: { resource: ['report'], operation: ['generate'], reportType },
});

export const reportProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('report'),
		options: [
			{ name: 'Generate', value: 'generate', action: 'Generate a report' },
			{ name: 'Get Types', value: 'getTypes', action: 'Get the report types' },
		],
		default: 'generate',
	},
	{
		displayName: 'Report Type Name or ID',
		name: 'reportType',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getReportTypes' },
		required: true,
		default: 'documents',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: show('report', ['generate']),
	},
	projectLocator(show('report', ['generate'])),
	{
		...modelLocator({
			show: { resource: ['report'], operation: ['generate'] },
			hide: { reportType: ['documents', 'meeting'] },
		}),
	},
	{
		...compareModel(only('changes', 'clashes')),
		description: 'Needed for a Model Change Report; optional for a Clash Detection Report',
	},
	clashRulesField(only('clashes')),
	idsFileField(only('ids')),
	{
		displayName: 'Since',
		name: 'since',
		type: 'dateTime',
		default: '',
		description: 'The start of the period a meeting pack covers. Empty lets Converge choose.',
		displayOptions: only('meeting'),
	},
	{
		displayName: 'Format',
		name: 'format',
		type: 'options',
		options: [
			{ name: 'DOCX', value: 'docx' },
			{ name: 'PDF', value: 'pdf' },
			{ name: 'XLSX', value: 'xlsx' },
		],
		default: 'pdf',
		displayOptions: show('report', ['generate']),
	},
	{
		displayName: 'Save to Documents',
		name: 'store',
		type: 'boolean',
		default: false,
		description:
			'Whether to file the report in the project documents instead of returning the file',
		displayOptions: show('report', ['generate']),
	},
	{
		displayName: 'Folder',
		name: 'folderPath',
		type: 'string',
		default: '',
		placeholder: 'e.g. reports/2026',
		description: 'Folder inside WIP. Leave empty for the top level.',
		displayOptions: { show: { resource: ['report'], operation: ['generate'], store: [true] } },
	},
	{
		displayName: 'File Name',
		name: 'fileName',
		type: 'string',
		default: '',
		description: 'Leave empty for a name with the report type and time',
		displayOptions: show('report', ['generate']),
	},
	text(
		'Put Output File in Field',
		'outputField',
		{ show: { resource: ['report'], operation: ['generate'], store: [false] } },
		{ default: 'data' },
	),
];
