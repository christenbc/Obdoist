/**
 * Side-by-side lanes for blocks that overlap in time, the same greedy packing the task grid uses.
 * `start` and `end` are minutes; the result keeps the input order.
 */
export function packLanes<T extends { start: number; end: number }>(items: T[]): Array<T & { lane: number; lanes: number }> {
	const order = items
		.map((item, i) => ({ item, i, lane: 0, lanes: 1 }))
		.sort((a, b) => a.item.start - b.item.start || b.item.end - a.item.end || a.i - b.i);
	let cluster: typeof order = [];
	let clusterEnd = -1;
	let laneEnds: number[] = [];
	const flush = () => {
		for (const p of cluster) p.lanes = laneEnds.length || 1;
		cluster = [];
		laneEnds = [];
	};
	for (const p of order) {
		if (p.item.start >= clusterEnd) {
			flush();
			clusterEnd = -1;
		}
		let lane = laneEnds.findIndex((e) => e <= p.item.start);
		if (lane === -1) {
			lane = laneEnds.length;
			laneEnds.push(p.item.end);
		} else laneEnds[lane] = p.item.end;
		p.lane = lane;
		cluster.push(p);
		clusterEnd = Math.max(clusterEnd, p.item.end);
	}
	flush();
	return order.sort((a, b) => a.i - b.i).map((p) => Object.assign({}, p.item, { lane: p.lane, lanes: p.lanes }));
}
