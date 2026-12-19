import type { INodeProperties } from 'n8n-workflow';

import { modelLocator, paging, projectLocator, show, text } from './common';

function choice(displayName: string, name: string, method: string): INodeProperties {
	return {
		displayName,
		name,
		type: 'options',
		typeOptions: { loadOptionsMethod: method, loadOptionsDependsOn: ['modelId.value'] },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	};
}

const fields: INodeProperties[] = [
	{ displayName: 'Assigned To (Email)', name: 'assigned_to', type: 'string', default: '' },
	{ displayName: 'Description', name: 'description', type: 'string', default: '' },
	{ displayName: 'Due Date', name: 'due_date', type: 'dateTime', default: '' },
	choice('Priority Name or ID', 'priority', 'getTopicPriorities'),
	choice('Status Name or ID', 'topic_status', 'getTopicStatuses'),
	choice('Type Name or ID', 'topic_type', 'getTopicTypes'),
];

export const issueProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('issue'),
		options: [
			{ name: 'Add Comment', value: 'addComment', action: 'Add a comment to an issue' },
			{ name: 'Create', value: 'create', action: 'Create an issue' },
			{ name: 'Get', value: 'get', action: 'Get an issue' },
			{ name: 'Get Comments', value: 'getComments', action: 'Get the comments of an issue' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many issues' },
			{ name: 'Update', value: 'update', action: 'Update an issue' },
		],
		default: 'getAll',
	},
	projectLocator(show('issue')),
	modelLocator(show('issue')),
	text('Issue ID', 'issueId', show('issue', ['addComment', 'get', 'getComments', 'update'])),
	...paging('issue', ['getAll', 'getComments']),
	text('Title', 'title', show('issue', ['create'])),
	text('Comment', 'comment', show('issue', ['addComment'])),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('issue', ['create']),
		options: fields,
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('issue', ['update']),
		options: [...fields, { displayName: 'Title', name: 'title', type: 'string', default: '' }],
	},
];
