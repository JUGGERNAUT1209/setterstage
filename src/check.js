// Does a frame match the set? Compares where people were found in the picture with where they were
// placed on the stage. It can count and measure; it cannot tell who is who, and it says so.
const clip = (b) => b.map((v) => Math.min(1, Math.max(0, v)));
const r3 = (v) => Math.round(v * 1000) / 1000;

/** What the stage expects, small enough to travel with the job: names and boxes, 0 to 1. */
export const expected = ({ layout, width, height }) => layout.filter((l) => l.kind === 'actor' && !l.offscreen)
  .map((l) => ({ name: l.name, box: clip([l.bbox[0] / width, l.bbox[1] / height, l.bbox[2] / width, l.bbox[3] / height]).map(r3) }))
  .filter((l) => l.box[2] - l.box[0] > 0.01 && l.box[3] - l.box[1] > 0.02);

const mid = (b) => (b[0] + b[2]) / 2, tall = (b) => b[3] - b[1], wide = (b) => b[2] - b[0];
const cover = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w > 0 && h > 0 ? (w * h) / Math.min(wide(a) * tall(a), wide(b) * tall(b)) : 0; };

/** want: from expected(). found: [{ box, score }]. → { ok, issues: [text] } */
export function compare(want, found) {
  const issues = [];
  const real = found.filter((f) => f.score >= 0.35 && tall(f.box) > 0.06);
  // nearest pairs first, so one person far off does not push everyone else along
  const pairs = want.flatMap((w, i) => real.map((f, j) => ({ i, j, d: Math.hypot(mid(w.box) - mid(f.box), (w.box[1] - f.box[1]) / 2) }))).sort((a, b) => a.d - b.d);
  const mate = new Map(), used = new Set();
  for (const p of pairs) if (p.d < 0.45 && !mate.has(p.i) && !used.has(p.j)) { mate.set(p.i, real[p.j]); used.add(p.j); }
  want.forEach((w, i) => {
    if (mate.has(i)) return;
    const behind = want.some((o, k) => k !== i && mate.has(k) && cover(o.box, w.box) > 0.5);
    issues.push(behind ? `${w.name} was not found. They may be hidden behind someone.` : `${w.name} seems to be missing.`);
  });
  const extra = real.filter((f, j) => !used.has(j) && f.score >= 0.5 && ![...mate.values()].some((m) => cover(m.box, f.box) > 0.8)).length;
  if (extra) issues.push(extra === 1 ? 'There is one person more than you placed.' : `There are ${extra} people more than you placed.`);
  const ratios = [...mate].map(([i, f]) => tall(f.box) / tall(want[i].box)).sort((a, b) => a - b), k = ratios[Math.floor(ratios.length / 2)];
  if (k > 1.35) issues.push('The framing is tighter than your camera.');
  else if (k < 0.7) issues.push('The framing is wider than your camera.');
  else for (const [i, f] of mate) { const dx = mid(f.box) - mid(want[i].box); if (Math.abs(dx) > 0.13) issues.push(`${want[i].name} stands further ${dx < 0 ? 'left' : 'right'} than you placed them.`); }
  return { ok: !issues.length, issues };
}
