import { describe, expect, it } from "vitest";
import { parseFileTasks, parseLine, patchLine } from "../src/codec";
import { sortTasks } from "../src/filters";
import { DEFAULT_VIEW } from "../src/settings";

describe("emoji in a task name", () => {
	it.each(["🧭", "🎯", "📅", "✅", "🔔", "👤", "🔺"])("keeps %s at the end of a note title", (e) => {
		const p = parseLine(`- [ ] [[Plan ${e}]] ⏳ 2026-12-29`)!;
		expect(p.title).toBe(`[[Plan ${e}]]`);
		expect(p.scheduled).toBe("2026-12-29");
		expect(p.priority).toBe(4);
		expect(p.goal).toBeUndefined();
		expect(p.assignee).toBeUndefined();
	});

	it.each(["🧭", "🎯"])("keeps a bare %s in a plain title", (e) => {
		expect(parseLine(`- [ ] ${e} Plan ${e} ➕ 2026-12-29`)!.title).toBe(`${e} Plan ${e}`);
	});

	it("still reads the goal and the target", () => {
		const p = parseLine("- [ ] Correr 🎯 🧭 [[Salud 🎯]] 🎯 3 👤 [[Ana 🧭]] 🔁 every week")!;
		expect(p).toMatchObject({ title: "Correr 🎯", goal: "Salud 🎯", target: 3, assignee: "Ana 🧭", recurrence: "every week" });
	});

	it("patches around the name without touching it", () => {
		const line = "- [ ] [[Plan 🔺 📅 2026-01-01]] 🎯";
		expect(patchLine(line, { priority: 2 })).toBe(`${line} ⏫`);
		expect(patchLine(line, { due: "2026-12-30" })).toBe(`${line} 📅 2026-12-30`);
		expect(patchLine("- [ ] a 📅 2026-12-30", { title: "[[b 🎯]]" })).toBe("- [ ] [[b 🎯]] 📅 2026-12-30");
		expect(patchLine("- [ ] a", { goal: "Meta 🎯", priority: 1 })).toBe("- [ ] a 🧭 [[Meta 🎯]] 🔺");
	});
});

describe("sort by name", () => {
	it("ignores leading emoji and link brackets", () => {
		const lines = ["- [ ] 🎯 delta", "- [ ] [[charlie 🧭]]", "- [ ] bravo", "- [ ] 🔥 [[alfa]]", "- [ ] echo"];
		const titles = sortTasks(parseFileTasks("s.md", lines.join("\n")), { ...DEFAULT_VIEW, sortBy: "name", descending: false }).map((t) => t.title);
		expect(titles).toEqual(["🔥 [[alfa]]", "bravo", "[[charlie 🧭]]", "🎯 delta", "echo"]);
	});
});
