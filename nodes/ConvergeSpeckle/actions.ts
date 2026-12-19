import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError, sleep } from 'n8n-workflow';

import {
	API,
	BCF,
	compact,
	convergeRequest,
	drawingsOf,
	fileNameFrom,
	listProjects,
	multipartFile,
} from './GenericFunctions';

type Result = IDataObject | IDataObject[] | INodeExecutionData | string | undefined;
type Handler = (ctx: IExecuteFunctions, i: number) => Promise<Result>;

/** The value of a field or resource locator, safe to put into a URL path. */
const id = (ctx: IExecuteFunctions, i: number, name: string) =>
	encodeURIComponent(
		String(ctx.getNodeParameter(name, i, undefined, { extractValue: true })).trim(),
	);

const param = <T>(ctx: IExecuteFunctions, i: number, name: string, fallback?: T) =>
	ctx.getNodeParameter(name, i, fallback) as T;

function limited(ctx: IExecuteFunctions, i: number, rows: IDataObject[]): IDataObject[] {
	return param<boolean>(ctx, i, 'returnAll') ? rows : rows.slice(0, param<number>(ctx, i, 'limit'));
}

const documents = (ctx: IExecuteFunctions, i: number) =>
	`${API}/projects/${id(ctx, i, 'projectId')}/documents`;

const oneDocument = (ctx: IExecuteFunctions, i: number) =>
	`${documents(ctx, i)}/${id(ctx, i, 'documentId')}`;

// A BCF "project" is a model in converge.ing.
const topics = (ctx: IExecuteFunctions, i: number) =>
	`${BCF}/projects/${id(ctx, i, 'modelId')}/topics`;

const oneTopic = (ctx: IExecuteFunctions, i: number) =>
	`${topics(ctx, i)}/${id(ctx, i, 'issueId')}`;

async function inputFile(ctx: IExecuteFunctions, i: number) {
	const field = param<string>(ctx, i, 'binaryPropertyName');
	const binary = ctx.helpers.assertBinaryData(i, field);
	const data = await ctx.helpers.getBinaryDataBuffer(i, field);
	const fileName = param<string>(ctx, i, 'fileName') || binary.fileName;
	if (!fileName) {
		throw new NodeOperationError(ctx.getNode(), 'The input file has no name. Set "File Name".', {
			itemIndex: i,
		});
	}
	return { fileName, data, mimeType: binary.mimeType };
}

/** Sends a file as raw bytes, so the answer arrives as text. */
async function send(
	ctx: IExecuteFunctions,
	path: string,
	file: Awaited<ReturnType<typeof inputFile>>,
	fields: Record<string, string> = {},
): Promise<IDataObject> {
	const answer = await convergeRequest(ctx, 'POST', path, {
		...multipartFile(file.fileName, file.mimeType, file.data, fields),
		json: false,
	});
	return (typeof answer === 'string' ? JSON.parse(answer) : answer) as IDataObject;
}

/** Fetches a file and hands it on as binary data. */
async function fileResult(
	ctx: IExecuteFunctions,
	i: number,
	path: string,
	fallbackName: string,
	body?: IDataObject,
): Promise<INodeExecutionData> {
	const response = await convergeRequest(ctx, body ? 'POST' : 'GET', path, {
		// Sent as text, since the answer is not to be read as JSON.
		...(body
			? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
			: {}),
		json: false,
		encoding: 'arraybuffer',
		returnFullResponse: true,
	});
	const headers = response.headers as Record<string, string | undefined>;
	const fileName = fileNameFrom(headers['content-disposition'], fallbackName);
	const binary = await ctx.helpers.prepareBinaryData(
		Buffer.from(response.body as ArrayBuffer),
		fileName,
		headers['content-type']?.split(';')[0],
	);
	return { json: { fileName }, binary: { [param<string>(ctx, i, 'outputField')]: binary } };
}

const drawings = (ctx: IExecuteFunctions, i: number) =>
	`${API}/models/${id(ctx, i, 'modelId')}/drawings`;

/** Waits for a job which Converge runs in the background. */
async function finishedJob(
	ctx: IExecuteFunctions,
	i: number,
	what: string,
	path: string,
	seconds: number,
): Promise<IDataObject> {
	const deadline = Date.now() + seconds * 1000;
	for (;;) {
		const job = (await convergeRequest(ctx, 'GET', path)) as IDataObject;
		if (job.status === 'complete') return job;
		if (job.status === 'failed') {
			throw new NodeOperationError(ctx.getNode(), `The ${what} failed: ${job.error}`, {
				itemIndex: i,
			});
		}
		if (Date.now() >= deadline) {
			throw new NodeOperationError(
				ctx.getNode(),
				`The ${what} was not finished after ${seconds} s. It may still be running.`,
				{ itemIndex: i },
			);
		}
		await sleep(3000);
	}
}

async function generateDrawings(ctx: IExecuteFunctions, i: number): Promise<IDataObject> {
	const path = drawings(ctx, i);
	const views = param<string[]>(ctx, i, 'views');
	const {
		timeout,
		keep_updated: keepUpdated,
		...options
	} = param<IDataObject>(ctx, i, 'drawingOptions', {});
	const chosen = param<string[]>(ctx, i, 'storeys', []);
	const plans = views.includes('plans');
	let storeys = plans ? chosen : [];
	if (plans && !storeys.length) {
		const available = (await convergeRequest(ctx, 'GET', `${path}/options`)) as IDataObject;
		storeys = (available.storeys as IDataObject[]).map((s) => String(s.name));
	}
	const choices: IDataObject = {
		...options,
		sections: views.includes('sections'),
		elevations: views.includes('elevations'),
	};
	const started = (await convergeRequest(ctx, 'POST', path, {
		body: { ...choices, storeys },
	})) as IDataObject;
	const result = param<boolean>(ctx, i, 'wait')
		? await finishedJob(
				ctx,
				i,
				'drawing run',
				`${path}/${encodeURIComponent(String(started.job_id))}/status`,
				Number(timeout ?? 600),
			)
		: started;
	if (keepUpdated) {
		// No storeys in a drawing set means every storey, including ones a later version adds.
		await convergeRequest(ctx, 'PUT', `${path}/set`, {
			body: { ...choices, storeys: plans && !chosen.length ? null : storeys },
		});
	}
	return result;
}

const checks = (ctx: IExecuteFunctions, i: number, kind: 'clash' | 'ids') =>
	`${API}/models/${id(ctx, i, 'modelId')}/${kind}-check`;

/** Starts a check and, unless told otherwise, waits for its result. */
async function runCheck(
	ctx: IExecuteFunctions,
	i: number,
	kind: 'clash' | 'ids',
	body: IDataObject,
): Promise<IDataObject> {
	const path = checks(ctx, i, kind);
	const started = (await convergeRequest(ctx, 'POST', path, { body })) as IDataObject;
	if (!param<boolean>(ctx, i, 'wait')) return started;
	return finishedJob(
		ctx,
		i,
		kind === 'clash' ? 'clash check' : 'IDS check',
		`${path}/${encodeURIComponent(String(started.job_id))}/status`,
		param<number>(ctx, i, 'timeout', 600),
	);
}

/** The id of the compare model, or nothing when the model is checked against itself. */
const compareWith = (ctx: IExecuteFunctions, i: number) =>
	String(ctx.getNodeParameter('compareModelId', i, '', { extractValue: true }) ?? '').trim();

const compareQuery = (ctx: IExecuteFunctions, i: number) => {
	const other = compareWith(ctx, i);
	return other ? { compare_model_id: other } : {};
};

/** With "One Item per Clash", the clashes of a finished check, each naming its rule. */
function clashes(ctx: IExecuteFunctions, i: number, answer: IDataObject): Result {
	const result = answer.result as IDataObject | undefined;
	if (!param<boolean>(ctx, i, 'split') || !result) return answer;
	return (result.rules as IDataObject[]).flatMap((rule) =>
		((rule.clashes as IDataObject[]) ?? []).map((clash) => ({ rule: rule.name, ...clash })),
	);
}

/** With "One Item per Failure", each element that failed a requirement. */
function failures(ctx: IExecuteFunctions, i: number, answer: IDataObject): Result {
	const report = answer.result as IDataObject | undefined;
	if (!param<boolean>(ctx, i, 'split') || !report) return answer;
	return ((report.specifications as IDataObject[]) ?? []).flatMap((spec) =>
		((spec.requirements as IDataObject[]) ?? []).flatMap((requirement) =>
			((requirement.failed_entities as IDataObject[]) ?? []).map((entity) => ({
				specification: spec.name,
				requirement: requirement.description,
				...entity,
			})),
		),
	);
}

/** The rules entered for a clash check, as the server names them. */
function clashRules(ctx: IExecuteFunctions, i: number): IDataObject[] {
	const rows = (param<IDataObject>(ctx, i, 'rules', {}).rule as IDataObject[]) ?? [];
	const rules = rows
		.filter((row) => String(row.selectorA ?? '').trim())
		.map(({ selectorA, selectorB, ...rest }) =>
			compact({
				...rest,
				selector_a: String(selectorA).trim(),
				selector_b: String(selectorB ?? '').trim(),
			}),
		);
	if (!rules.length) {
		throw new NodeOperationError(ctx.getNode(), 'Add a rule with a Selector A', { itemIndex: i });
	}
	return rules;
}

async function runClashCheck(ctx: IExecuteFunctions, i: number): Promise<Result> {
	const body = { rules: clashRules(ctx, i), ...compareQuery(ctx, i) };
	return clashes(ctx, i, await runCheck(ctx, i, 'clash', body));
}

async function generateReport(ctx: IExecuteFunctions, i: number): Promise<Result> {
	const type = param<string>(ctx, i, 'reportType');
	const format = param<string>(ctx, i, 'format');
	const store = param<boolean>(ctx, i, 'store');
	const forProject = type === 'documents' || type === 'meeting';
	const model = forProject
		? ''
		: String(ctx.getNodeParameter('modelId', i, '', { extractValue: true }) ?? '').trim();
	if (!forProject && !model) {
		throw new NodeOperationError(ctx.getNode(), 'Choose a model for this report', {
			itemIndex: i,
		});
	}
	const body = compact({
		report_type: type,
		stream_id: decodeURIComponent(id(ctx, i, 'projectId')),
		model_id: model,
		output_format: format,
		filename: param<string>(ctx, i, 'fileName', '').trim(),
		compared_model_id: type === 'changes' || type === 'clashes' ? compareWith(ctx, i) : '',
		rules: type === 'clashes' ? clashRules(ctx, i) : undefined,
		spec_id: type === 'ids' ? param<string>(ctx, i, 'specId') : '',
		since: type === 'meeting' ? param<string>(ctx, i, 'since', '').slice(0, 10) : '',
	});
	const path = `${API}/reports/generate`;
	if (!store) return fileResult(ctx, i, path, `${type}-report.${format}`, body);
	const folder = param<string>(ctx, i, 'folderPath', '').replace(/^\/+|\/+$/g, '');
	return convergeRequest(ctx, 'POST', path, {
		body: { ...body, upload: true, ...(folder ? { folder_path: folder } : {}) },
	});
}

/** A comma-separated field as a list. */
const list = (ctx: IExecuteFunctions, i: number, name: string) =>
	param<string>(ctx, i, name)
		.split(',')
		.map((value) => value.trim())
		.filter(Boolean);

const overrides = (ctx: IExecuteFunctions, i: number) =>
	`${API}/models/${id(ctx, i, 'modelId')}/overrides`;

const transmittals = (ctx: IExecuteFunctions, i: number) =>
	`${API}/projects/${id(ctx, i, 'projectId')}/transmittals`;

const oneTransmittal = (ctx: IExecuteFunctions, i: number) =>
	`${transmittals(ctx, i)}/${id(ctx, i, 'transmittalId')}`;

/** The pages of a BCF collection, up to the chosen limit. */
async function collection(ctx: IExecuteFunctions, i: number, path: string): Promise<IDataObject[]> {
	const limit = param<boolean>(ctx, i, 'returnAll') ? Infinity : param<number>(ctx, i, 'limit');
	const out: IDataObject[] = [];
	for (;;) {
		const top = Math.min(500, limit - out.length);
		const rows = (await convergeRequest(ctx, 'GET', path, {
			qs: { $top: top, $skip: out.length },
		})) as IDataObject[];
		out.push(...rows);
		if (rows.length < top || out.length >= limit) return out;
	}
}

const issueFields = (ctx: IExecuteFunctions, i: number, name: string) =>
	compact(param<IDataObject>(ctx, i, name, {}));

export const handlers: Record<string, Handler> = {
	'project:getAll': async (ctx, i) => limited(ctx, i, await listProjects(ctx)),

	'model:getAll': async (ctx, i) =>
		limited(
			ctx,
			i,
			await convergeRequest(ctx, 'GET', `${API}/models/by-stream/${id(ctx, i, 'projectId')}`),
		),
	'model:get': (ctx, i) => convergeRequest(ctx, 'GET', `${API}/models/${id(ctx, i, 'modelId')}`),

	'document:getAll': async (ctx, i) => {
		const filters = param<IDataObject>(ctx, i, 'filters', {});
		const rows = (await convergeRequest(ctx, 'GET', documents(ctx, i), {
			qs: compact({ status: filters.status }),
		})) as IDataObject[];
		const needle = String(filters.q ?? '').toLowerCase();
		return limited(
			ctx,
			i,
			rows.filter((row) => String(row.filename).toLowerCase().includes(needle)),
		);
	},
	'document:get': (ctx, i) => convergeRequest(ctx, 'GET', oneDocument(ctx, i)),
	'document:getVersions': (ctx, i) =>
		convergeRequest(ctx, 'GET', `${oneDocument(ctx, i)}/versions`),

	'document:download': async (ctx, i) => {
		const version = param<string>(ctx, i, 'versionId', '').trim();
		const path = version
			? `${oneDocument(ctx, i)}/versions/${encodeURIComponent(version)}/download`
			: `${oneDocument(ctx, i)}/download`;
		return fileResult(ctx, i, path, 'document');
	},

	'document:upload': async (ctx, i) => {
		const file = await inputFile(ctx, i);
		const folder = param<string>(ctx, i, 'folderPath', '').replace(/^\/+|\/+$/g, '');
		if (param<boolean>(ctx, i, 'addVersion')) {
			const rows = (await convergeRequest(ctx, 'GET', documents(ctx, i), {
				qs: { folder_path: folder },
			})) as IDataObject[];
			const existing = rows.find((row) => row.filename === file.fileName);
			if (existing) {
				const doc = encodeURIComponent(String(existing.doc_id));
				return send(ctx, `${documents(ctx, i)}/${doc}/revise`, file);
			}
		}
		const fields: Record<string, string> = folder ? { folder_path: folder } : {};
		return send(ctx, `${documents(ctx, i)}/upload`, file, fields);
	},
	'document:uploadVersion': async (ctx, i) =>
		send(ctx, `${oneDocument(ctx, i)}/revise`, await inputFile(ctx, i)),

	'document:move': (ctx, i) =>
		convergeRequest(ctx, 'POST', `${oneDocument(ctx, i)}/move`, {
			body: { status: param<string>(ctx, i, 'status') },
		}),
	'document:setGate': (ctx, i) =>
		convergeRequest(
			ctx,
			param<boolean>(ctx, i, 'withdraw') ? 'DELETE' : 'POST',
			`${oneDocument(ctx, i)}/${param<string>(ctx, i, 'gate')}`,
		),
	'document:setSuitability': (ctx, i) =>
		convergeRequest(ctx, 'PATCH', `${oneDocument(ctx, i)}/suitability`, {
			body: { code: param<string>(ctx, i, 'suitabilityCode') },
		}),
	'document:setClassification': (ctx, i) =>
		convergeRequest(ctx, 'PATCH', `${oneDocument(ctx, i)}/classification`, {
			body: { code: param<string>(ctx, i, 'classificationCode', '') },
		}),

	'drawing:generate': generateDrawings,
	'drawing:getJob': (ctx, i) =>
		convergeRequest(ctx, 'GET', `${drawings(ctx, i)}/${id(ctx, i, 'jobId')}/status`),
	'drawing:getAll': async (ctx, i) => {
		const rows = (await convergeRequest(ctx, 'GET', documents(ctx, i))) as IDataObject[];
		return limited(ctx, i, drawingsOf(rows, param<boolean>(ctx, i, 'pdfOnly')));
	},
	'drawing:getRegister': (ctx, i) => {
		const format = param<string>(ctx, i, 'registerFormat');
		const model = param<string>(ctx, i, 'modelName', '').trim();
		const query = `format=${format}${model ? `&model=${encodeURIComponent(model)}` : ''}`;
		const path = `${API}/projects/${id(ctx, i, 'projectId')}/drawings/register?${query}`;
		return fileResult(ctx, i, path, `drawing-register.${format}`);
	},

	'clash:run': runClashCheck,
	'clash:getJob': async (ctx, i) =>
		clashes(
			ctx,
			i,
			await convergeRequest(ctx, 'GET', `${checks(ctx, i, 'clash')}/${id(ctx, i, 'jobId')}/status`),
		),
	'clash:getRuns': async (ctx, i) => {
		const path = `${API}/models/${id(ctx, i, 'modelId')}/clash-runs`;
		const rows = await convergeRequest(ctx, 'GET', path, { qs: compareQuery(ctx, i) });
		return limited(ctx, i, rows as IDataObject[]);
	},
	'clash:getRun': async (ctx, i) => {
		const path = `${API}/models/${id(ctx, i, 'modelId')}/clash-runs/${id(ctx, i, 'runId')}`;
		return clashes(ctx, i, await convergeRequest(ctx, 'GET', path, { qs: compareQuery(ctx, i) }));
	},
	'clash:review': (ctx, i) => {
		const fields = compact(param<IDataObject>(ctx, i, 'reviewFields', {}));
		return convergeRequest(ctx, 'PUT', `${API}/clash-reviews`, {
			body: {
				model_id: decodeURIComponent(id(ctx, i, 'modelId')),
				...compareQuery(ctx, i),
				clash_keys: list(ctx, i, 'clashKeys'),
				...fields,
				// A note is only stored when the server is told to.
				...(fields.note ? { set_note: true } : {}),
			},
		});
	},

	'ids:getFiles': (ctx, i) =>
		convergeRequest(ctx, 'GET', `${API}/models/${id(ctx, i, 'modelId')}/ids-specs`),
	'ids:upload': async (ctx, i) =>
		send(ctx, `${API}/models/${id(ctx, i, 'modelId')}/ids-specs`, await inputFile(ctx, i)),
	'ids:run': async (ctx, i) => {
		const body = { spec_id: param<string>(ctx, i, 'specId') };
		return failures(ctx, i, await runCheck(ctx, i, 'ids', body));
	},
	'ids:getJob': async (ctx, i) =>
		failures(
			ctx,
			i,
			await convergeRequest(ctx, 'GET', `${checks(ctx, i, 'ids')}/${id(ctx, i, 'jobId')}/status`),
		),
	'ids:getLatest': async (ctx, i) => {
		const latest = await convergeRequest(ctx, 'GET', `${checks(ctx, i, 'ids')}/latest`);
		return (latest as IDataObject).files as IDataObject[];
	},

	'report:generate': generateReport,
	'report:getTypes': (ctx) => convergeRequest(ctx, 'GET', `${API}/reports/types`),

	'classification:getAll': async (ctx, i) =>
		limited(ctx, i, await convergeRequest(ctx, 'GET', overrides(ctx, i))),
	'classification:set': (ctx, i) => {
		const idType = param<string>(ctx, i, 'idType');
		const note = param<string>(ctx, i, 'note', '');
		return convergeRequest(ctx, 'POST', overrides(ctx, i), {
			body: list(ctx, i, 'elementIds').map((element) =>
				compact({
					[idType]: element,
					ifc_class: param<string>(ctx, i, 'ifcClass').trim(),
					category: param<string>(ctx, i, 'category').trim(),
					note,
				}),
			) as unknown as IDataObject,
		});
	},
	'classification:delete': (ctx, i) =>
		convergeRequest(ctx, 'DELETE', `${overrides(ctx, i)}/${id(ctx, i, 'overrideId')}`),
	'classification:apply': (ctx, i) =>
		convergeRequest(ctx, 'POST', `${overrides(ctx, i)}/apply`),

	'transmittal:getAll': async (ctx, i) => {
		const answer = await convergeRequest(ctx, 'GET', transmittals(ctx, i));
		return limited(ctx, i, (answer as IDataObject).transmittals as IDataObject[]);
	},
	'transmittal:get': (ctx, i) => convergeRequest(ctx, 'GET', oneTransmittal(ctx, i)),
	'transmittal:getRecipients': (ctx, i) =>
		convergeRequest(ctx, 'GET', `${transmittals(ctx, i)}/recipients`),
	'transmittal:getPurposeCodes': async (ctx, i) => {
		const path = `${API}/projects/${id(ctx, i, 'projectId')}/cde/purpose-codes`;
		return ((await convergeRequest(ctx, 'GET', path)) as IDataObject).codes as IDataObject[];
	},
	'transmittal:issue': (ctx, i) =>
		convergeRequest(ctx, 'POST', transmittals(ctx, i), {
			body: compact({
				doc_ids: list(ctx, i, 'documentIds'),
				recipient_guids: param<string[]>(ctx, i, 'recipients'),
				purpose_code: param<string>(ctx, i, 'purposeCode'),
				message: param<string>(ctx, i, 'message', ''),
				response_due: param<string>(ctx, i, 'responseDue', '').slice(0, 10),
			}),
		}),
	'transmittal:acknowledge': (ctx, i) =>
		convergeRequest(ctx, 'POST', `${oneTransmittal(ctx, i)}/acknowledge`),
	'transmittal:download': (ctx, i) => {
		const part = param<string>(ctx, i, 'part');
		const tail =
			part === 'item'
				? `items/${param<number>(ctx, i, 'position')}`
				: part === 'cover'
					? 'cover.pdf'
					: 'package.zip';
		return fileResult(ctx, i, `${oneTransmittal(ctx, i)}/${tail}`, 'transmittal');
	},

	'issue:getAll': (ctx, i) => collection(ctx, i, topics(ctx, i)),
	'issue:get': (ctx, i) => convergeRequest(ctx, 'GET', oneTopic(ctx, i)),
	'issue:create': (ctx, i) =>
		convergeRequest(ctx, 'POST', topics(ctx, i), {
			body: { title: param<string>(ctx, i, 'title'), ...issueFields(ctx, i, 'additionalFields') },
		}),
	// The server changes only the fields it is sent.
	'issue:update': (ctx, i) =>
		convergeRequest(ctx, 'PUT', oneTopic(ctx, i), {
			body: issueFields(ctx, i, 'updateFields'),
		}),
	'issue:getComments': (ctx, i) => collection(ctx, i, `${oneTopic(ctx, i)}/comments`),
	'issue:addComment': (ctx, i) =>
		convergeRequest(ctx, 'POST', `${oneTopic(ctx, i)}/comments`, {
			body: { comment: param<string>(ctx, i, 'comment') },
		}),
};
