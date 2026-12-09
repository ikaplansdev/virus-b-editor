// Feature probes: which parameters does the Virus B firmware act on?
// Each probe renders one note twice (value A vs value B) in gearmulator and compares the audio.
import { createRequire } from 'node:module';
import { Script } from './emu.mjs';
const require = createRequire(import.meta.url);
const V = require('../src/virus.js');

const BASE = { A40: 100 };

export function renderPatch(values, { note = 60, vel = 100, hold = 28000, tail = 12000, pre = [] } = {}) {
  const d = V.initPatch('Probe');
  for (const [k, v] of Object.entries({ ...BASE, ...values })) d[V.PARAM_BY_KEY[k].offset] = v;
  const s = new Script();
  for (const m of pre) s.sysex(m);
  s.sysex(V.singleDump(V.BANK.EDIT, V.SINGLE_PART, d)).render(2048);
  s.midi(0x90, note, vel).render(hold, true).midi(0x80, note, 0).render(tail, true);
  const r = s.run();
  const a = new Float32Array(r.audio[0].length + r.audio[1].length);
  a.set(r.audio[0]); a.set(r.audio[1], r.audio[0].length);
  return a;
}
export function diff(a, b) {
  let e = 0, n = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; e += d * d; n += a[i] * a[i] + b[i] * b[i]; }
  return n === 0 ? 0 : Math.sqrt(e / (n / 2));
}
export const rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);

// [key under test, label, common settings, value A, value B]
export const PROBES = [
  ['A97', 'Unison (sanity)', {}, 0, 3],
  ['B1', 'Arpeggiator (sanity)', {}, 0, 1],
  ['B66', 'Assign 1 amount (sanity)', { B64: 24, B65: 24 }, 64, 127],
  ['B41', 'Osc3 mode', { B42: 127 }, 0, 2],
  ['B42', 'Osc3 volume', { B41: 2 }, 0, 127],
  ['B35', 'Osc init phase', {}, 0, 64],
  ['B36', 'Punch intensity', { A59: 0 }, 0, 127],
  ['B33', 'Filter keytrack base', { A46: 127, A40: 60 }, 0, 127],
  ['B30', 'Filter1 env polarity', { A44: 127, A40: 50, A56: 0, A55: 60 }, 0, 1],
  ['B32', 'Filter2 cutoff link', { A53: 2, A48: 64, A41: 20, A40: 110 }, 0, 1],
  ['B34', 'Osc FM mode', { A27: 100, A33: 127 }, 0, 2],
  ['B47', 'Osc1 shape velocity', { A17: 0 }, 64, 127],
  ['B60', 'Amp velocity', {}, 0, 127],
  ['B84', 'Phaser stages', { B85: 127, B87: 127 }, 0, 3],
  ['B85', 'Phaser mix', { B84: 3, B87: 127 }, 0, 127],
  ['A112', 'Reverb mode vs off', { A113: 127 }, 0, 2],
  ['A112r', 'Reverb mode vs delay', { A113: 127 }, 1, 2],
  ['B101', 'Distortion intensity', { B100: 4 }, 0, 127],
  ['B100', 'Distortion curve', { B101: 127 }, 0, 4],
  ['B45', 'Low EQ frequency', { B95: 127 }, 0, 127],
  ['B94', 'Mid EQ Q', { B92: 127 }, 0, 127],
  ['B95', 'Low EQ gain', { B45: 40 }, 64, 127],
  ['B96', 'High EQ gain', { B46: 80 }, 64, 127],
  ['B92', 'Mid EQ gain', { B93: 64, B94: 64 }, 64, 127],
  ['B97', 'Analog boost intensity', { B98: 32 }, 0, 127],
  ['B105', 'Assign 4 amount', { B103: 24, B104: 24, A40: 40 }, 64, 127],
  ['B108', 'Assign 5 amount', { B106: 24, B107: 24, A40: 40 }, 64, 127],
  ['B111', 'Assign 6 amount', { B109: 24, B110: 24, A40: 40 }, 64, 127],
  ['B80', 'LFO1 assign amount', { B79: 24, A67: 100, A40: 60 }, 64, 127],
  ['B39', 'Vocoder mode', {}, 0, 1],
  ['B38', 'Input follower', {}, 0, 1],
  ['A101', 'Input mode (dynamic)', {}, 0, 1],
  ['B18', 'LFO1 clock sync', { A74: 100, A67: 64 }, 0, 5],
  ['B20', 'Delay clock sync', { A112: 1, A113: 127, A114: 20 }, 0, 6],
  ['A68', 'LFO1 wave shape', { A74: 127, A67: 90 }, 0, 6],
  ['A19', 'Osc1 wave select', { A17: 0 }, 2, 63],
  ['B5', 'Arp note length', { B1: 1 }, 64, 10],
  ['B6', 'Arp swing', { B1: 1, B17: 4 }, 0, 127],
  ['A100', 'Unison LFO phase', { A97: 3, A74: 127, A67: 20 }, 64, 127],
  ['B13', 'LFO3 fade in', { B12: 127, B7: 100 }, 0, 127],
  ['B58', 'Second output balance', {}, 0, 127],
];

// enumerations whose upper values may be newer than the B: render each value, group identical outputs
export const ENUMS = [
  ['A51', 'Filter1 mode', { A42: 60, A40: 64 }, 8],
  ['A49', 'Saturation curve', { A42: 60, A40: 64, A53: 0, A43: 0 }, 15],
  ['A112', 'Delay/Reverb mode', { A113: 127, A115: 60 }, 27],
];
