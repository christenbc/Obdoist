/**
 * MCP JSON-RPC, without a socket. The HTTP server is the only caller that
 * knows about ports and tokens.
 */
import type { ObdoistApi } from "./api";
import { callTool, TOOLS } from "./tools";

export const PROTOCOL_VERSIONS = ["2025-03-26", "2025-06-18", "2024-11-05"] as const;
const DEFAULT_VERSION = "2025-03-26";

export interface RpcMessage {
	jsonrpc?: string;
	id?: number | string | null;
	method?: string;
	params?: unknown;
}

export interface RpcOk {
	jsonrpc: "2.0";
	id: number | string | null;
	result: unknown;
}

export interface RpcErr {
	jsonrpc: "2.0";
	id: number | string | null;
	error: { code: number; message: string };
}

export function handleMessages(
	raw: unknown,
	api: ObdoistApi,
	info: { name: string; version: string; vault: string },
): Promise<RpcOk | RpcErr | (RpcOk | RpcErr)[] | null> {
	if (Array.isArray(raw)) return batch(raw, api, info);
	return handleOne(raw, api, info);
}

async function batch(raw: unknown[], api: ObdoistApi, info: { name: string; version: string; vault: string }): Promise<(RpcOk | RpcErr)[] | null> {
	const out: (RpcOk | RpcErr)[] = [];
	for (const item of raw) {
		const one = await handleOne(item, api, info);
		if (one) out.push(one);
	}
	return out.length ? out : null;
}

async function handleOne(raw: unknown, api: ObdoistApi, info: { name: string; version: string; vault: string }): Promise<RpcOk | RpcErr | null> {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return err(null, -32600, "Invalid request");
	const msg = raw as RpcMessage;
	const id = msg.id === undefined ? undefined : msg.id;
	const method = msg.method ?? "";
	if (id === undefined) return null;
	if (msg.jsonrpc !== "2.0" || !method) return err(id, -32600, "Invalid request");
	switch (method) {
		case "initialize":
			return ok(id, {
				protocolVersion: versionOf(msg.params),
				capabilities: { tools: {} },
				serverInfo: { name: info.name, version: info.version },
				instructions: `Obdoist tasks in the vault "${info.vault}". Query with the English filter language. Writes patch task lines and habit logs; they do not rewrite a note.`,
			});
		case "ping":
			return ok(id, {});
		case "tools/list":
			return ok(id, { tools: TOOLS });
		case "tools/call":
			return call(id, api, msg.params);
		default:
			return err(id, -32601, `Method not found: ${method}`);
	}
}

async function call(id: number | string | null, api: ObdoistApi, params: unknown): Promise<RpcOk> {
	const rec = params && typeof params === "object" && !Array.isArray(params) ? (params as Record<string, unknown>) : {};
	const name = typeof rec.name === "string" ? rec.name : "";
	const result = await callTool(api, name, rec.arguments ?? {});
	return ok(id, {
		content: [{ type: "text", text: result.ok ? JSON.stringify(result.data, null, 2) : result.error }],
		isError: !result.ok,
	});
}

function versionOf(params: unknown): string {
	const asked = params && typeof params === "object" && !Array.isArray(params) ? (params as Record<string, unknown>).protocolVersion : undefined;
	return typeof asked === "string" && (PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : DEFAULT_VERSION;
}

function ok(id: number | string | null, result: unknown): RpcOk {
	return { jsonrpc: "2.0", id, result };
}

function err(id: number | string | null, code: number, message: string): RpcErr {
	return { jsonrpc: "2.0", id, error: { code, message } };
}
