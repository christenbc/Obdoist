import { describe, expect, it } from "vitest";
import { setLanguage } from "../src/i18n";
import { deleteConfirmLabel } from "../src/views/DeleteTask";

describe("deleteConfirmLabel", () => {
	it("names the tasks alone, every note, or only the checked notes", () => {
		setLanguage("en");
		expect(deleteConfirmLabel(3, 0, 3)).toBe("Tasks only");
		expect(deleteConfirmLabel(3, 3, 3)).toBe("Tasks and notes");
		expect(deleteConfirmLabel(3, 1, 3)).toBe("Tasks and checked notes");
		expect(deleteConfirmLabel(1, 0, 2)).toBe("Task only");
		expect(deleteConfirmLabel(1, 2, 2)).toBe("Task and note");
		expect(deleteConfirmLabel(1, 1, 2)).toBe("Task and checked notes");
		setLanguage("es");
	});
});
