// Starter patches written for this editor (not Access factory sounds). Each entry is INIT + changes.
// Keys are page+index (see src/data.js). test/validate.mjs checks that every one plays on the B firmware.
(function (root) {
'use strict';
const V = (typeof module !== 'undefined' && module.exports) ? require('./virus.js') : root.VirusB;

const CAT = { lead: 1, bass: 2, pad: 3, decay: 4, pluck: 5, acid: 6, classic: 7, arp: 8, fx: 9 };
const STARTER = [
  ['Saw Lead', CAT.lead, { A5: 12, A22: 64, A26: 22, A33: 64, A40: 82, A42: 28, A44: 58, A55: 52, A56: 44, A58: 30,
    A63: 22, A94: 1, A105: 38, A112: 1, A113: 34, A114: 62, A115: 44 }],
  ['Sub Bass', CAT.bass, { A20: 52, A34: 110, A35: 1, A40: 46, A42: 18, A44: 72, A55: 40, A56: 0, A60: 70, A61: 96,
    A63: 6, A94: 1 }],
  ['Warm Pad', CAT.pad, { A22: 64, A26: 40, A33: 64, A40: 66, A42: 12, A54: 64, A55: 80, A56: 90, A59: 72, A63: 82,
    A79: 26, A88: 76, A97: 3, A105: 62, A112: 2, A113: 52, A116: 90, A117: 3 }],
  ['Pluck', CAT.pluck, { A40: 38, A42: 34, A44: 104, A55: 36, A56: 0, A58: 36, A60: 46, A61: 0, A63: 42,
    A112: 1, A113: 46, A114: 54, A115: 52 }],
  ['Acid Bass', CAT.acid, { A5: 22, A40: 30, A42: 104, A44: 112, A49: 3, A55: 30, A56: 0, A58: 20, A94: 2 }],
  ['Sync Lead', CAT.lead, { A25: 88, A28: 1, A29: 92, A33: 127, A40: 96, A55: 58, A56: 20, A58: 40, A94: 1,
    A112: 1, A113: 30 }],
  ['FM Bell', CAT.decay, { A17: 0, A19: 0, A22: 0, A24: 0, A25: 83, A27: 74, A33: 0, A40: 110, A60: 92, A61: 0,
    A63: 74, A112: 2, A113: 60, A116: 80 }],
  ['Brass Stab', CAT.classic, { A22: 64, A26: 30, A33: 64, A40: 48, A44: 74, A54: 14, A55: 62, A56: 58, A59: 10,
    A61: 110, A63: 26, A105: 30 }],
  ['Arp Pulse', CAT.arp, { A17: 127, A18: 40, A40: 58, A44: 84, A55: 30, A56: 0, A60: 42, A61: 0, A63: 30,
    B1: 1, B3: 1, B17: 4, A112: 1, A113: 40 }],
  ['Noise Wind', CAT.fx, { A36: 0, A37: 127, A51: 2, A42: 92, A40: 70, A79: 18, A88: 100, A59: 84, A63: 100,
    A112: 2, A113: 80, A116: 110, A117: 3 }],
  ['Drawbars', CAT.classic, { A17: 0, A19: 0, A22: 0, A24: 0, A25: 76, A33: 48, A34: 64, A35: 1, A60: 127,
    A63: 6, A105: 70, A106: 90, A107: 30 }],
  ['Hoover', CAT.lead, { A5: 48, A22: 64, A26: 54, A33: 64, A40: 100, A94: 1, A97: 7, A98: 92, A74: 70, A67: 70,
    A105: 50 }],
  ['Phase Pad', CAT.pad, { A22: 64, A26: 30, A33: 64, A40: 72, A54: 70, A56: 100, A59: 60, A63: 70,
    B84: 4, B85: 100, B86: 30, B87: 100 }],
  ['Grit Bass', CAT.bass, { A17: 127, A18: 20, A34: 80, A40: 54, A42: 40, A44: 60, A55: 44, A56: 30, A94: 1,
    B100: 3, B101: 90 }],
  ['Boost Bass', CAT.bass, { A20: 52, A40: 64, A44: 50, A55: 40, A56: 50, A94: 1, B97: 100, B98: 30 }],
  ['Glide Lead', CAT.lead, { A5: 40, A17: 100, A22: 100, A26: 12, A33: 64, A40: 90, A42: 40, A94: 1, A74: 66,
    A67: 82, B13: 60, A112: 1, A113: 40, A114: 80 }],
];

function starterBank(size = 128) {
  const patches = [];
  for (const [name, cat, values] of STARTER) {
    const d = V.initPatch(name);
    for (const [k, v] of Object.entries(values)) d[V.PARAM_BY_KEY[k].offset] = v;
    d[V.CATEGORY_OFFSETS[0]] = cat;
    patches.push(d);
  }
  while (patches.length < size) patches.push(V.initPatch('Init'));
  return patches;
}

const API = { STARTER, starterBank };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.VirusPresets = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
