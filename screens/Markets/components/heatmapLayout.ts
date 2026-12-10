/** Squarified treemap (Bruls et al.) — lays out values in a rect with tiles as close to square as possible. */
export type Rect = { x: number; y: number; w: number; h: number };

export function squarify<T>(items: T[], value: (t: T) => number, rect: Rect): Array<{ item: T; rect: Rect }> {
  const out: Array<{ item: T; rect: Rect }> = [];
  const list = items.filter((i) => value(i) > 0).sort((a, b) => value(b) - value(a));
  const total = list.reduce((s, i) => s + value(i), 0);
  if (!total || rect.w <= 0 || rect.h <= 0) return out;
  const scale = (rect.w * rect.h) / total;
  let { x, y, w, h } = rect;
  let row: T[] = [];
  let rowSum = 0;

  const worst = (sum: number, min: number, max: number, side: number) => {
    const s2 = side * side;
    const a = sum * scale;
    return Math.max((s2 * max * scale) / (a * a), (a * a) / (s2 * min * scale));
  };
  const flush = () => {
    const area = rowSum * scale;
    if (w >= h) {
      const rw = area / h;
      let cy = y;
      for (const it of row) {
        const ih = (value(it) * scale) / rw;
        out.push({ item: it, rect: { x, y: cy, w: rw, h: ih } });
        cy += ih;
      }
      x += rw;
      w -= rw;
    } else {
      const rh = area / w;
      let cx = x;
      for (const it of row) {
        const iw = (value(it) * scale) / rh;
        out.push({ item: it, rect: { x: cx, y, w: iw, h: rh } });
        cx += iw;
      }
      y += rh;
      h -= rh;
    }
    row = [];
    rowSum = 0;
  };

  for (const it of list) {
    const v = value(it);
    const side = Math.min(w, h);
    if (!row.length) {
      row.push(it);
      rowSum = v;
      continue;
    }
    const vals = row.map(value);
    const cur = worst(rowSum, Math.min(...vals), Math.max(...vals), side);
    const next = worst(rowSum + v, Math.min(v, ...vals), Math.max(v, ...vals), side);
    if (next <= cur) {
      row.push(it);
      rowSum += v;
    } else {
      flush();
      row.push(it);
      rowSum = v;
    }
  }
  if (row.length) flush();
  return out;
}

/** the familiar heatmap scale: deep red ≤ −3% · slate at 0 · bright green ≥ +3% */
const STOPS: Array<[number, [number, number, number]]> = [
  [-3, [246, 53, 56]],
  [-2, [191, 64, 69]],
  [-1, [139, 68, 78]],
  [0, [65, 69, 84]],
  [1, [53, 118, 78]],
  [2, [47, 158, 79]],
  [3, [48, 204, 90]],
];

export function heatColor(pct: number, neutral?: [number, number, number]): string {
  const v = Math.max(-3, Math.min(3, pct));
  for (let i = 1; i < STOPS.length; i++) {
    const [b, cb] = STOPS[i];
    if (v <= b) {
      const [a, ca0] = STOPS[i - 1];
      const ca = a === 0 && neutral ? neutral : ca0;
      const cbN = b === 0 && neutral ? neutral : cb;
      const k = (v - a) / (b - a);
      const c = ca.map((x, j) => Math.round(x + (cbN[j] - x) * k));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return 'rgb(48,204,90)';
}
