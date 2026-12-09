// Writes docs/MIDI_IMPLEMENTATION.md. Prose is here, tables come from src/virus.js so they match the editor.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const V = require('../src/virus.js');

const hex = n => '0x' + n.toString(16).toUpperCase().padStart(2, '0');
const rangeText = p => {
  const lo = V.formatValue(p, p.min), hi = V.formatValue(p, p.max);
  return `${p.min}–${p.max}` + ((lo !== String(p.min) || hi !== String(p.max)) ? ` (${lo} … ${hi})` : '');
};
const byOffset = new Map(V.PARAMS.map(p => [p.offset, p]));
const singleRows = [];
for (let o = 0; o < 256; o++) {
  const page = o < 128 ? 'A' : 'B', idx = o & 127, p = byOffset.get(o);
  let name, range = '', ctl = '', note = '';
  if (p) {
    name = p.id; range = rangeText(p);
    ctl = p.cc !== null ? `CC ${p.cc}` : p.pp !== null ? `PolyPr ${p.pp}` : 'SysEx only';
    if (!V.supportedOnB(p)) note = 'Virus C only: inert on B';
    if (V.maxOnB(p) !== p.max) note = `B uses 0–${V.maxOnB(p)}; higher values are C only`;
    if (p.key === 'B16') note = 'In single mode the tempo also lives in the multi edit buffer';
  } else if (o === 0) { name = 'Version'; range = '0–5 A, 6 B, 7 C'; note = 'B firmware rewrites it to 7 in the edit buffer'; }
  else if (o >= 240 && o <= 249) { name = `Name char ${o - 239}`; range = 'ASCII 32–127'; ctl = 'SysEx (71 .. 70+n)'; }
  else if (o >= 1 && o <= 16) { name = ['Mod Wheel', 'Breath', 'Contr 3', 'Foot', 'Portamento', 'Data', 'Channel Volume', 'Balance', 'Contr 9', 'Panorama', 'Expression', 'Contr 12', 'Contr 13', 'Contr 14', 'Contr 15', 'Contr 16'][o - 1] + ' (controller state)'; }
  else if (o === 32) name = 'Bank Select (not stored)';
  else if (o >= 64 && o <= 66) name = ['Hold Pedal', 'Portamento Pedal', 'Sostenuto'][o - 64] + ' (controller state)';
  else if (o === 122 || o === 123) name = o === 122 ? 'Keyb Local (global)' : 'All Notes Off';
  else name = '—';
  singleRows.push(`| ${o} | ${hex(o)} | ${page} ${idx} | ${name} | ${range} | ${ctl} | ${note} |`);
}
const pageC = V.PAGE_C.map(p => `| ${p.idx} | ${hex(p.idx)} | ${p.id} | ${p.min}–${p.max} | ${p.cls.includes('Global') ? 'global' : p.cls ? 'multi' : 'multi / part'} |`);
const M = V.MULTI;
const multiRows = [
  [0, 3, 'unused / version'], [M.NAME, M.NAME + 9, 'Multi name, 10 ASCII characters'], [M.TEMPO, M.TEMPO, 'Clock tempo (value + 63 = BPM)'],
  [M.DELAY_MODE, M.DELAY_MODE, 'Delay/Reverb mode'], [M.DELAY_TIME, M.DELAY_TIME, 'Delay time'], [M.DELAY_FEEDBACK, M.DELAY_FEEDBACK, 'Delay feedback'],
  [M.DELAY_RATE, M.DELAY_RATE, 'Delay rate / reverb decay'], [M.DELAY_DEPTH, M.DELAY_DEPTH, 'Delay depth / reverb size'], [M.DELAY_SHAPE, M.DELAY_SHAPE, 'Delay LFO shape / reverb damping'],
  [M.DELAY_OUTPUT, M.DELAY_OUTPUT, 'Delay output select'], [M.DELAY_CLOCK, M.DELAY_CLOCK, 'Delay clock'], [M.DELAY_COLOR, M.DELAY_COLOR, 'Delay color'],
  [M.PART_BANK, M.PART_BANK + 15, 'Part 1–16 bank'], [M.PART_PROGRAM, M.PART_PROGRAM + 15, 'Part 1–16 program'], [M.PART_CHANNEL, M.PART_CHANNEL + 15, 'Part 1–16 MIDI channel'],
  [M.PART_LOW_KEY, M.PART_LOW_KEY + 15, 'Part low key'], [M.PART_HIGH_KEY, M.PART_HIGH_KEY + 15, 'Part high key'], [M.PART_TRANSPOSE, M.PART_TRANSPOSE + 15, 'Part transpose (64 = 0)'],
  [M.PART_DETUNE, M.PART_DETUNE + 15, 'Part detune (64 = 0)'], [M.PART_VOLUME, M.PART_VOLUME + 15, 'Part volume (64 = 0 dB)'], [M.PART_MIDI_VOLUME_INIT, M.PART_MIDI_VOLUME_INIT + 15, 'Part initial MIDI volume'],
  [M.PART_OUTPUT, M.PART_OUTPUT + 15, 'Part output select'], [M.PART_EFFECT_SEND, M.PART_EFFECT_SEND + 15, 'Part effect send'],
  [M.PART_STATE, M.PART_STATE + 15, 'Part flags: bit0 enable, bit1 MIDI volume enable, bit2 hold pedal, bit3 keyb to MIDI, bit5 note steal priority high, bit6 program change enable'],
].map(([a, b, t]) => `| ${a === b ? a : a + '–' + b} | ${t} |`);
const notB = [...V.NOT_ON_B].map(k => `${k} ${V.PARAM_BY_KEY[k].id}`).join(', ');

const md = `# Access Virus B — MIDI implementation

Reference for the editor in this repository. Every statement here was checked against **gearmulator** running the
original **Virus B firmware (OS "VB_490T", am29f040b 4.9 flash image)**: its DSP56300 emulator executes the real DSP
code, its \`virusLib::Microcontroller\` reimplements the 80C535 front-panel/MIDI controller. Where the two layers behave
differently from what a manual would suggest, that is noted. Run \`npm test\` to re-check (see README).

Sources: gearmulator \`source/axel/virusLib/microcontroller.cpp\`, \`microcontrollerTypes.h\`, \`romfile.cpp\`,
\`source/axel/osirusJucePlugin/parameterDescriptions_C.json\` (GPL-3.0); measurements in \`docs/VALIDATION.md\`.

## 1. SysEx frame

\`\`\`
F0 00 20 33 01 dd cc ... F7
   └─Access─┘ │  │  └ command
              │  └ device id: 00–0F (Global > Device ID 1–16), 10 = omni (every Virus answers)
              └ product 01 = Virus A/B/C/Rack/KB/Classic/Indigo
\`\`\`

The Virus ignores messages for another device id unless the message uses 10 (omni) or its own id is set to omni.
Replies carry the device id of the request.

## 2. Commands

| cc | Message | Body after \`cc\` | Reply |
|---|---|---|---|
| 10 | Single dump | \`bb pp\` + 256 data + checksum | stored, or loaded into the edit buffer |
| 11 | Multi dump | \`bb pp\` + 256 data + checksum | stored, or loaded into the multi edit buffer |
| 30 | Request single | \`bb pp\` | single dump |
| 31 | Request multi | \`bb pp\` | multi dump |
| 32 | Request single bank | \`bb\` | 128 single dumps |
| 33 | Request multi bank | \`bb\` (01) | 128 multi dumps |
| 34 | Request arrangement | — | multi edit buffer + the 16 part singles + single edit buffer |
| 35 | Request global | — | one page C parameter message per global setting |
| 36 | Request total | — | globals, RAM A + B singles, multis |
| 37 | Request controller dump | \`00 pp\` | the edit buffer as CC (page A) and Poly Pressure (page B) messages |
| 70 | Parameter change page A | \`pp ii vv\` | — (echoed when the panel moves the parameter) |
| 71 | Parameter change page B | \`pp ii vv\` | — |
| 72 | Parameter change page C (multi/global) | \`pp ii vv\` | — |

**Bank \`bb\`:** 00 edit buffer, 01 RAM A, 02 RAM B, 03–08 ROM C–H (Virus B: six ROM banks of 128).
**Program/part \`pp\`:** 00–7F program in a bank; in the edit buffer 40 = single mode edit buffer, 00–0F = multi part 1–16.
In single mode the B also applies parameter changes addressed to part 00 to the single.

**Checksum:** \`(dd + cc + bb + pp + data[0] + … + data[255]) & 7F\`, i.e. the sum from the device id to the last data byte.
A single or multi dump is 267 bytes.

Example, request the single edit buffer: \`F0 00 20 33 01 10 30 00 40 F7\`.
Example, Cutoff (page A 40) = 100 on the single: \`F0 00 20 33 01 10 70 40 28 64 F7\`.

## 3. Real-time control

* **Page A** parameters double as MIDI Control Change numbers (CC number = page A index) on the global channel in
  single mode, or on the part's channel in multi mode. ${V.CC_PAGE_A.size} page A parameters have a CC.
* **Page B** parameters are reachable as **Poly Pressure** (\`An ii vv\`, key = page B index) when Global >
  *MIDI Control High Page* (page C 95) is set to PolyPressure; otherwise only by SysEx. ${V.PP_PAGE_B.size} page B parameters are mapped.
* Global > *MIDI Control Low Page* (page C 94) chooses whether page A is sent/received as CC or SysEx.
* Effects-section parameters A112–A119 and Clock Tempo (B16) have no controller and always need SysEx.
* The controller dump (37) emits exactly these two sets: ${V.CC_PAGE_A.size} CC + ${V.PP_PAGE_B.size} Poly Pressure messages.

## 4. Single patch (256 bytes)

Byte \`n\` is page A index \`n\` for 0–127 and page B index \`n-128\` for 128–255, so a dump byte, a parameter change and
a controller all share one number. Values are 0–127; "signed" parameters centre on 64.

| Byte | Hex | Page/index | Parameter | Range | Controller | Note |
|---|---|---|---|---|---|---|
${singleRows.join('\n')}

## 5. Multi (256 bytes)

| Bytes | Content |
|---|---|
${multiRows.join('\n')}

## 6. Page C — multi and global parameters

Sent as \`F0 00 20 33 01 dd 72 pp ii vv F7\` (\`pp\` = part for part parameters, 00 otherwise).

| Index | Hex | Parameter | Range | Scope |
|---|---|---|---|---|
${pageC.join('\n')}

## 7. Virus B versus Virus C parameters

The single format is shared by A, B and C; the B leaves some fields unused. Measured by rendering a note in the
emulator with each parameter at two values (bit-identical output = no effect):

* **No effect on a B:** ${notB}.
* **Filter 1 Mode 4–7** (Analog 1–4 pole) sound exactly like modes 0–3. **Delay/Reverb Mode 26** sounds like mode 1.
* **Present on the B** (they change the sound): Osc 3, Osc init phase, punch, filter keytrack base, filter envelope
  polarity, cutoff link, FM modes, velocity map, phaser, distortion, analog boost, reverb modes 2–4, delay patterns 5–25,
  LFO clock sync, LFO 3 fade-in, unison LFO phase, vocoder and input modes, all 15 saturation curves.
* The editor hides the C-only controls by default ("Show Virus C parameters" shows them, marked C).

## 8. Behaviour observed in the emulator

* **Edit-buffer upgrade.** After a single reaches the edit buffer the B DSP sends back an "upgraded" copy: the version
  byte becomes 7, and the C-only fields get the firmware's defaults (Low/High EQ frequency 43/85, Mid EQ frequency/Q 71/51,
  mod slots 4–6 source 3); out-of-range garbage in old patches is clamped. RAM-bank writes are stored unchanged.
  The editor's INIT patch uses those defaults, so it survives the upgrade except for the version byte.
* **Clock Tempo** (71 .. 10 vv) updates the multi edit buffer rather than the single's byte 144; the single's value is
  still written by a full dump.
* **Multis:** gearmulator fills all 128 multi slots with ROM multi 1 at power-up; the ROM itself holds 128 different multis
  at 0x48000, which the editor's ROM import reads.
* **Global request** answers only with the settings the emulator has stored (8 messages), not the full page C.
* Dumps sent back to back are accepted; the editor still waits 150 ms between dumps by default, as real hardware needs
  time to write flash.

## 9. Files

* **.syx** — concatenated SysEx. Banks are 128 single dumps (34 176 bytes); the bank byte in each dump decides where the
  Virus stores it (01 RAM A, 02 RAM B; 00/40 plays it in the edit buffer without storing).
* **.mid** — many Virus sound sets are Standard MIDI Files with one SysEx event per patch; the importer reads F0/F7 events
  from every track (also split F7 continuation packets).
* **Firmware image (.bin, 512 KiB)** — multis at 0x48000 (128 × 256), singles at 0x50000 + bank × 0x8000 (128 × 256 per
  bank, six banks in the B 4.9 image, each name at offset 240–249). The OS version string follows \`(C)ACCESS [date][\`.
`;
fs.writeFileSync(new URL('../docs/MIDI_IMPLEMENTATION.md', import.meta.url), md);
console.log('docs/MIDI_IMPLEMENTATION.md', md.length);
