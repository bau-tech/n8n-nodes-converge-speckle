import type { INodeProperties } from 'n8n-workflow';

import { modelLocator, paging, projectLocator, show, text } from './common';

export const classificationProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('classification'),
		options: [
			{ name: 'Apply Overrides', value: 'apply', action: 'Apply the overrides to a model' },
			{ name: 'Delete Override', value: 'delete', action: 'Delete an override' },
			{ name: 'Get Many', value: 'getAll', action: 'Get the overrides of a model' },
			{ name: 'Set Overrides', value: 'set', action: 'Set the class of elements' },
		],
		default: 'getAll',
	},
	projectLocator(show('classification')),
	modelLocator(show('classification')),
	...paging('classification', ['getAll']),
	text('Override ID', 'overrideId', show('classification', ['delete'])),
	{
		displayName: 'Element ID Type',
		name: 'idType',
		type: 'options',
		options: [
			{ name: 'Application ID (IFC GlobalId)', value: 'application_id' },
			{ name: 'Speckle ID', value: 'speckle_id' },
		],
		default: 'application_id',
		displayOptions: show('classification', ['set']),
	},
	text('Element IDs', 'elementIds', show('classification', ['set']), {
		description: 'One or more element IDs, separated by commas',
	}),
	text('IFC Class', 'ifcClass', show('classification', ['set']), {
		placeholder: 'e.g. IfcWall',
	}),
	text('Category', 'category', show('classification', ['set']), { placeholder: 'e.g. Walls' }),
	{
		displayName: 'Note',
		name: 'note',
		type: 'string',
		default: '',
		displayOptions: show('classification', ['set']),
	},
];
