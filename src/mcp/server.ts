/**
 * Loopback MCP server. It binds 127.0.0.1 only. The token is checked here;
 * the tools themselves never see it.
 *
 * `http` is loaded when the server starts, not when this module loads, so the
 * plugin still opens on mobile where Node is absent.
 */
import type { ObdoistApi } from "./api";
import { PORT_TRIES } from "./config";
import { handleMessages } from "./protocol";

export interface RunningServer {
	port: number;
	close: () => Promise<void>;
}

export async function startMcpServer(opts: {
	port: number;
	token: string;
	name: string;
	version: string;
	vault: string;
	api: ObdoistApi;
	/** Tests pass Node's http. The app loads it with require when this is omitted. */
	http?: { createServer: (fn: (req: NodeReq, res: NodeRes) => void) => NodeServer };
}): Promise<RunningServer> {
	const http = opts.http ?? loadHttp();
	let last: unknown;
	for (let i = 0; i < PORT_TRIES; i++) {
		const port = opts.port + i;
		if (port > 65535) break;
		try {
			const server = await listen(http, port, (req, res) => onRequest(req, res, opts));
			return {
				port,
				close: () =>
					new Promise((resolve) => {
						server.close(() => resolve());
					}),
			};
		} catch (e) {
			last = e;
			const code = e && typeof e === "object" && "code" in e ? (e as { code?: string }).code : "";
			if (code !== "EADDRINUSE") break;
		}
	}
	throw last instanceof Error ? last : new Error("Could not listen on 127.0.0.1");
}

function listen(
	http: { createServer: (fn: (req: NodeReq, res: NodeRes) => void) => NodeServer },
	port: number,
	handler: (req: NodeReq, res: NodeRes) => void | Promise<void>,
): Promise<NodeServer> {
	return new Promise((resolve, reject) => {
		const server = http.createServer((req, res) => {
			void Promise.resolve(handler(req, res)).catch((err) => {
				console.error("[obdoist] mcp", err);
				try {
					send(res, 500, { error: "Internal error" });
				} catch {
					/* the response was already sent */
				}
			});
		});
		const fail = (err?: Error) => {
			server.removeListener("listening", ready);
			server.close();
			reject(err ?? new Error("The server could not start"));
		};
		const ready = () => {
			server.removeListener("error", fail);
			server.on("error", (err) => console.error("[obdoist] mcp", err));
			resolve(server);
		};
		server.once("error", fail);
		server.once("listening", ready);
		server.listen(port, "127.0.0.1");
	});
}

async function onRequest(req: NodeReq, res: NodeRes, opts: { token: string; name: string; version: string; vault: string; api: ObdoistApi }): Promise<void> {
	if (!localHost(header(req, "host"))) return send(res, 403, { error: "Forbidden" });
	const origin = header(req, "origin");
	if (origin && !localOrigin(origin)) return send(res, 403, { error: "Forbidden" });
	if (!tokenOk(header(req, "authorization"), opts.token)) return send(res, 401, { error: "Unauthorized" });

	const path = (req.url ?? "").split("?")[0];
	if (path !== "/mcp") return send(res, 404, { error: "Not found" });
	if (req.method === "GET" || req.method === "DELETE") return send(res, 405, { error: "Method not allowed" }, { Allow: "POST" });
	if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" }, { Allow: "POST" });

	let raw: unknown;
	try {
		raw = JSON.parse(await readBody(req));
	} catch {
		return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
	}
	const body = await handleMessages(raw, opts.api, opts);
	if (!body) return send(res, 202, null);
	const accept = header(req, "accept") ?? "";
	if (accept.includes("text/event-stream") && !accept.includes("application/json")) {
		const payload = `event: message\ndata: ${JSON.stringify(body)}\n\n`;
		res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", "Content-Length": Buffer.byteLength(payload) });
		res.end(payload);
		return;
	}
	send(res, 200, body);
}

function localHost(host: string | undefined): boolean {
	if (!host) return true;
	const name = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
	return name === "127.0.0.1" || name === "localhost" || name === "::1";
}

function localOrigin(origin: string): boolean {
	try {
		const url = new URL(origin);
		return url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]" || url.hostname === "::1";
	} catch {
		return false;
	}
}

function tokenOk(headerValue: string | undefined, token: string): boolean {
	const m = /^Bearer\s+(\S+)\s*$/i.exec(headerValue ?? "");
	const got = m?.[1] ?? "";
	if (got.length !== token.length || got.length === 0) return false;
	let diff = 0;
	for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ token.charCodeAt(i);
	return diff === 0;
}

function header(req: NodeReq, name: string): string | undefined {
	const v = req.headers[name];
	return Array.isArray(v) ? v[0] : v;
}

function readBody(req: NodeReq): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > 1_000_000) reject(new Error("Body too large"));
			else chunks.push(chunk);
		});
		req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		req.on("error", reject);
	});
}

function send(res: NodeRes, status: number, body: unknown, extra?: Record<string, string>): void {
	const payload = body == null ? "" : JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		"Content-Length": Buffer.byteLength(payload),
		...extra,
	});
	res.end(payload);
}

declare const require: ((id: string) => { createServer: (fn: (req: NodeReq, res: NodeRes) => void) => NodeServer }) | undefined;

/** The desktop bundle is CommonJS, so this closes over its require. It is not called on mobile. */
function loadHttp(): { createServer: (fn: (req: NodeReq, res: NodeRes) => void) => NodeServer } {
	if (typeof require !== "function") throw new Error("Node is not available");
	return require("http");
}

interface NodeServer {
	close(cb?: () => void): void;
	listen(port: number, host: string): void;
	once(event: string, cb: (err?: Error) => void): void;
	on(event: string, cb: (err?: Error) => void): void;
	removeListener(event: string, cb: (err?: Error) => void): void;
	close(cb?: () => void): void;
}

interface NodeReq {
	method?: string;
	url?: string;
	headers: Record<string, string | string[] | undefined>;
	on(event: "data", cb: (chunk: Buffer) => void): void;
	on(event: "end" | "error", cb: (err?: Error) => void): void;
}

interface NodeRes {
	writeHead(status: number, headers?: Record<string, string | number>): void;
	end(body?: string): void;
}
