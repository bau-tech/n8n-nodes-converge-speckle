import type { INodeProperties } from 'n8n-workflow';

import { modelLocator, paging, projectLocator, show } from './common';

export const projectProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('project'),
		options: [{ name: 'Get Many', value: 'getAll', action: 'Get many projects' }],
		default: 'getAll',
	},
	...paging('project', ['getAll']),
];

export const modelProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('model'),
		options: [
			{ name: 'Get', value: 'get', action: 'Get a model' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many models' },
		],
		default: 'getAll',
	},
	projectLocator(show('model')),
	modelLocator(show('model', ['get'])),
	...paging('model', ['getAll']),
];
