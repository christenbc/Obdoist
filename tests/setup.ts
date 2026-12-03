// The tests run in Node, where `window` does not exist. The plugin calls window.setTimeout and
// friends so that they work in popout windows; here they are the same timers as the global ones.
if (typeof (globalThis as { window?: unknown }).window === "undefined") {
	(globalThis as { window?: unknown }).window = globalThis;
}
