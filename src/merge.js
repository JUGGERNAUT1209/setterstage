/** Undo must never lose a render: keep everything there is now, and put removed takes back where they were. */
export function mergeOutputs(before = [], now = []) {
  const out = [...now];
  const at = (url) => out.findIndex((o) => o.url === url);
  before.forEach((o, i) => {
    if (at(o.url) >= 0) return;
    const prev = before.slice(0, i).reverse().find((x) => at(x.url) >= 0);
    const next = before.slice(i + 1).find((x) => at(x.url) >= 0);
    out.splice(prev ? at(prev.url) + 1 : next ? at(next.url) : out.length, 0, o);
  });
  return out;
}
