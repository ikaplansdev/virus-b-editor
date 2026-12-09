// Access Virus A/B/C (focus: Virus B, OS 4.x) MIDI implementation core.
// No DOM access: shared by the browser editor and the Node validation suite (test/validate.mjs).
(function (root) {
'use strict';

const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.VirusData;

// ---------------------------------------------------------------- constants
const MANUFACTURER = [0x00, 0x20, 0x33];   // Access Music
const PRODUCT = 0x01;                      // Virus A/B/C/KB/Rack/Classic/Indigo
const OMNI = 0x10;                         // device id that every Virus listens to
const PATCH_SIZE = 256;
const DUMP_SIZE = 9 + PATCH_SIZE + 2;      // header(9) + data + checksum + F7 = 267

const CMD = {
  DUMP_SINGLE: 0x10, DUMP_MULTI: 0x11,
  REQ_SINGLE: 0x30, REQ_MULTI: 0x31, REQ_SINGLE_BANK: 0x32, REQ_MULTI_BANK: 0x33,
  REQ_ARRANGEMENT: 0x34, REQ_GLOBAL: 0x35, REQ_TOTAL: 0x36, REQ_CONTROLLER_DUMP: 0x37,
  PAGE_A: 0x70, PAGE_B: 0x71, PAGE_C: 0x72,
};
const PAGE_CMD = { A: 0x70, B: 0x71, C: 0x72 };
const PAGE_OFFSET = { A: 0, B: 128 };

// Bank byte of dumps / requests. 0 = edit buffer, 1-2 = RAM A/B, 3-8 = ROM banks (Virus B: C-H)
const BANK = { EDIT: 0, A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8 };
const BANK_NAMES = ['Edit', 'RAM A', 'RAM B', 'ROM C', 'ROM D', 'ROM E', 'ROM F', 'ROM G', 'ROM H'];
const SINGLE_PART = 0x40;                 // program/part number of the single-mode edit buffer

// Preset version byte (offset 0). Virus B (OS4) writes 6, C (OS6) 7, older A presets 0-5
const VERSION = { A: 0x00, B: 0x06, C: 0x07 };

// Controllers the Virus answers with a page A parameter (CC number == parameter index),
// and page B parameters it accepts as Poly Pressure (key == parameter index) when
// Global > MIDI Control High Page = PolyPressure. Mirrors the hardware's controller dump.
const CC_PAGE_A = new Set([0x05, 0x0A, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x1B, 0x1C, 0x1D,
  0x1E, 0x1F, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2A, 0x2B, 0x2C, 0x2D, 0x2E, 0x2F, 0x30, 0x31,
  0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x3B, 0x3C, 0x3D, 0x3E, 0x3F, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
  0x49, 0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F, 0x50, 0x51, 0x52, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A, 0x5B,
  0x5D, 0x5E, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x69, 0x6A, 0x6B, 0x6C, 0x6D, 0x6E, 0x7B]);
const PP_PAGE_B = new Set([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x11, 0x12,
  0x13, 0x15, 0x19, 0x1A, 0x1B, 0x1C, 0x1E, 0x1F, 0x20, 0x21, 0x22, 0x23, 0x24, 0x26, 0x27, 0x29, 0x2A, 0x2B, 0x2C,
  0x2D, 0x2E, 0x2F, 0x30, 0x31, 0x32, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x3C, 0x3D, 0x3E, 0x3F, 0x40, 0x41, 0x42, 0x43,
  0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F, 0x50, 0x51, 0x52, 0x54, 0x55, 0x56, 0x57,
  0x58, 0x59, 0x5A, 0x5B, 0x5C, 0x5D, 0x5E, 0x5F, 0x60, 0x61, 0x62, 0x63, 0x64, 0x65, 0x67, 0x68, 0x69, 0x6A, 0x6B,
  0x6C, 0x6D, 0x6E, 0x6F, 0x7B, 0x7C]);

// Page C (multi/global) indices used by the editor
const GLOBAL = { DEVICE_ID: 93, MIDI_CONTROL_LOW_PAGE: 94, MIDI_CONTROL_HIGH_PAGE: 95, PLAY_MODE: 122,
  PART_NUMBER: 123, GLOBAL_CHANNEL: 124, MASTER_VOLUME: 127 };

// Multi dump layout (256 bytes). Per-part arrays hold 16 entries starting at the offset
const MULTI = { NAME: 4, NAME_LEN: 10, TEMPO: 15, DELAY_MODE: 16, DELAY_TIME: 17, DELAY_FEEDBACK: 18, DELAY_RATE: 19,
  DELAY_DEPTH: 20, DELAY_SHAPE: 21, DELAY_OUTPUT: 22, DELAY_CLOCK: 23, DELAY_COLOR: 24,
  PART_BANK: 32, PART_PROGRAM: 48, PART_CHANNEL: 64, PART_LOW_KEY: 80, PART_HIGH_KEY: 96, PART_TRANSPOSE: 112,
  PART_DETUNE: 128, PART_VOLUME: 144, PART_MIDI_VOLUME_INIT: 160, PART_OUTPUT: 176, PART_EFFECT_SEND: 192,
  PART_STATE: 240 };
const PART_STATE_BITS = { enable: 0, midiVolume: 1, holdPedal: 2, keybToMidi: 3, noteStealHigh: 5, progChange: 6 };

const NAME_OFFSET = 240, NAME_LEN = 10;      // single name: page B 112..121
const CATEGORY_OFFSETS = [251, 252];         // page B 123/124

// ---------------------------------------------------------------- parameters
const PARAMS = D.PARAMS.map(p => Object.assign({}, p, {
  offset: PAGE_OFFSET[p.page] + p.idx,
  cc: p.page === 'A' && CC_PAGE_A.has(p.idx) ? p.idx : null,
  pp: p.page === 'B' && PP_PAGE_B.has(p.idx) ? p.idx : null,
  def: p.def !== undefined ? p.def : (p.bip ? 64 : p.min),
  key: p.page + p.idx,
}));
const PARAM_BY_KEY = Object.fromEntries(PARAMS.map(p => [p.key, p]));
const PARAM_BY_ID = Object.fromEntries(PARAMS.map(p => [p.id, p]));

// Parameters the Virus B (OS 4.9) firmware does not act on: Virus C / OS 6 additions.
// Determined by rendering audio in gearmulator with the B ROM (test/validate.mjs, "feature probes").
// The values are still stored in the patch, so they survive a round trip.
//   EQ (B45 B46 B92-B96)        - no change in output at any gain/frequency/Q
//   Mod slots 4-6 (B103-B111)   - no change, while slot 1 with the same routing modulates
//   Arp Swing (B6)              - no change at 1/16 with the firmware arpeggiator running
const NOT_ON_B = new Set(['B6', 'B45', 'B46', 'B92', 'B93', 'B94', 'B95', 'B96',
  'B103', 'B104', 'B105', 'B106', 'B107', 'B108', 'B109', 'B110', 'B111']);
// Enumerations whose upper values the B does not know (output identical to a lower value):
//   Filter 1 Mode 4-7 (Analog 1-4 pole) sound like 0-3, Delay/Reverb Mode 26 sounds like 1 (Delay)
const B_MAX = { A51: 3, A112: 25 };
// Mod matrix destinations that only address C parameters
const C_ONLY_DESTINATIONS = new Set(['ArpSwing', 'EqMidGain', 'EqMidFreq', 'EqMidQFactor', 'Assign4Amt', 'Assign5Amt', 'Assign6Amt']);
function supportedOnB(p) { return !NOT_ON_B.has(typeof p === 'string' ? p : p.key); }
function maxOnB(p) { return B_MAX[p.key] !== undefined ? B_MAX[p.key] : p.max; }

// ---------------------------------------------------------------- value formatting
const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function signed(v) { const s = v - 64; return s > 0 ? '+' + s : String(s); }
function centre(v, lo, mid, hi) { return v === 0 ? lo : v === 64 ? mid : v === 127 ? hi : signed(v); }
const FORMAT = {
  unsignedZero: v => String(v),
  unsignedOne: v => String(v + 1),
  signed,
  pan: v => centre(v, 'Left', 'Center', 'Right'),
  oscShape: v => centre(v, 'Wave', 'Saw', 'Pulse'),
  envSustainTime: v => centre(v, 'Infinite', 'Fall', 'Rise'),
  bpm: v => (v + 63) + ' BPM',
  arpSwing: v => (50 + Math.floor(v * 25 / 128)) + '%',
  filterKeytrackBase: v => NOTE[v % 12] + (Math.floor(v / 12) - 2),
  ascii: v => (v >= 32 && v < 127) ? String.fromCharCode(v) : '·',
  oscWave: v => v === 0 ? 'Sine' : v === 1 ? 'Triangle' : 'Wave ' + (v + 1),
  lfoShape: v => ['Sine', 'Triangle', 'Saw', 'Square', 'S&H', 'S&G'][v] || ('Wave ' + (v - 3)),
  osc3Mode: v => ['Off', 'Slave', 'Saw', 'Pulse', 'Sine', 'Triangle'][v] || ('Wave ' + (v - 3)),
  version: v => v <= 5 ? 'A' : v === 6 ? 'B' : v === 7 ? 'C' : 'TI',
  bank: v => BANK_NAMES[v] || String(v),
};
function formatValue(p, v) {
  if (FORMAT[p.fmt]) return FORMAT[p.fmt](v);
  const l = D.LISTS[p.fmt];
  if (l && l[v] !== undefined) return l[v] !== '' ? l[v] : v === 0 ? 'Off' : String(v);
  return String(v);
}
function optionsFor(p) {
  const out = [];
  for (let v = p.min; v <= p.max; v++) out.push({ value: v, label: formatValue(p, v) });
  return out;
}

// ---------------------------------------------------------------- patches
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v | 0)); }

function getName(data, offset = NAME_OFFSET, len = NAME_LEN) {
  let s = '';
  for (let i = 0; i < len; i++) {
    const c = data[offset + i];
    s += (c >= 32 && c < 127) ? String.fromCharCode(c) : ' ';
  }
  return s;
}
function setName(data, name, offset = NAME_OFFSET, len = NAME_LEN) {
  const s = String(name).replace(/[^\x20-\x7e]/g, '?').padEnd(len, ' ').slice(0, len);
  for (let i = 0; i < len; i++) data[offset + i] = s.charCodeAt(i);
  return data;
}
function getMultiName(data) { return getName(data, MULTI.NAME, MULTI.NAME_LEN); }
function setMultiName(data, name) { return setName(data, name, MULTI.NAME, MULTI.NAME_LEN); }

function getParam(data, p) { p = typeof p === 'string' ? (PARAM_BY_KEY[p] || PARAM_BY_ID[p]) : p; return data[p.offset]; }
function setParam(data, p, v) {
  p = typeof p === 'string' ? (PARAM_BY_KEY[p] || PARAM_BY_ID[p]) : p;
  data[p.offset] = clamp(v, 0, 127);
  return data;
}

// A neutral starting patch: Osc1 saw, open low pass, organ envelope, no modulation, effects off.
// The C-only fields (EQ, mod slots 4-6) hold the defaults the B firmware itself writes into them.
const INIT_VALUES = {
  A5: 0, A10: 64, A17: 64, A18: 0, A19: 0, A20: 64, A21: 96, A22: 64, A23: 0, A24: 0, A25: 64, A26: 0, A27: 0,
  A28: 0, A29: 64, A30: 64, A31: 96, A33: 0, A34: 0, A35: 0, A36: 64, A37: 0, A38: 0, A39: 64, A40: 127, A41: 64,
  A42: 0, A43: 0, A44: 0, A45: 0, A46: 64, A47: 64, A48: 0, A49: 0, A51: 0, A52: 0, A53: 0,
  A54: 0, A55: 64, A56: 127, A57: 64, A58: 0, A59: 0, A60: 64, A61: 127, A62: 64, A63: 0,
  A67: 64, A68: 0, A69: 0, A70: 0, A71: 64, A72: 0, A73: 0, A74: 64, A75: 64, A76: 64, A77: 64, A78: 64,
  A79: 64, A80: 0, A81: 0, A82: 0, A83: 64, A84: 0, A85: 0, A86: 64, A87: 64, A88: 64, A89: 64, A90: 64,
  A91: 100, A93: 64, A94: 0, A97: 0, A98: 48, A99: 127, A100: 64, A101: 0, A102: 0,
  A105: 0, A106: 64, A107: 64, A108: 64, A109: 64, A110: 0,
  A112: 0, A113: 0, A114: 64, A115: 64, A116: 64, A117: 64, A118: 0, A119: 64,
  B1: 0, B2: 0, B3: 0, B4: 0, B5: 64, B6: 0, B7: 64, B8: 0, B9: 0, B10: 0, B11: 0, B12: 0, B13: 0,
  B16: 57, B17: 4, B18: 0, B19: 0, B20: 0, B21: 0, B25: 1, B26: 66, B27: 62, B28: 0,
  B30: 1, B31: 1, B32: 1, B33: 36, B34: 0, B35: 0, B36: 0, B38: 0, B39: 0,
  B41: 0, B42: 0, B43: 64, B44: 0, B45: 43, B46: 85,
  B47: 64, B48: 64, B49: 64, B50: 64, B51: 0, B52: 0, B54: 64, B55: 64, B56: 64, B57: 64, B58: 0, B60: 64, B61: 64,
  B62: 0, B63: 0,
  B64: 0, B65: 0, B66: 64, B67: 0, B68: 0, B69: 64, B70: 0, B71: 64, B72: 0, B73: 0, B74: 64, B75: 0, B76: 64,
  B77: 0, B78: 64, B79: 0, B80: 64, B81: 0, B82: 64,
  B84: 0, B85: 0, B86: 64, B87: 64, B88: 64, B89: 64, B90: 64,
  B92: 64, B93: 71, B94: 51, B95: 64, B96: 64, B97: 0, B98: 64, B99: 0, B100: 0, B101: 0,
  B103: 3, B104: 0, B105: 64, B106: 3, B107: 0, B108: 64, B109: 3, B110: 0, B111: 64,
  B122: 0, B123: 0, B124: 0,
};
function initPatch(name = 'Init') {
  const d = new Uint8Array(PATCH_SIZE);
  d[0] = VERSION.B;
  for (const [k, v] of Object.entries(INIT_VALUES)) d[PAGE_OFFSET[k[0]] + Number(k.slice(1))] = v;
  setName(d, name);
  return d;
}
function initMulti(name = 'Init Multi') {
  const d = new Uint8Array(PATCH_SIZE);
  setMultiName(d, name);
  d[MULTI.TEMPO] = 57;
  for (let p = 0; p < 16; p++) {
    d[MULTI.PART_BANK + p] = 0; d[MULTI.PART_PROGRAM + p] = p; d[MULTI.PART_CHANNEL + p] = p;
    d[MULTI.PART_LOW_KEY + p] = 0; d[MULTI.PART_HIGH_KEY + p] = 127; d[MULTI.PART_TRANSPOSE + p] = 64;
    d[MULTI.PART_DETUNE + p] = 64; d[MULTI.PART_VOLUME + p] = 64; d[MULTI.PART_MIDI_VOLUME_INIT + p] = 127;
    d[MULTI.PART_OUTPUT + p] = 1; d[MULTI.PART_EFFECT_SEND + p] = 0;
    d[MULTI.PART_STATE + p] = (1 << PART_STATE_BITS.enable) | (1 << PART_STATE_BITS.midiVolume) |
      (1 << PART_STATE_BITS.holdPedal) | (1 << PART_STATE_BITS.progChange);
  }
  return d;
}

// Random patch within each parameter's range (names/categories untouched). amount 0..1 blends with `base`
function randomize(base, amount = 1, rnd = Math.random, filter = () => true) {
  const d = Uint8Array.from(base);
  for (const p of PARAMS) {
    if (p.sec === 'patch' || p.sec === 'softknob' || !filter(p)) continue;
    const r = p.min + Math.floor(rnd() * (p.max - p.min + 1));
    d[p.offset] = p.disc ? (rnd() < amount ? r : d[p.offset]) : clamp(Math.round(d[p.offset] + (r - d[p.offset]) * amount), p.min, p.max);
  }
  return d;
}

// ---------------------------------------------------------------- SysEx encoding
function header(dev, cmd) { return [0xF0, ...MANUFACTURER, PRODUCT, dev & 0x7F, cmd]; }
// Sum of everything from the device id to the last data byte, masked to 7 bits
function checksum(bytes, from = 5, to = bytes.length) {
  let s = 0;
  for (let i = from; i < to; i++) s += bytes[i];
  return s & 0x7F;
}
function dump(cmd, bank, program, data, dev = OMNI) {
  const m = header(dev, cmd);
  m.push(bank & 0x7F, program & 0x7F);
  for (let i = 0; i < PATCH_SIZE; i++) m.push((data[i] || 0) & 0x7F);
  m.push(checksum(m));
  m.push(0xF7);
  return Uint8Array.from(m);
}
const singleDump = (bank, program, data, dev) => dump(CMD.DUMP_SINGLE, bank, program, data, dev);
const multiDump = (bank, program, data, dev) => dump(CMD.DUMP_MULTI, bank, program, data, dev);

function paramChange(page, part, index, value, dev = OMNI) {
  return Uint8Array.from([...header(dev, PAGE_CMD[page] || page), part & 0x7F, index & 0x7F, value & 0x7F, 0xF7]);
}
function request(cmd, args = [], dev = OMNI) { return Uint8Array.from([...header(dev, cmd), ...args, 0xF7]); }
const requestSingle = (bank, program, dev) => request(CMD.REQ_SINGLE, [bank, program], dev);
const requestMulti = (bank, program, dev) => request(CMD.REQ_MULTI, [bank, program], dev);
const requestSingleBank = (bank, dev) => request(CMD.REQ_SINGLE_BANK, [bank], dev);
const requestMultiBank = (bank, dev) => request(CMD.REQ_MULTI_BANK, [bank], dev);
const requestGlobal = dev => request(CMD.REQ_GLOBAL, [], dev);
const requestTotal = dev => request(CMD.REQ_TOTAL, [], dev);
const requestArrangement = dev => request(CMD.REQ_ARRANGEMENT, [], dev);
// part: 0-15 or SINGLE_PART. The Virus answers with Control Change (page A) and Poly Pressure (page B) messages
const requestControllerDump = (part = SINGLE_PART, dev) => request(CMD.REQ_CONTROLLER_DUMP, [0, part], dev);

// Real-time messages for one parameter: CC (page A) / Poly Pressure (page B) when possible, otherwise SysEx.
// mode: 'sysex' | 'cc'. channel 0-15, part: SINGLE_PART or 0-15
function paramMessages(p, value, { mode = 'sysex', channel = 0, part = SINGLE_PART, dev = OMNI } = {}) {
  if (mode === 'cc') {
    if (p.cc !== null) return [Uint8Array.from([0xB0 | channel, p.cc, value & 0x7F])];
    if (p.pp !== null) return [Uint8Array.from([0xA0 | channel, p.pp, value & 0x7F])];
  }
  return [paramChange(p.page, part, p.idx, value, dev)];
}

// ---------------------------------------------------------------- SysEx decoding
function splitSysex(bytes) {
  const out = [];
  let start = -1;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0xF0) start = i;
    else if (b === 0xF7 && start >= 0) { out.push(bytes.slice(start, i + 1)); start = -1; }
    else if (b > 0xF7 && start >= 0) continue;          // real-time bytes may interleave
  }
  return out;
}
function isVirus(m) {
  return m.length >= 8 && m[0] === 0xF0 && m[1] === MANUFACTURER[0] && m[2] === MANUFACTURER[1] &&
    m[3] === MANUFACTURER[2] && m[4] === PRODUCT;
}
// Returns {type, dev, ...} or null for foreign messages
function parseMessage(m) {
  if (!isVirus(m)) return null;
  const dev = m[5], cmd = m[6];
  switch (cmd) {
    case CMD.DUMP_SINGLE:
    case CMD.DUMP_MULTI: {
      if (m.length < DUMP_SIZE) return { type: 'invalid', dev, cmd, reason: 'short dump (' + m.length + ' bytes)' };
      const data = Uint8Array.from(m.slice(9, 9 + PATCH_SIZE));
      const cs = m[9 + PATCH_SIZE];
      const ok = checksum(m, 5, 9 + PATCH_SIZE) === cs;
      const type = cmd === CMD.DUMP_SINGLE ? 'single' : 'multi';
      return { type, dev, bank: m[7], program: m[8], data, checksumOk: ok,
        name: type === 'single' ? getName(data) : getMultiName(data) };
    }
    case CMD.PAGE_A: case CMD.PAGE_B: case CMD.PAGE_C:
      return { type: 'param', dev, page: 'ABC'[cmd - 0x70], part: m[7], index: m[8], value: m[9] };
    default:
      if (cmd >= 0x30 && cmd <= 0x37) return { type: 'request', dev, cmd, args: Array.from(m.slice(7, m.length - 1)) };
      return { type: 'other', dev, cmd };
  }
}

// ---------------------------------------------------------------- files
function readVLQ(b, pos) {
  let v = 0, c;
  do { c = b[pos++]; v = (v << 7) | (c & 0x7F); } while (c & 0x80 && pos < b.length);
  return [v, pos];
}
// Extract SysEx from a Standard MIDI File (Virus banks are often shipped as .mid)
function sysexFromSMF(b) {
  const msgs = [];
  if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'MThd') return msgs;
  let pos = 8 + ((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]);
  while (pos + 8 <= b.length) {
    const id = String.fromCharCode(b[pos], b[pos + 1], b[pos + 2], b[pos + 3]);
    const len = (b[pos + 4] << 24) | (b[pos + 5] << 16) | (b[pos + 6] << 8) | b[pos + 7];
    pos += 8;
    const end = Math.min(b.length, pos + len);
    if (id === 'MTrk') {
      let p = pos, running = 0, pending = null;
      while (p < end) {
        [, p] = readVLQ(b, p);
        let st = b[p];
        if (st === 0xF0 || st === 0xF7) {
          let l; [l, p] = readVLQ(b, p + 1);
          const chunk = Array.from(b.slice(p, p + l));
          p += l;
          if (st === 0xF0) pending = [0xF0, ...chunk];
          else if (pending) pending.push(...chunk);
          else if (chunk[0] === 0xF0) pending = chunk;  // escaped complete message
          if (pending && pending[pending.length - 1] === 0xF7) { msgs.push(Uint8Array.from(pending)); pending = null; }
        } else if (st === 0xFF) {
          let l; [l, p] = readVLQ(b, p + 2); p += l;
        } else {
          if (st & 0x80) { running = st; p++; } else st = running;
          const hi = st & 0xF0;
          p += (hi === 0xC0 || hi === 0xD0) ? 1 : 2;
        }
      }
    }
    pos = end;
  }
  return msgs;
}

// Presets stored in a Virus A/B/C firmware image (512 KiB flash dump)
function presetsFromROM(b) {
  if (b.length !== 512 * 1024) return null;
  const valid = d => { for (let i = 0; i < NAME_LEN; i++) { const c = d[NAME_OFFSET + i]; if (c < 32 || c > 127) return false; } return true; };
  const banks = [];
  for (let bank = 0; 0x50000 + (bank + 1) * 0x8000 <= b.length; bank++) {
    const patches = [];
    for (let p = 0; p < 128; p++) {
      const o = 0x50000 + bank * 0x8000 + p * PATCH_SIZE;
      const d = Uint8Array.from(b.slice(o, o + PATCH_SIZE));
      if (!valid(d)) break;
      patches.push(d);
    }
    if (patches.length !== 128) break;
    banks.push(patches);
  }
  const multis = [];
  for (let p = 0; p < 128; p++) multis.push(Uint8Array.from(b.slice(0x48000 + p * PATCH_SIZE, 0x48000 + (p + 1) * PATCH_SIZE)));
  let text = '';
  for (let i = 0; i < 0x48000; i += 0x8000) text += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  const m = /\(C\)ACCESS \[[^\]]*\]\[([^\]]*)\]/.exec(text);
  return { banks, multis, os: m ? m[1] : null };
}

// Import any supported file. Returns {singles:[{bank,program,data,name,checksumOk}], multis:[...], kind, os}
function importFile(bytes, filename = '') {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const lower = filename.toLowerCase();
  if (bytes.length === 512 * 1024 && !lower.endsWith('.syx') && !lower.endsWith('.mid')) {
    const rom = presetsFromROM(bytes);
    if (rom && rom.banks.length) {
      const singles = [];
      rom.banks.forEach((bank, bi) => bank.forEach((data, p) => singles.push({ bank: BANK.C + bi, program: p, data, name: getName(data), checksumOk: true })));
      const multis = rom.multis.map((data, p) => ({ bank: BANK.A, program: p, data, name: getMultiName(data), checksumOk: true }));
      return { kind: 'rom', os: rom.os, singles, multis };
    }
  }
  const msgs = (bytes[0] === 0x4D && bytes[1] === 0x54) ? sysexFromSMF(bytes) : splitSysex(bytes);
  const singles = [], multis = [], other = [];
  for (const m of msgs) {
    const r = parseMessage(m);
    if (!r) continue;
    if (r.type === 'single') singles.push(r);
    else if (r.type === 'multi') multis.push(r);
    else other.push(r);
  }
  return { kind: bytes[0] === 0x4D ? 'smf' : 'syx', singles, multis, other };
}

// Serialize patches as consecutive dumps. Each entry: {bank, program, data}
function exportSyx(entries, type = 'single', dev = OMNI) {
  const parts = entries.map(e => (type === 'single' ? singleDump : multiDump)(e.bank, e.program, e.data, dev));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Encode/decode for storage
function toBase64(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64');
  let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s);
}
function fromBase64(s) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
  const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u;
}
const hex = u8 => Array.from(u8, b => b.toString(16).padStart(2, '0')).join(' ');

const API = {
  MANUFACTURER, PRODUCT, OMNI, PATCH_SIZE, DUMP_SIZE, CMD, BANK, BANK_NAMES, SINGLE_PART, VERSION, GLOBAL, MULTI,
  PART_STATE_BITS, NAME_OFFSET, NAME_LEN, CATEGORY_OFFSETS, CC_PAGE_A, PP_PAGE_B,
  SECTIONS: D.SECTIONS, PARAMS, PARAM_BY_KEY, PARAM_BY_ID, PAGE_C: D.PAGE_C, LISTS: D.LISTS,
  NOT_ON_B, B_MAX, C_ONLY_DESTINATIONS, supportedOnB, maxOnB, formatValue, optionsFor,
  getName, setName, getMultiName, setMultiName, getParam, setParam, initPatch, initMulti, randomize, INIT_VALUES,
  checksum, singleDump, multiDump, paramChange, paramMessages, requestSingle, requestMulti, requestSingleBank,
  requestMultiBank, requestGlobal, requestTotal, requestArrangement, requestControllerDump,
  splitSysex, parseMessage, sysexFromSMF, presetsFromROM, importFile, exportSyx, toBase64, fromBase64, hex,
};
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.VirusB = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
