import { PROBES, ENUMS, renderPatch, diff, rms } from './probes.mjs';
const det = [renderPatch({}), renderPatch({})];
console.log('determinism diff', diff(det[0], det[1]), 'rms', rms(det[0]));
const res = {};
for (const [key, label, common, a, b] of PROBES) {
  const k = key.replace(/r$/, '');
  const ra = renderPatch({ ...common, [k]: a }), rb = renderPatch({ ...common, [k]: b });
  const d = diff(ra, rb);
  res[key] = d;
  console.log(key.padEnd(6), label.padEnd(26), 'diff', d.toFixed(5), 'rms', rms(ra).toFixed(4), rms(rb).toFixed(4));
}
for (const [key, label, common, n] of ENUMS) {
  const renders = [];
  for (let v = 0; v < n; v++) renders.push(renderPatch({ ...common, [key]: v }));
  const groups = [];
  renders.forEach((r, v) => {
    const g = groups.find(g => diff(renders[g[0]], r) < 1e-6);
    if (g) g.push(v); else groups.push([v]);
  });
  console.log(key, label, 'distinct groups:', JSON.stringify(groups));
}
