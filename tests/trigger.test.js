const { test } = require('node:test');
const assert = require('node:assert/strict');

const { mockContext } = require('./mock');
const {
	ConvergeSpeckleTrigger,
} = require('../dist/nodes/ConvergeSpeckle/ConvergeSpeckleTrigger.node');

const poll = (ctx) => new ConvergeSpeckleTrigger().poll.call(ctx);

const doc = (doc_id, revision, status, extra = {}) => ({
	doc_id,
	revision,
	status,
	doc_type: 'document',
	...extra,
});

function watch(params, initial = []) {
	let answer = () => initial;
	const ctx = mockContext({
		params: { projectId: 'p1', changes: ['new', 'newVersion', 'status'], ...params },
		respond: (request) => answer(request),
	});
	return { ctx, set: (rows) => (answer = typeof rows === 'function' ? rows : () => rows) };
}

test('the first poll only takes stock, later ones report each change once', async () => {
	const { ctx, set } = watch({ event: 'documentChanged' }, [doc('a', 1, 'WIP')]);
	assert.equal(await poll(ctx), null);
	set([doc('a', 2, 'Shared'), doc('b', 1, 'WIP')]);
	const [out] = await poll(ctx);
	assert.deepEqual(
		out.map((i) => [i.json.doc_id, i.json.changes]),
		[
			['a', ['newVersion', 'status']],
			['b', ['new']],
		],
	);
	assert.equal(await poll(ctx), null);
});

test('a sign-off is reported only when asked for', async () => {
	const { ctx, set } = watch({ event: 'documentChanged', changes: ['signOff'] }, [
		doc('a', 1, 'WIP'),
	]);
	await poll(ctx);
	set([doc('a', 1, 'WIP', { reviewed: true })]);
	assert.deepEqual((await poll(ctx))[0][0].json.changes, ['signOff']);
});

test('the drawing event leaves other files and, by default, the DXF out', async () => {
	const { ctx, set } = watch({ event: 'drawingChanged' });
	await poll(ctx);
	const drawing = (id, filename) => doc(id, 1, 'WIP', { doc_type: 'drawing', filename });
	set([drawing('p', 'x.pdf'), drawing('d', 'x.dxf'), doc('n', 1, 'WIP', { filename: 'n.pdf' })]);
	const [out] = await poll(ctx);
	assert.deepEqual(
		out.map((i) => i.json.doc_id),
		['p'],
	);
});

test('a model is reported once its import is complete', async () => {
	const { ctx, set } = watch({ event: 'modelReady' }, [{ model_id: 'm1', ingest_status: 'running' }]);
	await poll(ctx);
	set([{ model_id: 'm1', ingest_status: 'complete' }]);
	assert.equal((await poll(ctx))[0].length, 1);
	assert.equal(await poll(ctx), null);
});

test('issues of every model are watched unless one is chosen', async () => {
	let stamp = '2026-01-01';
	const answers = (request) =>
		request.url.includes('by-stream')
			? [{ model_id: 'm1' }, { model_id: 'm2' }]
			: [{ guid: request.url.includes('m2') ? 't2' : 't1', modified_date: stamp }];
	const { ctx, set } = watch({ event: 'issueChanged' });
	set(answers);
	await poll(ctx);
	assert.equal(ctx.requests.length, 3);
	stamp = '2026-02-01';
	const [out] = await poll(ctx);
	assert.deepEqual(
		out.map((i) => [i.json.guid, i.json.change]),
		[
			['t1', 'updated'],
			['t2', 'updated'],
		],
	);

	const one = watch({ event: 'issueChanged', modelId: 'm2' });
	one.set(answers);
	await poll(one.ctx);
	assert.equal(one.ctx.requests.length, 1);
});

test('notifications report only what is new, oldest first', async () => {
	const { ctx, set } = watch({ event: 'notification' }, [{ id: 5 }]);
	await poll(ctx);
	set([{ id: 7 }, { id: 6 }, { id: 5 }]);
	assert.deepEqual(
		(await poll(ctx))[0].map((i) => i.json.id),
		[6, 7],
	);
});

test('a manual test run shows an example without changing what was seen', async () => {
	const { ctx } = watch({ event: 'documentChanged' }, [doc('a', 1, 'WIP')]);
	ctx.mode = 'manual';
	const [out] = await poll(ctx);
	assert.equal(out[0].json.doc_id, 'a');
	assert.deepEqual(ctx.staticData, {});
});
