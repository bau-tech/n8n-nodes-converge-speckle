// A stand-in for the n8n execution context: records requests and answers from a function.
function mockContext({ params = {}, respond = () => ({}), binary } = {}) {
	const requests = [];
	const staticData = {};
	const ctx = {
		requests,
		staticData,
		mode: 'trigger',
		getNode: () => ({ name: 'Converge Speckle', type: 'convergeSpeckle', typeVersion: 1, parameters: {} }),
		getMode: () => ctx.mode,
		getWorkflowStaticData: () => staticData,
		getInputData: () => [{ json: {} }],
		continueOnFail: () => false,
		getNodeParameter(name, ...rest) {
			// execute() calls (name, itemIndex, fallback); poll() calls (name, fallback).
			const fallback = typeof rest[0] === 'number' ? rest[1] : rest[0];
			return name in params ? params[name] : fallback;
		},
		getCredentials: async () => ({ baseUrl: 'https://converge.test/', apiToken: 'cvg_x' }),
		helpers: {
			async httpRequestWithAuthentication(_name, options) {
				requests.push(options);
				return respond(options, requests.length);
			},
			assertBinaryData: () => binary,
			getBinaryDataBuffer: async () => Buffer.from(binary.content),
			prepareBinaryData: async (buffer, fileName, mimeType) => ({ buffer, fileName, mimeType }),
			returnJsonArray: (rows) => rows.map((json) => ({ json })),
		},
	};
	return ctx;
}

module.exports = { mockContext };
