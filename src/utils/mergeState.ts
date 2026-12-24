type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasIds = (v: unknown[]): v is (Obj & { id: string })[] =>
  v.every((x) => isObj(x) && typeof x.id === 'string');

/** Structural equality for JSON data; `undefined` properties count as absent. */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => jsonEqual(a[k], b[k]));
  }
  return false;
}

function mergeValue(base: unknown, local: unknown, remote: unknown): unknown {
  if (jsonEqual(local, remote) || jsonEqual(base, local)) return remote;
  if (jsonEqual(base, remote)) return local;
  // Both sides changed. An edit beats a deletion, so nothing edited is lost.
  if (local === undefined) return remote;
  if (remote === undefined) return local;

  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {};
    const out: Obj = {};
    for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const value = mergeValue(b[key], local[key], remote[key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }

  if (Array.isArray(local) && Array.isArray(remote)) {
    const b = Array.isArray(base) ? base : [];
    if (hasIds(local) && hasIds(remote) && hasIds(b)) {
      const index = (list: (Obj & { id: string })[]) => new Map(list.map((x) => [x.id, x]));
      const [bm, lm, rm] = [index(b), index(local), index(remote)];
      const order = (list: { id: string }[]) =>
        list.map((x) => x.id).filter((id) => bm.has(id) && lm.has(id) && rm.has(id));
      const localReordered = !jsonEqual(order(b), order(local));
      const ids = localReordered ? [...lm.keys(), ...rm.keys()] : [...rm.keys(), ...lm.keys()];
      return [...new Set(ids)]
        .map((id) => mergeValue(bm.get(id), lm.get(id), rm.get(id)))
        .filter((x) => x !== undefined);
    }
    if ([...local, ...remote, ...b].every((x) => typeof x === 'string')) {
      const kept = remote.filter((x) => local.includes(x) || !b.includes(x));
      return [...kept, ...local.filter((x) => !b.includes(x) && !kept.includes(x))];
    }
  }
  return local;
}

/**
 * Three-way merge: applies the changes made between `base` and `local` on top of
 * `remote`. When both sides changed the same field, `local` wins.
 */
export function mergeState<T>(base: T, local: T, remote: T): T {
  return mergeValue(base, local, remote) as T;
}
