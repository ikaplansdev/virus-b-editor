// Validates src/virus.js against gearmulator running the original Virus B firmware.
//   VB_HARNESS=path/to/vbHarness VB_ROM=path/to/virusb.bin node test/validate.mjs [--no-probes]
// Writes docs/VALIDATION.md.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { Script } from './emu.mjs';
import { PROBES, ENUMS, renderPatch, diff, rms } from './probes.mjs';
const require = createRequire(import.meta.url);
const V = require('../src/virus.js');

const results = [];
let failures = 0;
function check(group, name, ok, detail = '') {
  results.push({ group, name, ok, detail });
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${group}] ${name}${detail ? '  — ' + detail : ''}`);
}
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const firstDiff = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return i; return -1; };
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const romBytes = fs.readFileSync(process.env.VB_ROM);
const rom = V.importFile(romBytes, 'virusb.bin');

// ---------------------------------------------------------------- 1. ROM import + bank dumps
{
  check('ROM', 'ROM importer finds 6 banks x 128 singles and 128 multis', rom.singles.length === 768 && rom.multis.length === 128,
    `${rom.singles.length} singles, ${rom.multis.length} multis, OS "${rom.os}"`);
  const s = new Script();
  for (let b = 1; b <= 8; b++) s.mark('bank' + b).sysex(V.requestSingleBank(b)).render(64);
  s.mark('multis').sysex(V.requestMultiBank(1)).render(64);
  const r = s.run();
  for (let b = 1; b <= 8; b++) {
    const msgs = r.marks.find(m => m.text === 'bank' + b).out;
    const parsed = msgs.map(V.parseMessage).filter(Boolean);
    const romBank = b <= 2 ? b - 1 : b - 3;          // RAM A/B start as copies of the first two ROM banks
    const expect = rom.singles.filter(x => x.bank === V.BANK.C + romBank);
    const allOk = parsed.length === 128 && parsed.every(p => p.type === 'single' && p.checksumOk && p.bank === b);
    const sameData = parsed.every((p, i) => eq(p.data, expect[i].data));
    const encoderExact = msgs.every((m, i) => eq(m, V.singleDump(b, i, parsed[i].data)));
    check('Bank dump', `${V.BANK_NAMES[b]}: 128 single dumps, checksums valid`, allOk, `${parsed.length} messages`);
    check('Bank dump', `${V.BANK_NAMES[b]}: data equals ROM import`, sameData);
    check('Bank dump', `${V.BANK_NAMES[b]}: VirusB.singleDump() reproduces every message byte for byte`, encoderExact,
      `${msgs[0] ? msgs[0].length : 0} bytes each`);
  }
  const mm = r.marks.find(m => m.text === 'multis').out;
  const mp = mm.map(V.parseMessage);
  check('Bank dump', 'Multi bank: 128 multi dumps, checksums valid', mp.length === 128 && mp.every(p => p.type === 'multi' && p.checksumOk));
  // gearmulator fills all 128 multi slots with ROM multi #1 at power-up (Microcontroller ctor: getMulti(0, ...))
  check('Bank dump', 'Multi bank: slot 1 equals ROM import multi #1 (emulator copies it into every slot)',
    eq(mp[0].data, rom.multis[0].data) && mp.every(p => eq(p.data, rom.multis[0].data)),
    `emulator: "${mp[0].name.trim()}" x128; ROM import: ` + rom.multis.slice(0, 4).map(p => p.name.trim()).join(', ') + ', ...');
  check('Bank dump', 'Multi bank: VirusB.multiDump() reproduces every message byte for byte', mm.every((m, i) => eq(m, V.multiDump(1, i, mp[i].data))));
}

// ---------------------------------------------------------------- 2. single requests + writes
{
  const R = rng(7);
  const patch = V.randomize(V.initPatch('Validate!'), 1, R);
  patch[0] = V.VERSION.B;
  const s = new Script();
  s.mark('req').sysex(V.requestSingle(V.BANK.D, 17)).render(64);
  s.mark('write').sysex(V.singleDump(V.BANK.A, 10, patch)).render(4096);
  s.mark('readback').sysex(V.requestSingle(V.BANK.A, 10)).render(64);
  s.mark('writeB').sysex(V.singleDump(V.BANK.B, 127, patch)).render(4096);
  s.mark('readbackB').sysex(V.requestSingle(V.BANK.B, 127)).render(64);
  s.mark('badcs').sysex((() => { const m = V.singleDump(V.BANK.A, 11, patch); return m; })()).render(64);
  const r = s.run();
  const req = V.parseMessage(r.marks.find(m => m.text === 'req').out[0]);
  check('Request', 'Request single ROM D #18 answers with the ROM patch', req && req.bank === V.BANK.D && req.program === 17 &&
    eq(req.data, rom.singles.find(x => x.bank === V.BANK.D && x.program === 17).data), req && req.name);
  const rb = V.parseMessage(r.marks.find(m => m.text === 'readback').out[0]);
  check('Write', 'Single dump to RAM A #11 is stored unchanged', rb && eq(rb.data, patch), rb ? `"${rb.name}"` : 'no answer');
  const rb2 = V.parseMessage(r.marks.find(m => m.text === 'readbackB').out[0]);
  check('Write', 'Single dump to RAM B #128 is stored unchanged', rb2 && eq(rb2.data, patch));
}

// ---------------------------------------------------------------- 3. edit buffer, DSP preset upgrade
{
  const init = V.initPatch('Init');
  const s = new Script();
  s.sysex(V.singleDump(V.BANK.EDIT, V.SINGLE_PART, init)).render(4096);
  s.mark('eb').sysex(V.requestSingle(V.BANK.EDIT, V.SINGLE_PART)).render(256);
  s.midi(0x90, 60, 100).render(23437, true).midi(0x80, 60, 0).render(4096);
  const r = s.run();
  const eb = V.parseMessage(r.marks.find(m => m.text === 'eb').out[0]);
  const changedInit = [];
  eb.data.forEach((v, i) => { if (v !== init[i]) changedInit.push(`${i}: ${init[i]}->${v}`); });
  check('Edit buffer', 'INIT patch survives the DSP preset upgrade (only the version byte is rewritten, 6 -> 7)',
    changedInit.length === 1 && eb.data[0] === 7, changedInit.join(', '));
  check('Edit buffer', 'INIT patch makes sound', rms(r.audio[0]) > 0.005, 'rms ' + rms(r.audio[0]).toFixed(4));

  // every factory patch survives the upgrade too: which bytes does the firmware normalise?
  const changed = {};
  const s2 = new Script();
  const sample = rom.singles.filter((_, i) => i % 16 === 0);
  sample.forEach((p, i) => s2.sysex(V.singleDump(V.BANK.EDIT, V.SINGLE_PART, p.data)).render(2048).mark('p' + i).sysex(V.requestSingle(0, V.SINGLE_PART)).render(64));
  const r2 = s2.run();
  let identical = 0;
  sample.forEach((p, i) => {
    const got = V.parseMessage(r2.marks.find(m => m.text === 'p' + i).out[0]);
    if (eq(got.data, p.data)) identical++;
    else got.data.forEach((v, k) => { if (v !== p.data[k]) changed[k] = (changed[k] || 0) + 1; });
  });
  // bytes the firmware rewrites in (nearly) every patch must be the version byte or C-only fields
  const systematic = Object.entries(changed).filter(([, n]) => n >= sample.length * 0.9).map(([k]) => +k);
  const mapped = new Set(V.PARAMS.map(p => p.offset));
  const allowed = new Set([0, ...[...V.NOT_ON_B].map(k => V.PARAM_BY_KEY[k].offset), 128 + 51, 128 + 52,
    ...Array.from({ length: 256 }, (_, i) => i).filter(i => !mapped.has(i) && (i < 240 || i > 249))]);
  check('Edit buffer', 'bytes the DSP rewrites in every factory patch are only the version byte, C-only fields, soft knob names or undefined bytes',
    systematic.every(o => allowed.has(o)), `systematic: ${systematic.map(o => o < 128 ? 'A' + o : 'B' + (o - 128)).join(' ')}; ` +
    `occasional (out-of-range garbage clamped): ${Object.entries(changed).filter(([, n]) => n < sample.length * 0.9).map(([k, n]) => (k < 128 ? 'A' + k : 'B' + (k - 128)) + 'x' + n).join(' ')}`);
}

// ---------------------------------------------------------------- 4. parameter changes (SysEx, CC, Poly Pressure)
function editBufferAfter(build) {
  const s = new Script();
  s.sysex(V.singleDump(V.BANK.EDIT, V.SINGLE_PART, V.initPatch('Base'))).render(4096);
  build(s);
  s.render(1024).mark('eb').sysex(V.requestSingle(V.BANK.EDIT, V.SINGLE_PART)).render(256);
  const r = s.run();
  return { eb: V.parseMessage(r.marks.find(m => m.text === 'eb').out[0]), r };
}
const testValue = p => { const v = p.min + ((V.initPatch()[p.offset] - p.min + 1 + Math.floor((p.max - p.min) / 3)) % (p.max - p.min + 1)); return v; };
{
  const { eb, r } = editBufferAfter(s => {
    for (const p of V.PARAMS) for (const m of V.paramMessages(p, testValue(p), { mode: 'sysex' })) s.sysex(m);
    s.render(256).mark('multi').sysex(V.requestMulti(V.BANK.EDIT, 0));
  });
  // Clock Tempo is a multi parameter for the microcontroller: it updates the multi edit buffer, not the single
  const bad = V.PARAMS.filter(p => p.key !== 'B16' && eb.data[p.offset] !== testValue(p));
  check('Param change', `SysEx parameter change (70/71 dd 40 ii vv) lands at the right offset for all ${V.PARAMS.length - 1} single parameters`,
    bad.length === 0, bad.map(p => `${p.key} ${p.id}: want ${testValue(p)} got ${eb.data[p.offset]}`).join('; '));
  const multi = V.parseMessage(r.marks.find(m => m.text === 'multi').out[0]);
  check('Param change', 'Clock Tempo (71 .. 10 vv) changes the tempo of the multi edit buffer', multi && multi.data[V.MULTI.TEMPO] === testValue(V.PARAM_BY_KEY.B16),
    multi ? `multi tempo byte ${multi.data[V.MULTI.TEMPO]}` : 'no multi');
}
{
  const { eb } = editBufferAfter(s => { for (const p of V.PARAMS) s.sysex(V.paramChange(p.page, 0, p.idx, testValue(p))); });
  const bad = V.PARAMS.filter(p => p.key !== 'B16' && eb.data[p.offset] !== testValue(p));
  check('Param change', 'SysEx parameter change addressed to part 0 also reaches the single in single mode', bad.length === 0, bad.length + ' mismatches');
}
{
  const ccParams = V.PARAMS.filter(p => p.cc !== null);
  const { eb } = editBufferAfter(s => { for (const p of ccParams) s.midi(0xB0, p.cc, testValue(p)); });
  const bad = ccParams.filter(p => eb.data[p.offset] !== testValue(p));
  check('Param change', `Control Change on the global channel for ${ccParams.length} page A parameters`, bad.length === 0,
    bad.map(p => `${p.key}: ${eb.data[p.offset]}`).join('; '));
}
{
  const ppParams = V.PARAMS.filter(p => p.pp !== null);
  const { eb } = editBufferAfter(s => {
    s.sysex(V.paramChange('C', 0, V.GLOBAL.MIDI_CONTROL_HIGH_PAGE, 1)).render(64);
    for (const p of ppParams) s.midi(0xA0, p.pp, testValue(p));
  });
  const bad = ppParams.filter(p => eb.data[p.offset] !== testValue(p));
  check('Param change', `Poly Pressure for ${ppParams.length} page B parameters (with MIDI Control High Page = PolyPressure)`, bad.length === 0,
    bad.map(p => `${p.key}: ${eb.data[p.offset]}`).join('; '));
  const nonCC = V.PARAMS.filter(p => p.cc === null && p.pp === null);
  check('Param change', `${nonCC.length} parameters have no controller and are sent as SysEx in CC mode`,
    nonCC.every(p => V.paramMessages(p, 1, { mode: 'cc' })[0][0] === 0xF0), nonCC.map(p => p.key).join(' '));
}
{
  const { eb } = editBufferAfter(s => {
    s.sysex(V.paramChange('C', 0, V.GLOBAL.MIDI_CONTROL_HIGH_PAGE, 0)).render(64);
    s.midi(0xA0, 0x29, 33);
  });
  check('Param change', 'Poly Pressure is ignored while MIDI Control High Page is off', eb.data[128 + 0x29] === V.initPatch()[128 + 0x29]);
}

// ---------------------------------------------------------------- 5. controller dump, global dump
{
  const s = new Script();
  s.sysex(V.singleDump(V.BANK.EDIT, V.SINGLE_PART, rom.singles[200].data)).render(4096);
  s.mark('eb').sysex(V.requestSingle(V.BANK.EDIT, V.SINGLE_PART)).render(64);
  s.mark('cd').sysex(V.requestControllerDump(V.SINGLE_PART)).render(64);
  s.mark('glob').sysex(V.requestGlobal()).render(64);
  const r = s.run();
  const p = V.parseMessage(r.marks.find(m => m.text === 'eb').out[0]).data;   // as the firmware holds it
  const cd = r.marks.find(m => m.text === 'cd').out;
  let okCount = 0, bad = [];
  for (const m of cd) {
    const page = (m[0] & 0xF0) === 0xB0 ? 'A' : (m[0] & 0xF0) === 0xA0 ? 'B' : null;
    const off = page === 'A' ? m[1] : 128 + m[1];
    if (page && p[off] === m[2] && (page === 'A' ? V.CC_PAGE_A.has(m[1]) : V.PP_PAGE_B.has(m[1]))) okCount++; else bad.push(Array.from(m));
  }
  check('Controller dump', `controller dump: ${cd.length} CC/PolyPressure messages match the patch and the editor's controller tables`,
    cd.length === V.CC_PAGE_A.size + V.PP_PAGE_B.size && bad.length === 0, `${okCount} ok` + (bad.length ? ' bad ' + JSON.stringify(bad.slice(0, 3)) : ''));
  const g = r.marks.find(m => m.text === 'glob').out.map(V.parseMessage);
  check('Global', 'global request answers with page C parameter messages', g.length > 0 && g.every(x => x.type === 'param' && x.page === 'C'),
    g.map(x => `C${x.index}=${x.value}`).join(' '));
}

// ---------------------------------------------------------------- 6. files
{
  const entries = rom.singles.slice(0, 128).map((s, i) => ({ bank: V.BANK.A, program: i, data: s.data }));
  const syx = V.exportSyx(entries);
  const back = V.importFile(syx, 'bank.syx');
  check('Files', '.syx export/import round trip of a full bank', syx.length === 128 * V.DUMP_SIZE && back.singles.length === 128 &&
    back.singles.every((s, i) => s.checksumOk && eq(s.data, entries[i].data)), syx.length + ' bytes');
  // a type-0 SMF with one SysEx event per patch, 1 tick apart (how Virus banks are commonly shipped)
  const vlq = n => { const b = [n & 0x7F]; while ((n >>= 7)) b.unshift((n & 0x7F) | 0x80); return b; };
  const trk = [];
  for (const e of entries.slice(0, 32)) { const m = V.singleDump(e.bank, e.program, e.data); trk.push(...vlq(1), 0xF0, ...vlq(m.length - 1), ...m.slice(1)); }
  trk.push(0, 0xFF, 0x2F, 0);
  const smf = Uint8Array.from([0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4D, 0x54, 0x72, 0x6B,
    (trk.length >>> 24) & 255, (trk.length >>> 16) & 255, (trk.length >>> 8) & 255, trk.length & 255, ...trk]);
  const fromSmf = V.importFile(smf, 'bank.mid');
  check('Files', '.mid (SMF) import extracts SysEx dumps', fromSmf.singles.length === 32 && fromSmf.singles.every((s, i) => eq(s.data, entries[i].data)));
  // a file dump sent to the device is accepted
  const s = new Script();
  const target = fromSmf.singles[5];
  s.sysex(V.singleDump(V.BANK.B, 3, target.data)).render(4096).mark('rb').sysex(V.requestSingle(V.BANK.B, 3)).render(64);
  const rb = V.parseMessage(s.run().marks.find(m => m.text === 'rb').out[0]);
  check('Files', 'patch imported from .mid and sent to RAM B #4 reads back identical', rb && eq(rb.data, target.data), rb && rb.name);
  const broken = V.singleDump(1, 0, entries[0].data); broken[100] ^= 1;
  check('Files', 'corrupted dump is flagged by checksum', V.parseMessage(broken).checksumOk === false);
}

// ---------------------------------------------------------------- 6b. starter patches shipped with the editor
{
  const PRE = require('../src/presets.js');
  const bank = PRE.starterBank();
  const quiet = [], changed = [];
  PRE.STARTER.forEach(([name], i) => {
    const s = new Script();
    s.sysex(V.singleDump(V.BANK.EDIT, V.SINGLE_PART, bank[i])).render(2048).mark('eb').sysex(V.requestSingle(0, V.SINGLE_PART)).render(64);
    s.midi(0x90, 48, 100).render(30000, true).midi(0x80, 48, 0).render(2048);
    const r = s.run();
    const got = V.parseMessage(r.marks[0].out[0]).data;
    if (got.some((v, k) => k !== 0 && v !== bank[i][k])) changed.push(name);
    if (rms(r.audio[0]) < 0.003) quiet.push(`${name} (${rms(r.audio[0]).toFixed(4)})`);
  });
  check('Starter bank', `all ${PRE.STARTER.length} starter patches play on the B firmware`, quiet.length === 0, quiet.join(', '));
  check('Starter bank', 'starter patches pass the DSP preset upgrade unchanged (apart from the version byte)', changed.length === 0, changed.join(', '));
}

// ---------------------------------------------------------------- 7. feature probes (B firmware)
const probeRows = [];
if (!process.argv.includes('--no-probes')) {
  const inert = [];
  for (const [key, label, common, a, b] of PROBES) {
    const k = key.replace(/r$/, '');
    const dd = diff(renderPatch({ ...common, [k]: a }), renderPatch({ ...common, [k]: b }));
    probeRows.push({ key: k, label, a, b, diff: dd });
    if (dd === 0) inert.push(k);
  }
  // parameters that only act with audio input / outputs 3+ / pitch bend: not probed
  const untestable = new Set(['B58']);
  const derived = inert.filter(k => !untestable.has(k));
  const declaredProbed = [...V.NOT_ON_B].filter(k => PROBES.some(p => p[0] === k));
  check('B features', 'every parameter the editor marks "not on B" is inert in the probes', declaredProbed.every(k => derived.includes(k)),
    'inert: ' + derived.join(' '));
  check('B features', 'every probed parameter that is inert is marked "not on B"', derived.every(k => V.NOT_ON_B.has(k)),
    derived.filter(k => !V.NOT_ON_B.has(k)).join(' '));
  for (const [key, label, common, n] of ENUMS) {
    const renders = [];
    for (let v = 0; v < n; v++) renders.push(renderPatch({ ...common, [key]: v }));
    let distinct = 0;
    for (let v = 0; v < n; v++) if (!renders.slice(0, v).some(r => diff(r, renders[v]) < 1e-9)) distinct = v;
    const p = V.PARAM_BY_KEY[key];
    // highest value with a sound of its own
    const declared = V.maxOnB(p);
    if (key === 'A49') check('B features', `${label}: all ${n} values exist on B`, declared === p.max);
    else check('B features', `${label}: values above ${declared} sound like lower ones (B max = ${declared})`, distinct === declared,
      `last distinct value ${distinct}`);
  }
}

// ---------------------------------------------------------------- report
const md = [];
md.push('# Validation against gearmulator + Virus B firmware', '');
md.push(`Generated by \`test/validate.mjs\` on ${new Date().toISOString().slice(0, 10)}. ROM: Virus B OS "${rom.os || 'VB_490T'}" ` +
  `(am29f040b_4v9, 512 KiB). Emulator: gearmulator (dsp56300 DSP emulation running the original DSP firmware; ` +
  'its virusLib microcontroller layer answers SysEx).', '');
md.push(`**${results.length - failures} / ${results.length} checks passed.**`, '');
md.push('| | Group | Check | Detail |', '|---|---|---|---|');
for (const r of results) md.push(`| ${r.ok ? '✅' : '❌'} | ${r.group} | ${r.name} | ${String(r.detail).replace(/\|/g, '/').slice(0, 400)} |`);
if (probeRows.length) {
  md.push('', '## Feature probes', '', 'One note (C3, velocity 100) rendered with the parameter at value A and at value B; ' +
    '`diff` is the RMS of the difference relative to the signal (0 = bit-identical output).', '',
    '| Param | Probe | A | B | diff | Verdict |', '|---|---|---|---|---|---|');
  for (const r of probeRows) md.push(`| ${r.key} | ${r.label} | ${r.a} | ${r.b} | ${r.diff.toFixed(4)} | ${r.diff === 0 ? (V.NOT_ON_B.has(r.key) ? 'not on B' : 'not measurable here') : 'active on B'} |`);
}
fs.writeFileSync(new URL('../docs/VALIDATION.md', import.meta.url), md.join('\n') + '\n');
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
