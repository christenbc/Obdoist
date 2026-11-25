/**
 * Double-ring glyph from the brand kit, redrawn in Obsidian's 100×100 icon box.
 * The outer ring is the same stroke as the inner one; the inner ring and check
 * keep their shape and sit inside it.
 * The brand tile uses a stroke of 84 in its 616-wide drawing; that reads as a
 * blob next to the ribbon. Lucide icons (the ribbon) are stroke 2 in a 24 box,
 * which is 8.333 here. The stroke is currentColor, so it follows the theme.
 */
export const OBDOIST_ICON =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="8.333"><circle cx="50" cy="50" r="42.532"/><circle cx="50" cy="50" r="27.312"/><path d="M38.324 50.834l8.965 8.965 15.637-17.722"/></svg>';
