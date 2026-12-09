// Thin wrapper around the gearmulator harness (tools/vbHarness): runs a script, returns parsed output.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const HARNESS = process.env.VB_HARNESS;
export const ROM = process.env.VB_ROM;
export const SAMPLERATE = 46875;

let tmpCounter = 0;
const tmpDir = fs.mkdtempSync(path.join(process.env.VB_TMP || os.tmpdir(), 'vbtest-'));

export class Script {
  constructor() { this.lines = []; this.files = []; }
  sysex(u8) { this.lines.push('S ' + Array.from(u8, b => b.toString(16).padStart(2, '0')).join(' ')); return this; }
  midi(...bytes) { this.lines.push('M ' + bytes.map(b => b.toString(16)).join(' ')); return this; }
  render(frames, capture = false) {
    let f = '';
    if (capture) { f = path.join(tmpDir, `a${tmpCounter++}.raw`); this.files.push(f); }
    this.lines.push(`R ${frames} ${f}`.trim());
    return this;
  }
  mark(text) { this.lines.push('E ' + text); return this; }
  run() {
    const r = spawnSync(HARNESS, [ROM], { input: this.lines.join('\n') + '\n', maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error('harness failed: ' + r.status + ' ' + r.stderr);
    const out = [], rms = [], marks = [];
    let seg = null;
    for (const line of r.stdout.toString().split('\n')) {
      if (line.startsWith('O ')) {
        const b = Uint8Array.from(line.slice(2).trim().split(' '), x => parseInt(x, 16));
        if (b[0] === 0xF0 && b[6] === 0x09) continue;          // emulator-internal synth state message
        out.push(b); if (seg) seg.push(b);
      } else if (line.startsWith('A ')) rms.push(line.slice(2).split(' ').map(Number));
      else if (line.startsWith('E ')) { seg = []; marks.push({ text: line.slice(2), out: seg }); }
    }
    const audio = this.files.map(f => new Float32Array(fs.readFileSync(f).buffer.slice(0)));
    return { out, rms, marks, audio };
  }
}
