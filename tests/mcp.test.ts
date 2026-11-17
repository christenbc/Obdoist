import http from "node:http";
import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { linkDependencies } from "../src/deps";
import type { ObdoistApi } from "../src/mcp/api";
import { clientConfig, preferredPort, serverName } from "../src/mcp/config";
import { handleMessages } from "../src/mcp/protocol";
import { startMcpServer } from "../src/mcp/server";
import { runQuery } from "../src/mcp/tasks";
import { callTool, TOOLS } from "../src/mcp/tools";

const TODAY = "2026-11-17";

function sample() {
	const tasks = parseFileTasks("Obdoist/inbox.md", ["- [ ] Call Ana ⏫ ⏳ 2026-11-17 #work", "- [ ] Later ⏳ 2026-12-01", "- [x] Done ✅ 2026-11-16"].join("\n"));
	linkDependencies(tasks);
	return tasks;
}

describe("mcp config", () => {
	it("keeps a saved port and otherwise picks a stable one from the vault", () => {
		expect(preferredPort(38123, "/vaults/a")).toBe(38123);
		expect(preferredPort(0, "/vaults/a")).toBe(preferredPort(0, "/vaults/a"));
		expect(preferredPort(0, "/vaults/a")).not.toBe(preferredPort(0, "/vaults/b"));
		expect(preferredPort(80, "/vaults/a")).toBeGreaterThanOrEqual(38100);
	});

	it("names the server after the vault and puts that name in the pasted block", () => {
		expect(serverName("Tasks")).toBe("Obdoist — Tasks");
		const block = JSON.parse(clientConfig("Tasks", 38123, "abc"));
		expect(block.mcpServers["Obdoist-Tasks"].url).toBe("http://127.0.0.1:38123/mcp");
		expect(block.mcpServers["Obdoist-Tasks"].headers.Authorization).toBe("Bearer abc");
		expect(Object.keys(JSON.parse(clientConfig("Trip to Japan", 1, "abc")).mcpServers)).toEqual(["Obdoist-Trip-to-Japan"]);
	});
});

describe("mcp query", () => {
	it("uses the filter language and hides finished tasks until asked", () => {
		const tasks = sample();
		const today = runQuery(tasks, "today", TODAY, "");
		expect(today.ok && today.data.tasks.map((t) => t.title)).toEqual(["Call Ana"]);
		const done = runQuery(tasks, "completed", TODAY, "");
		expect(done.ok && done.data.tasks.map((t) => t.title)).toEqual(["Done"]);
		const bad = runQuery(tasks, "nope: 1", TODAY, "");
		expect(bad.ok).toBe(false);
	});
});

describe("mcp tools", () => {
	const api: ObdoistApi = {
		queryTasks: async (query) => ({ ok: true, data: { tasks: [], total: 0, truncated: false, query } }) as never,
		getTask: async () => ({ ok: false, error: "Task not found." }),
		listProjects: async () => ({ ok: true, data: [] }),
		listMembers: async () => ({ ok: true, data: [] }),
		habitSummary: async () => ({ ok: true, data: [] }),
		addTask: async (input) => ({ ok: true, data: { task: { title: input.title }, line: input.title } }) as never,
		updateTask: async () => ({ ok: false, error: "no" }),
		completeTask: async () => ({ ok: false, error: "no" }),
		reopenTask: async () => ({ ok: false, error: "no" }),
		cancelTask: async () => ({ ok: false, error: "no" }),
		skipHabit: async () => ({ ok: false, error: "no" }),
		addComment: async () => ({ ok: false, error: "no" }),
	};

	it("lists every operation and refuses a call without a task", async () => {
		expect(TOOLS.map((t) => t.name)).toEqual([
			"query_tasks",
			"get_task",
			"list_projects",
			"list_members",
			"habit_summary",
			"add_task",
			"update_task",
			"complete_task",
			"reopen_task",
			"cancel_task",
			"skip_habit",
			"add_comment",
		]);
		const missing = await callTool(api, "complete_task", {});
		expect(missing).toEqual({ ok: false, error: "Pass id (a task id or ^hb-…), or path and line." });
		const added = await callTool(api, "add_task", { title: "Buy milk", date: "2026-11-18" });
		expect(added.ok && (added.data as { line: string }).line).toBe("Buy milk");
	});
});

describe("mcp protocol", () => {
	const api = { queryTasks: async () => ({ ok: true, data: { tasks: [], total: 0, truncated: false } }) } as ObdoistApi;

	it("answers initialize and turns a notification into no response", async () => {
		const init = await handleMessages({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, api, {
			name: "Obdoist — Tasks",
			version: "0.12.9",
			vault: "Tasks",
		});
		expect(init && "result" in init && (init.result as { serverInfo: { name: string } }).serverInfo.name).toBe("Obdoist — Tasks");
		const note = await handleMessages({ jsonrpc: "2.0", method: "notifications/initialized" }, api, { name: "n", version: "0", vault: "Tasks" });
		expect(note).toBeNull();
	});

	it("serves tools/list and query_tasks over the loopback server", async () => {
		const running = await startMcpServer({
			port: 39221,
			token: "secret-token",
			name: "Obdoist — Tasks",
			version: "0.12.9",
			vault: "Tasks",
			api,
			http,
		});
		try {
			const denied = await post(running.port, { jsonrpc: "2.0", id: 1, method: "tools/list" }, "");
			expect(denied.status).toBe(401);
			const listed = await post(running.port, { jsonrpc: "2.0", id: 2, method: "tools/list" }, "secret-token");
			expect(listed.status).toBe(200);
			expect(listed.body.result.tools.map((t: { name: string }) => t.name)).toContain("query_tasks");
			const queried = await post(running.port, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "query_tasks", arguments: { query: "today" } } }, "secret-token");
			expect(queried.body.result.isError).toBe(false);
			expect(JSON.parse(queried.body.result.content[0].text).total).toBe(0);
		} finally {
			await running.close();
		}
	});
});

async function post(port: number, body: unknown, token: string): Promise<{ status: number; body: any }> {
	const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${token}` },
		body: JSON.stringify(body),
	});
	const text = await res.text();
	return { status: res.status, body: text ? JSON.parse(text) : null };
}
