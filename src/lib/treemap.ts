/**
 * Strip treemap: area follows value, and tiles keep the order they were given,
 * so the map reads in the same order as the lecture list under it.
 */

export interface TreemapItem {
  id: string;
  value: number;
}

export interface TreemapTile extends TreemapItem {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Tiles read best slightly wider than tall. */
const IDEAL_ASPECT = 1.3;

/**
 * Fills the box in rows, each row from right to left for a right-to-left page.
 * The row breaks are the ones whose worst tile is closest to the ideal shape.
 * Items without a positive value are left out.
 */
export function treemap(items: TreemapItem[], width: number, height: number): TreemapTile[] {
  const usable = items.filter((i) => i.value > 0);
  const total = usable.reduce((a, i) => a + i.value, 0);
  if (total === 0 || width <= 0 || height <= 0) return [];

  const rowValue = (from: number, to: number) =>
    usable.slice(from, to).reduce((a, i) => a + i.value, 0);

  const rowCost = (from: number, to: number) => {
    const sum = rowValue(from, to);
    const rowHeight = (sum / total) * height;
    return Math.max(
      ...usable.slice(from, to).map((item) => {
        const aspect = ((item.value / sum) * width) / rowHeight;
        return Math.max(aspect / IDEAL_ASPECT, IDEAL_ASPECT / aspect);
      }),
    );
  };

  // best[i]: the cheapest way to lay out items from i to the end.
  const best: { cost: number; end: number }[] = [];
  best[usable.length] = { cost: 0, end: usable.length };
  for (let from = usable.length - 1; from >= 0; from -= 1) {
    let choice = { cost: Infinity, end: usable.length };
    for (let end = from + 1; end <= usable.length; end += 1) {
      const cost = Math.max(rowCost(from, end), best[end]!.cost);
      if (cost < choice.cost) choice = { cost, end };
    }
    best[from] = choice;
  }

  const tiles: TreemapTile[] = [];
  let y = 0;
  for (let from = 0; from < usable.length; from = best[from]!.end) {
    const row = usable.slice(from, best[from]!.end);
    const sum = rowValue(from, best[from]!.end);
    const rowHeight = (sum / total) * height;
    let right = width;
    for (const item of row) {
      const tileWidth = (item.value / sum) * width;
      right -= tileWidth;
      tiles.push({ ...item, x: right, y, width: tileWidth, height: rowHeight });
    }
    y += rowHeight;
  }
  return tiles;
}
