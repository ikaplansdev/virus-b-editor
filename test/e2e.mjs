// End-to-end: the built page in Chromium, its Web MIDI ports connected to gearmulator running the Virus B ROM.
//   VB_HARNESS=... VB_ROM=... node test/e2e.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const V = require('../src/virus.js');
const PRE = require('../src/presets.js');

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// ---------------------------------------------------------------- live emulator
const emu = spawn(process.env.VB_HARNESS, [process.env.VB_ROM], { stdio: ['pipe', 'pipe', 'inherit'] });
let toPage = null;                // set once the page is ready
const direct = [];                // replies to requests the test itself makes
let directWanted = false;
let rmsLines = [];
let buf = '';
emu.stdout.on('data', d => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (line.startsWith('A ')) rmsLines.push(line.slice(2).split(' ').map(Number));
    if (!line.startsWith('O ')) continue;
    const b = line.slice(2).trim().split(' ').map(x => parseInt(x, 16));
    if (b[0] === 0xF0 && b[6] === 0x09) continue;
    if (directWanted) direct.push(b); else if (toPage) toPage(b);
  }
});
const emuWrite = l => emu.stdin.write(l + '\n');
const ticker = setInterval(() => emuWrite('R 128'), 15);          // keep the emulated DSP running
const emuSend = bytes => emuWrite((bytes[0] === 0xF0 ? 'S ' : 'M ') + Array.from(bytes, x => x.toString(16).padStart(2, '0')).join(' '));
async function ask(req, n = 1, ms = 4000) {
  direct.length = 0; directWanted = true; emuSend(req);
  const t0 = Date.now();
  while (direct.length < n && Date.now() - t0 < ms) await sleep(20);
  directWanted = false;
  return direct.slice();
}

// ---------------------------------------------------------------- page with mocked Web MIDI
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('dialog', d => d.dismiss());
await page.exposeFunction('__toEmu', bytes => emuSend(bytes));
await page.addInitScript(() => {
  const input = { id: 'in1', name: 'Virus B (gearmulator)', onmidimessage: null };
  const output = { id: 'out1', name: 'Virus B (gearmulator)', send: d => window.__toEmu(Array.from(d)) };
  window.__fromEmu = bytes => input.onmidimessage && input.onmidimessage({ data: Uint8Array.from(bytes) });
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['in1', input]]), outputs: new Map([['out1', output]]), onstatechange: null });
  try { localStorage.clear(); } catch {}
});
await page.goto('file://' + path.resolve(new URL('../dist/virus-b-editor.html', import.meta.url).pathname));
toPage = b => page.evaluate(x => window.__fromEmu(x), b).catch(() => {});
await page.click('#midiConnect');
await page.waitForFunction(() => document.querySelector('#midiOut').value === 'out1');
check('page connects to the emulated Virus through Web MIDI', true);

const editBuffer = async () => V.parseMessage(Uint8Array.from((await ask(V.requestSingle(0, V.SINGLE_PART)))[0])).data;
const romD = V.importFile(fs.readFileSync(process.env.VB_ROM), 'rom.bin').singles.filter(s => s.bank === V.BANK.D);

// 1. Get edit buffer
await page.click('#btnGet');
await page.waitForFunction(() => document.querySelector('#patchName').value.trim() !== 'Saw Lead', null, { timeout: 5000 }).catch(() => {});
const nameAfterGet = await page.inputValue('#patchName');
const eb0 = await editBuffer();
check('Get loads the Virus edit buffer into the editor', nameAfterGet === V.getName(eb0).trimEnd(), `"${nameAfterGet}"`);

// 2. knob turned by keyboard -> SysEx parameter change
await page.click('#pages button:has-text("Oscillators")');
const cutoff = page.locator('.knob[aria-label="Cutoff"]');
await cutoff.focus();
const before = eb0[40];
for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
await sleep(300);
let eb = await editBuffer();
check('turning Cutoff sends SysEx parameter changes the Virus applies', eb[40] === Math.max(0, before - 5), `${before} -> ${eb[40]}`);

// 3. CC mode
await page.selectOption('#sendMode', 'cc');
const reso = page.locator('.knob[aria-label="Resonance"]').first();
await reso.focus();
await page.keyboard.press('End');
await sleep(300);
eb = await editBuffer();
check('in CC mode Filter 1 Resonance is sent as CC 42 and applied', eb[42] === 127, 'value ' + eb[42]);
await page.selectOption('#sendMode', 'sysex');

// 4. name edit
await page.fill('#patchName', 'E2E Test');
await sleep(300);
eb = await editBuffer();
check('typing a name sends the name characters', V.getName(eb) === 'E2E Test  ', `"${V.getName(eb)}"`);

// 5. audition a starter patch from the librarian
await page.click('.slot-row[data-i="2"]');
await sleep(600);
eb = await editBuffer();
const warmPad = PRE.starterBank()[2];
const diffs = [...eb].map((v, i) => v !== warmPad[i] ? i : -1).filter(i => i >= 0);
check('clicking a librarian slot sends it to the edit buffer (firmware rewrites only the version byte)', diffs.length === 1 && diffs[0] === 0, 'differing bytes: ' + diffs.join(','));
emuWrite('M 90 3c 64'); rmsLines = []; await sleep(400); emuWrite('M 80 3c 00');
const loud = Math.max(...rmsLines.map(r => r[0]));
check('the auditioned starter patch plays', loud > 0.002, 'block rms max ' + loud.toFixed(4));

// 6. receive a ROM bank through the bank menu
await page.click('#btnBankMenu');
await page.click('#bankMenu button[data-act=request]');
await page.selectOption('#dlgSrc', 'single:4');
await page.click('#dlgOk');
await page.waitForFunction(() => document.querySelector('#progress').hidden, null, { timeout: 15000 }).catch(() => {});
await sleep(300);
const names = await page.$$eval('#slots .slot-row .nm', els => els.map(e => e.textContent));
check('"Receive bank" fills a new bank with all 128 patches of ROM D', names.length === 128 && names.every((n, i) => n === V.getName(romD[i].data)),
  names.slice(0, 3).join(' | '));

// 7. write the starter bank to RAM B
await page.click('#bankTabs button:has-text("Starter")');
await page.click('#btnBankMenu');
await page.click('#bankMenu button[data-act=send]');
await page.selectOption('#dlgTarget', String(V.BANK.B));
await page.fill('#dlgGap', '25');
await page.click('#dlgOk');
await page.waitForFunction(() => document.querySelector('#progress').hidden, null, { timeout: 30000 }).catch(() => {});
await sleep(500);
const bankB = (await ask(V.requestSingleBank(V.BANK.B), 128, 8000)).map(m => V.parseMessage(Uint8Array.from(m)));
const starter = PRE.starterBank();
check('"Send bank to Virus" writes all 128 starter patches into RAM B unchanged', bankB.length === 128 && bankB.every((p, i) => eq(p.data, starter[i])),
  bankB.length + ' read back');

// 8. the editor follows parameter changes coming from the Virus (panel knob echo)
await page.click('.slot-row[data-i="0"]');
await sleep(300);
await page.evaluate(b => window.__fromEmu(b), Array.from(V.paramChange('A', 0x40, 40, 11)));
await sleep(100);
const shown = await page.getAttribute('.knob[aria-label="Cutoff"]', 'aria-valuenow');
check('incoming parameter changes from the Virus move the editor knob', shown === '11', 'Cutoff knob now ' + shown);

check('no script errors in the page', errors.length === 0, errors.join('; '));

clearInterval(ticker);
emu.stdin.end(); emu.kill();
await browser.close();
const md = ['## End-to-end (browser UI ↔ emulated Virus B)', '', 'Built page in headless Chromium; its Web MIDI ports are connected to gearmulator running the Virus B ROM in real time.', '',
  '| | Check | Detail |', '|---|---|---|', ...results.map(r => `| ${r.ok ? '✅' : '❌'} | ${r.name} | ${String(r.detail).replace(/\|/g, '/')} |`)];
fs.appendFileSync(new URL('../docs/VALIDATION.md', import.meta.url), '\n' + md.join('\n') + '\n');
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
