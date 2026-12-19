import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export type Context =
	| IExecuteFunctions
	| IHookFunctions
	| ILoadOptionsFunctions
	| IWebhookFunctions;

/** The dashboard's API and the BCF API, as converge.ing's web server exposes them. */
export const API = '/normalizer';
export const BCF = '/bcf/3.0';

/** One authenticated call to the Converge API. */
export async function convergeRequest(
	ctx: Context,
	method: IHttpRequestMethods,
	path: string,
	options: Partial<IHttpRequestOptions> = {},
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
	const credentials = await ctx.getCredentials('convergeSpeckleApi');
	const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');
	const request: IHttpRequestOptions = {
		method,
		url: `${baseUrl}${path}`,
		json: true,
		...options,
	};
	try {
		return await ctx.helpers.httpRequestWithAuthentication.call(
			ctx,
			'convergeSpeckleApi',
			request,
		);
	} catch (error) {
		// n8n's helper has usually wrapped the failure already, and re-wrapping hands the same
		// object back and ignores a message option, so the message is set on the result.
		const apiError = new NodeApiError(ctx.getNode(), error as JsonObject);
		const message = serverMessage(error);
		if (message) apiError.message = message;
		throw apiError;
	}
}

/**
 * Converge says why it refused in the response body; n8n's generic text ("check your
 * credentials" for every 403) would hide it. Downloads deliver that body as bytes.
 */
export function serverMessage(error: unknown): string | undefined {
	type Failure = {
		context?: { data?: unknown };
		response?: { data?: unknown; body?: unknown };
		cause?: Failure;
	};
	const failure = error as Failure;
	const response = failure?.response ?? failure?.cause?.response;
	let body: unknown = failure?.context?.data ?? response?.data ?? response?.body;
	if (Buffer.isBuffer(body) || body instanceof ArrayBuffer) {
		body = Buffer.from(body as ArrayBuffer).toString('utf8');
	}
	if (typeof body === 'string') {
		try {
			body = JSON.parse(body);
		} catch {
			return undefined;
		}
	}
	const { message, detail } = (body ?? {}) as { message?: unknown; detail?: unknown };
	const text = message ?? detail;
	return typeof text === 'string' && text ? text : undefined;
}

/** Drops unset values, so optional fields are not sent as empty strings. */
export function compact(input: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(input).filter(([, v]) => v !== '' && v !== undefined && v !== null),
	);
}

/** Every project of the Workspaces the person belongs to, each once. */
export async function listProjects(ctx: Context): Promise<IDataObject[]> {
	// The list arrives bare or under a key.
	const answer = await convergeRequest(ctx, 'GET', `${API}/workspaces`);
	const workspaces = (Array.isArray(answer) ? answer : (answer.workspaces ?? [])) as IDataObject[];
	const seen = new Map<string, IDataObject>();
	for (const workspace of workspaces) {
		const id = String(workspace.id ?? workspace.workspace_id);
		const rows = (await convergeRequest(
			ctx,
			'GET',
			`${API}/workspaces/${encodeURIComponent(id)}/projects`,
		)) as IDataObject[];
		for (const row of rows) {
			seen.set(String(row.stream_id), { ...row, workspace_id: id, workspace: workspace.name });
		}
	}
	return [...seen.values()];
}

/** The drawings among a project's documents; each drawing's PDF has its DXF beside it. */
export function drawingsOf(rows: IDataObject[], pdfOnly: boolean): IDataObject[] {
	return rows.filter(
		(row) =>
			row.doc_type === 'drawing' &&
			(!pdfOnly || String(row.filename).toLowerCase().endsWith('.pdf')),
	);
}

/** Builds a multipart/form-data body holding one file and some fields, without extra dependencies. */
export function multipartFile(
	fileName: string,
	mimeType: string,
	data: Buffer,
	fields: Record<string, string> = {},
) {
	const boundary = `----converge${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
	const safeName = fileName.replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/"/g, '%22');
	const extra = Object.entries(fields)
		.map(
			([name, value]) =>
				`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
		)
		.join('');
	const head =
		`${extra}--${boundary}\r\n` +
		`Content-Disposition: form-data; name="file"; filename="${safeName}"\r\n` +
		`Content-Type: ${mimeType}\r\n\r\n`;
	return {
		body: Buffer.concat([Buffer.from(head), data, Buffer.from(`\r\n--${boundary}--\r\n`)]),
		headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
	};
}

/** The file name a download response announces (RFC 5987 form first). */
export function fileNameFrom(disposition: string | undefined, fallback: string): string {
	const encoded = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition ?? '')?.[1];
	if (encoded) {
		try {
			return decodeURIComponent(encoded.replace(/"/g, ''));
		} catch {
			return encoded;
		}
	}
	return /filename="?([^";]+)"?/i.exec(disposition ?? '')?.[1] ?? fallback;
}
