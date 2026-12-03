/**
 * An event target as an element. `instanceof HTMLElement` is false for a node of a popout window,
 * which has its own HTMLElement, so the node is asked with `instanceOf`, which works in every window.
 */
export function targetElement(target: EventTarget | null): HTMLElement | null {
	const node = target as Node | null;
	return node?.instanceOf(HTMLElement) ? node : null;
}

/** An event handler written as an async function. Events do not wait for the promise, so it is marked as ignored. */
export function asHandler(fn: () => Promise<void>): () => void {
	return () => {
		void fn();
	};
}
