/**
 * Three-way merge of two edits of the same saved document: `local` and `remote`
 * both started from `base`. Changes to different things are both kept; when
 * both changed the same value, `local` (the newer action) wins and `conflict`
 * is reported.
 */
import { isPlain } from './state.ts';

export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((x, i) => equal(x, b[i]));
  }
  if (!isPlain(a) || !isPlain(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
  );
}

type Item = { id: string };
const isItemList = (v: unknown): v is Item[] =>
  Array.isArray(v) && v.every((x) => isPlain(x) && typeof x.id === 'string');

export function merge3<T>(base: T, local: T, remote: T): { value: T; conflict: boolean } {
  let conflict = false;

  const merge = (b: unknown, l: unknown, r: unknown): unknown => {
    if (equal(l, r)) return l;
    if (equal(l, b)) return r;
    if (equal(r, b)) return l;

    if (isPlain(l) && isPlain(r)) {
      const from = isPlain(b) ? b : {};
      const out: Record<string, unknown> = {};
      for (const key of new Set([...Object.keys(r), ...Object.keys(l)])) {
        const own = (o: Record<string, unknown>) => (Object.hasOwn(o, key) ? o[key] : undefined);
        const value = merge(own(from), own(l), own(r));
        if (value !== undefined) out[key] = value;
      }
      return out;
    }

    // Lists of records with ids (grade parts) merge record by record.
    if (isItemList(l) && isItemList(r)) {
      const byId = (v: unknown) => new Map((isItemList(v) ? v : []).map((x) => [x.id, x]));
      const [bs, ls, rs] = [byId(b), byId(l), byId(r)];
      const order = applyOrder(
        [...new Set([...rs.keys(), ...ls.keys()])],
        l.map((x) => x.id),
      );
      return order.flatMap((id) => {
        const value = merge(bs.get(id), ls.get(id), rs.get(id));
        return value === undefined ? [] : [value];
      });
    }

    conflict = true;
    return l;
  };

  const value = merge(base, local, remote) as T;
  return { value, conflict };
}

/**
 * Puts `natural` ids in the `saved` order. Ids the saved order has never seen
 * (new content) follow their natural predecessor; saved ids that no longer
 * exist are ignored.
 */
export function applyOrder(natural: string[], saved: string[] | null | undefined): string[] {
  if (!saved) return natural;
  const exists = new Set(natural);
  const result = [...new Set(saved.filter((id) => exists.has(id)))];
  const placed = new Set(result);
  natural.forEach((id, i) => {
    if (placed.has(id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const before = result.indexOf(natural[j]!);
      if (before >= 0) {
        at = before + 1;
        break;
      }
    }
    result.splice(at, 0, id);
    placed.add(id);
  });
  return result;
}
