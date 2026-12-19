const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');

const { mockContext } = require('./mock');
const { ConvergeSpeckleTrigger } = require('../dist/nodes/ConvergeSpeckle/ConvergeSpeckleTrigger.node');

const node = new ConvergeSpeckleTrigger();
const URL = 'https://n8n.test/webhook/abc';

/** A Converge that keeps webhooks, with the context the hook methods see. */
function server(params = { event: 'documentChanged', projectId: 'p1' }) {
	let hooks = [];
	const ctx = mockContext({
		params,
		respond: ({ method, url, body }) => {
			if (method === 'POST') {
				const hook = { ...body, webhook_id: `w${ctx.requests.length}`, secret: 's3cret' };
				hooks.push(hook);
				return hook;
			}
			if (method === 'DELETE') hooks = hooks.filter((h) => !url.endsWith(h.webhook_id));
			return hooks;
		},
	});
	ctx.getNodeWebhookUrl = () => URL;
	const call = (name) => node.webhookMethods.default[name].call(ctx);
	return { ctx, call, hooks: () => hooks, add: (hook) => hooks.push(hook) };
}

test('activating registers one webhook, deactivating removes it', async () => {
	const { ctx, call, hooks, add } = server({ event: 'drawingChanged', projectId: 'p1' });
	add({ webhook_id: 'old', url: URL, event: 'document', project_id: 'p1' });
	assert.equal(await call('checkExists'), false);
	await call('create');
	assert.deepEqual(
		hooks().map((h) => [h.event, h.project_id, h.url]),
		[['document', 'p1', URL]],
	);
	assert.equal(ctx.staticData.secret, 's3cret');
	assert.equal(await call('checkExists'), true);
	await call('delete');
	assert.deepEqual(hooks(), []);
	assert.deepEqual(ctx.staticData, {});
});

test('notifications are registered without a project', async () => {
	const { call, hooks } = server({ event: 'notification' });
	await call('create');
	assert.equal(hooks()[0].project_id, null);
});

async function receive(params, body, rows, { secret = 's3cret', age = 0 } = {}) {
	const ctx = mockContext({ params, respond: () => rows });
	ctx.staticData.secret = 's3cret';
	const rawBody = Buffer.from(JSON.stringify(body));
	const timestamp = String(Math.floor(Date.now() / 1000) - age);
	const signature = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody);
	ctx.getHeaderData = () => ({
		'x-converge-timestamp': timestamp,
		'x-converge-signature': `sha256=${signature.digest('hex')}`,
	});
	ctx.getRequestObject = () => ({ rawBody });
	ctx.getBodyData = () => body;
	const response = { status: (code) => ((ctx.status = code), response), send: () => response };
	ctx.getResponseObject = () => response;
	const result = await node.webhook.call(ctx);
	return { ctx, result, items: result.workflowData?.[0].map((i) => i.json) };
}

const changed = {
	event: 'document',
	id: 'a',
	projectId: 'p1',
	changes: ['status'],
	previousStatus: 'WIP',
};
const files = [{ doc_id: 'a', doc_type: 'document', filename: 'a.pdf', status: 'Shared' }];
const watch = { event: 'documentChanged', changes: ['status'] };

test('a wrong or old signature starts nothing and reads nothing', async () => {
	for (const bad of [{ secret: 'other' }, { age: 3600 }]) {
		const { ctx, result } = await receive(watch, changed, files, bad);
		assert.equal(ctx.status, 401);
		assert.equal(result.workflowData, undefined);
		assert.equal(ctx.requests.length, 0);
	}
});

test('a document change starts the workflow with the file', async () => {
	const { items } = await receive(watch, changed, files);
	assert.deepEqual(items, [{ ...files[0], changes: ['status'], previousStatus: 'WIP' }]);
});

test('unwanted changes, hidden files and other kinds of file start nothing', async () => {
	for (const [params, rows] of [
		[{ ...watch, changes: ['new'] }, files],
		[watch, []],
		[{ ...watch, event: 'drawingChanged' }, files],
	]) {
		assert.equal((await receive(params, changed, rows)).items, undefined);
	}
});

test('models, issues and notifications are read by their id', async () => {
	const ready = { event: 'model_ready', id: 'm1', projectId: 'p1' };
	const model = await receive({ event: 'modelReady' }, ready, [{ model_id: 'm1' }]);
	assert.deepEqual(model.items, [{ model_id: 'm1' }]);

	const issue = { event: 'issue', id: 't1', projectId: 'p1', modelId: 'm1', change: 'created' };
	const topic = await receive({ event: 'issueChanged' }, issue, { guid: 't1' });
	assert.deepEqual(topic.items, [{ guid: 't1', change: 'created' }]);
	assert.ok(topic.ctx.requests[0].url.endsWith('/bcf/3.0/projects/m1/topics/t1'));

	const note = await receive({ event: 'notification' }, { id: 7 }, [{ id: 7 }]);
	assert.deepEqual(note.items, [{ id: 7 }]);
});

test('an issue webhook can be narrowed to one model', async () => {
	const { call, hooks } = server({ event: 'issueChanged', projectId: 'p1', modelId: 'm1' });
	await call('create');
	assert.equal(hooks()[0].model_id, 'm1');
	assert.equal(await call('checkExists'), true);
});

test('new project is registered without a project, new model with one', async () => {
	for (const [event, name, project] of [
		['newProject', 'project', null],
		['newModel', 'model', 'p1'],
	]) {
		const { call, hooks } = server({ event, projectId: 'p1' });
		await call('create');
		assert.deepEqual([hooks()[0].event, hooks()[0].project_id], [name, project]);
	}
});

test('a new model is asked of Speckle, a new project found in the workspaces', async () => {
	const call = { event: 'model', id: 'm1', projectId: 'p1' };
	const answer = { data: { project: { model: { id: 'm1', name: 'arch' } } } };
	const model = await receive({ event: 'newModel' }, call, answer);
	assert.deepEqual(model.items, [{ id: 'm1', name: 'arch', projectId: 'p1' }]);
	assert.ok(model.ctx.requests[0].url.endsWith('/normalizer/speckle-proxy/graphql'));
	const none = await receive({ event: 'newModel' }, call, { data: { project: { model: null } } });
	assert.equal(none.items, undefined);
});
