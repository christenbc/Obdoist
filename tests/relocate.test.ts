import { describe, expect, it } from "vitest";
import { leavesView, placeOf } from "../src/views/relocate";

describe("placeOf", () => {
	it("sends a task with no project to the inbox", () => {
		expect(placeOf(undefined)).toEqual({ type: "inbox" });
	});

	it("sends a task to that project's view", () => {
		expect(placeOf("Hogar")).toEqual({ type: "project", name: "Hogar" });
	});
});

describe("leavesView", () => {
	it("stays when the task is already on this screen", () => {
		expect(leavesView({ type: "project", name: "Hogar" }, "Hogar")).toBe(false);
		expect(leavesView({ type: "inbox" }, undefined)).toBe(false);
	});

	it("leaves when the task moves to another project, or off the inbox", () => {
		expect(leavesView({ type: "inbox" }, "Hogar")).toBe(true);
		expect(leavesView({ type: "project", name: "Hogar" }, undefined)).toBe(true);
		expect(leavesView({ type: "project", name: "Hogar" }, "Compras")).toBe(true);
		expect(leavesView({ type: "today" }, "Hogar")).toBe(true);
	});
});
