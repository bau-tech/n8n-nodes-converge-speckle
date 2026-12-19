const test = require('node:test');
const assert = require('node:assert');
const { mockContext } = require('./mock');
const { ConvergeSpeckle } = require('../dist/nodes/ConvergeSpeckle/ConvergeSpeckle.node');
const { handlers } = require('../dist/nodes/ConvergeSpeckle/actions');

const node = new ConvergeSpeckle();
const base = { projectId: 'p1', modelId: 'm1', documentId: 'd1', issueId: 't1' };

async function run(params, respond, binary) {
	const ctx = mockContext({ params: { ...base, ...params }, respond, binary });
	const [items] = await node.execute.call(ctx);
	return { ctx, items };
}

const calls = (ctx) =>
	ctx.requests.map((r) => `${r.method} ${r.url.replace('https://converge.test', '')}`);

test('every operation in the menu has a handler, and every handler a menu entry', () => {
	const offered = node.description.properties
		.filter((p) => p.name === 'operation')
		.flatMap((p) => p.options.map((o) => `${p.displayOptions.show.resource[0]}:${o.value}`));
	assert.deepStrictEqual(offered.sort(), Object.keys(handlers).sort());
});

test('projects of all workspaces are listed once each', async () => {
	const { ctx, items } = await run(
		{ resource: 'project', operation: 'getAll', returnAll: true },
		(r) => {
			if (r.url.endsWith('/workspaces')) return { workspaces: [{ id: 'w1' }, { id: 'w2' }] };
			return [{ stream_id: 'p1' }, { stream_id: r.url.includes('w1') ? 'p2' : 'p3' }];
		},
	);
	assert.strictEqual(ctx.requests.length, 3);
	assert.deepStrictEqual(items.map((i) => i.json.stream_id), ['p1', 'p2', 'p3']);
});

test('documents are filtered by name and limited', async () => {
	const { ctx, items } = await run(
		{
			resource: 'document',
			operation: 'getAll',
			returnAll: false,
			limit: 1,
			filters: { q: 'PLAN', status: 'WIP' },
		},
		() => [{ filename: 'note.txt' }, { filename: 'plan-a.pdf' }, { filename: 'plan-b.pdf' }],
	);
	assert.deepStrictEqual(ctx.requests[0].qs, { status: 'WIP' });
	assert.deepStrictEqual(items.map((i) => i.json.filename), ['plan-a.pdf']);
});

test('uploading a name that exists in the folder adds a version', async () => {
	const { ctx, items } = await run(
		{
			resource: 'document',
			operation: 'upload',
			binaryPropertyName: 'data',
			fileName: '',
			addVersion: true,
			folderPath: '/a/',
		},
		(r) => (r.method === 'GET' ? [{ doc_id: 'd9', filename: 'x.txt' }] : '{"doc_id":"d9"}'),
		{ fileName: 'x.txt', mimeType: 'text/plain', content: 'hi' },
	);
	assert.deepStrictEqual(calls(ctx), [
		'GET /normalizer/projects/p1/documents',
		'POST /normalizer/projects/p1/documents/d9/revise',
	]);
	assert.strictEqual(ctx.requests[0].qs.folder_path, 'a');
	assert.strictEqual(items[0].json.doc_id, 'd9');
});

test('a new upload carries the folder as a form field', async () => {
	const { ctx } = await run(
		{
			resource: 'document',
			operation: 'upload',
			binaryPropertyName: 'data',
			fileName: 'y.txt',
			addVersion: false,
			folderPath: 'a',
		},
		() => '{"doc_id":"d2"}',
		{ mimeType: 'text/plain', content: 'hi' },
	);
	const body = ctx.requests[0].body.toString();
	assert.match(body, /name="folder_path"\r\n\r\na\r\n/);
	assert.match(body, /filename="y.txt"/);
});

test('a sign-off is given with POST and withdrawn with DELETE', async () => {
	for (const [withdraw, method] of [
		[false, 'POST'],
		[true, 'DELETE'],
	]) {
		const { ctx } = await run({ resource: 'document', operation: 'setGate', gate: 'approve', withdraw });
		assert.deepStrictEqual(calls(ctx), [`${method} /normalizer/projects/p1/documents/d1/approve`]);
	}
});

test('an older version is downloaded by its id', async () => {
	const { ctx, items } = await run(
		{ resource: 'document', operation: 'download', versionId: 'v/1', outputField: 'file' },
		() => ({
			body: Buffer.from('hi'),
			headers: { 'content-disposition': 'attachment; filename="x.txt"' },
		}),
	);
	assert.deepStrictEqual(calls(ctx), [
		'GET /normalizer/projects/p1/documents/d1/versions/v%2F1/download',
	]);
	assert.strictEqual(items[0].binary.file.fileName, 'x.txt');
});

test('issues belong to the model and are paged', async () => {
	const { ctx, items } = await run(
		{ resource: 'issue', operation: 'getAll', returnAll: true },
		(r) => (r.qs.$skip === 0 ? new Array(500).fill({ guid: 'a' }) : [{ guid: 'b' }]),
	);
	assert.strictEqual(items.length, 501);
	assert.strictEqual(calls(ctx)[0], 'GET /bcf/3.0/projects/m1/topics');
});

test('an update sends only the fields that were set', async () => {
	const { ctx } = await run({
		resource: 'issue',
		operation: 'update',
		updateFields: { topic_status: 'Closed', description: '' },
	});
	assert.deepStrictEqual(ctx.requests[0].body, { topic_status: 'Closed' });
});

test("the server's reason reaches the user", async () => {
	const ctx = mockContext({
		params: { ...base, resource: 'document', operation: 'move', status: 'Shared' },
		respond: () => {
			throw Object.assign(new Error('409'), {
				response: {
					data: { detail: 'Document must be reviewed before moving to Shared or beyond' },
				},
			});
		},
	});
	ctx.continueOnFail = () => true;
	const [items] = await node.execute.call(ctx);
	assert.match(items[0].json.error, /must be reviewed/);
});

const drawing = { resource: 'drawing', operation: 'generate', views: ['plans'], wait: true };
const drawingServer = (r) => {
	if (r.url.endsWith('/options')) return { storeys: [{ name: 'EG' }, { name: 'OG' }] };
	if (r.url.endsWith('/status')) return { status: 'complete', documents: [] };
	return { job_id: 'j1', status: 'running' };
};

test('generating draws every storey when none is chosen, and waits for the job', async () => {
	const { ctx, items } = await run(drawing, drawingServer);
	assert.deepStrictEqual(calls(ctx), [
		'GET /normalizer/models/m1/drawings/options',
		'POST /normalizer/models/m1/drawings',
		'GET /normalizer/models/m1/drawings/j1/status',
	]);
	assert.deepStrictEqual(ctx.requests[1].body, {
		sections: false,
		elevations: false,
		storeys: ['EG', 'OG'],
	});
	assert.strictEqual(items[0].json.status, 'complete');
});

test('a kept-up-to-date set covers later storeys too, and other options stay out of it', async () => {
	const { ctx } = await run(
		{ ...drawing, drawingOptions: { keep_updated: true, timeout: 30, paper: 'A1' } },
		drawingServer,
	);
	const saved = ctx.requests.at(-1);
	assert.strictEqual(saved.method, 'PUT');
	assert.deepStrictEqual(saved.body, {
		paper: 'A1',
		sections: false,
		elevations: false,
		storeys: null,
	});
});

test('sections alone ask for no storeys, and a failed job is an error', async () => {
	const params = { ...drawing, views: ['sections'], storeys: ['EG'] };
	const { ctx } = await run({ ...params, wait: false }, drawingServer);
	assert.deepStrictEqual(ctx.requests[0].body, { sections: true, elevations: false, storeys: [] });
	await assert.rejects(
		run(params, (r) =>
			r.url.endsWith('/status') ? { status: 'failed', error: 'no geometry' } : { job_id: 'j1' },
		),
		/no geometry/,
	);
});

const rules = { rule: [{ selectorA: ' IfcWall ', selectorB: '', mode: 'collision' }, { selectorA: '' }] };
const finished = {
	status: 'complete',
	result: { rules: [{ name: 'r1', clashes: [{ clash_key: 'k1' }, { clash_key: 'k2' }] }] },
};
const checkServer = (r) => (r.url.endsWith('/status') ? finished : { job_id: 'j1' });

test('a clash check sends the usable rules, waits and can split the clashes', async () => {
	const params = { resource: 'clash', operation: 'run', rules, wait: true, split: true };
	const { ctx, items } = await run(params, checkServer);
	assert.deepStrictEqual(ctx.requests[0].body, {
		rules: [{ mode: 'collision', selector_a: 'IfcWall' }],
	});
	assert.deepStrictEqual(
		items.map((i) => [i.json.rule, i.json.clash_key]),
		[
			['r1', 'k1'],
			['r1', 'k2'],
		],
	);
	await assert.rejects(run({ ...params, rules: {} }, checkServer), /Selector A/);
});

test('a review sends the keys, and stores a note only when one is given', async () => {
	const params = { resource: 'clash', operation: 'review', clashKeys: 'k1, k2,' };
	const { ctx } = await run({ ...params, reviewFields: { status: 'accepted', note: 'ok' } });
	assert.deepStrictEqual(ctx.requests[0].body, {
		model_id: 'm1',
		clash_keys: ['k1', 'k2'],
		status: 'accepted',
		note: 'ok',
		set_note: true,
	});
});

test('failed elements of an IDS report become items', async () => {
	const report = {
		specifications: [
			{ name: 's', requirements: [{ description: 'd', failed_entities: [{ global_id: 'g' }] }] },
		],
	};
	const params = { resource: 'ids', operation: 'run', specId: 'x', wait: true, split: true };
	const { ctx, items } = await run(params, (r) =>
		r.url.endsWith('/status') ? { status: 'complete', result: report } : { job_id: 'j1' },
	);
	assert.deepStrictEqual(ctx.requests[0].body, { spec_id: 'x' });
	assert.deepStrictEqual(items[0].json, { specification: 's', requirement: 'd', global_id: 'g' });
});

const report = { resource: 'report', operation: 'generate', format: 'pdf', store: false };
const file = () => ({ body: Buffer.from('%PDF'), headers: { 'content-type': 'application/pdf' } });

test('a report comes back as a file, asked for with only what its type needs', async () => {
	const { ctx, items } = await run({ ...report, reportType: 'documents', specId: 'x' }, file);
	assert.deepStrictEqual(JSON.parse(ctx.requests[0].body), {
		report_type: 'documents',
		stream_id: 'p1',
		output_format: 'pdf',
	});
	assert.strictEqual(items[0].json.fileName, 'documents-report.pdf');
});

test('a saved report is uploaded to the folder, and a model report needs a model', async () => {
	const params = { ...report, reportType: 'walls', store: true, folderPath: '/reports/' };
	const { ctx } = await run(params, () => ({ doc_id: 'd' }));
	assert.deepStrictEqual(ctx.requests[0].body, {
		report_type: 'walls',
		stream_id: 'p1',
		model_id: 'm1',
		output_format: 'pdf',
		upload: true,
		folder_path: 'reports',
	});
	await assert.rejects(run({ ...params, modelId: '' }, file), /Choose a model/);
});

test('overrides are sent once per element, with the chosen kind of ID', async () => {
	const { ctx } = await run({
		resource: 'classification',
		operation: 'set',
		idType: 'speckle_id',
		elementIds: 'a, b',
		ifcClass: 'IfcWall',
		category: 'Walls',
	});
	assert.deepStrictEqual(ctx.requests[0].body, [
		{ speckle_id: 'a', ifc_class: 'IfcWall', category: 'Walls' },
		{ speckle_id: 'b', ifc_class: 'IfcWall', category: 'Walls' },
	]);
});

test('a transmittal is issued with the documents as a list and the due date as a day', async () => {
	const { ctx } = await run({
		resource: 'transmittal',
		operation: 'issue',
		documentIds: 'd1,d2',
		recipients: ['u1'],
		purposeCode: 'FI',
		responseDue: '2027-01-05T00:00:00',
	});
	assert.deepStrictEqual(calls(ctx), ['POST /normalizer/projects/p1/transmittals']);
	assert.deepStrictEqual(ctx.requests[0].body, {
		doc_ids: ['d1', 'd2'],
		recipient_guids: ['u1'],
		purpose_code: 'FI',
		response_due: '2027-01-05',
	});
});
