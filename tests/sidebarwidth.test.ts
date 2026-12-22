import { describe, expect, it } from "vitest";
import { clampSidebar, SIDEBAR_MAX, SIDEBAR_MIN } from "../src/views/sidebarwidth";

describe("clampSidebar", () => {
	it("keeps a width that fits", () => {
		expect(clampSidebar(320.4, 1400)).toBe(320);
	});

	it("stops at the narrowest and the widest", () => {
		expect(clampSidebar(20, 1400)).toBe(SIDEBAR_MIN);
		expect(clampSidebar(900, 1400)).toBe(SIDEBAR_MAX);
	});

	it("leaves room for the tasks in a narrow pane", () => {
		expect(clampSidebar(450, 700)).toBe(340);
		expect(clampSidebar(450, 400)).toBe(SIDEBAR_MIN);
	});
});
