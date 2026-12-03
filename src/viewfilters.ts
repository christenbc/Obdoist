import { DEFAULT_VIEW } from "./settings";
import type { ViewState } from "./model";

/** The Layout filters that can hide tasks: what the "filtered" notice lists. Display options (grouping, sorting, completed) are not here. */
export type ViewFilterKey = "priority" | "label" | "assignee" | "hideBlocked" | "onlyInProgress";

export interface ActiveViewFilter {
	key: ViewFilterKey;
	/** the view-state change that switches this filter off */
	clear: Partial<ViewState>;
}

const KEYS: ViewFilterKey[] = ["priority", "label", "assignee", "hideBlocked", "onlyInProgress"];

/** Layout filters of a view that differ from their default, in menu order. */
export function activeViewFilters(view: ViewState): ActiveViewFilter[] {
	return KEYS.filter((k) => view[k] !== DEFAULT_VIEW[k]).map((key) => ({ key, clear: { [key]: DEFAULT_VIEW[key] } }));
}

/** The change that switches every given filter off at once. */
export const clearAll = (filters: ActiveViewFilter[]): Partial<ViewState> => filters.reduce<Partial<ViewState>>((all, f) => ({ ...all, ...f.clear }), {});
