// Virus B Editor & Librarian — browser UI. Protocol logic lives in virus.js.
{
'use strict';
const V = window.VirusB, PRE = window.VirusPresets;
const $ = id => document.getElementById(id);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
};
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const CATS = V.LISTS.category.slice(0, 17);

// ---------------------------------------------------------------- state
const prefs = store.get('virusb.prefs', {});
const S = {
  patch: V.initPatch(), original: V.initPatch(), comparing: false,
  undo: [], redo: [], lastEdit: { key: null, t: 0 },
  page: prefs.page || 'sound', showC: !!prefs.showC,
  midi: { access: null, out: null, in: null },
  dev: prefs.dev ?? 16, ch: prefs.ch ?? 0, part: prefs.part ?? V.SINGLE_PART, mode: prefs.mode || 'sysex',
  banks: [], bankId: null, sel: new Set(), anchor: 0, origin: null, clip: [],
  pending: { edit: null, bank: null }, cancel: false,
};
const savePrefs = () => store.set('virusb.prefs', { page: S.page, showC: S.showC, dev: S.dev, ch: S.ch, part: S.part, mode: S.mode,
  out: S.midi.out && S.midi.out.name, in: S.midi.in && S.midi.in.name, audition: $('audition').checked });

// ---------------------------------------------------------------- feedback
let toastT;
function toast(msg, err = false) {
  const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastT); toastT = setTimeout(() => { t.className = 'toast'; }, 3200);
}
function dialog(title, build, okLabel = 'OK') {
  const d = $('dlg'), body = $('dlgBody');
  $('dlgTitle').textContent = title; $('dlgOk').textContent = okLabel; body.replaceChildren();
  const fields = build(body) || {};
  return new Promise(res => {
    d.onclose = () => {
      if (d.returnValue !== 'ok') return res(null);
      const out = {};
      for (const [k, el] of Object.entries(fields)) out[k] = el.type === 'checkbox' ? el.checked : el.value;
      res(out);
    };
    d.returnValue = ''; d.showModal();
    const first = body.querySelector('input,select'); if (first) first.focus();
  });
}
const field = (body, label, el) => { body.append(h('label', {}, label, el)); return el; };
const options = (sel, list, value) => { sel.replaceChildren(...list.map(([v, t]) => h('option', { value: v, text: t }))); if (value !== undefined) sel.value = value; return sel; };
function progress(text, frac) {
  const p = $('progress');
  if (text === null) { p.hidden = true; return; }
  p.hidden = false; $('progressText').textContent = text; $('progressBar').style.width = Math.round(frac * 100) + '%';
}
$('progressCancel').onclick = () => { S.cancel = true; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- MIDI
let ledT;
function blink() { const l = $('midiLed'); l.classList.add('on'); clearTimeout(ledT); ledT = setTimeout(() => l.classList.remove('on'), 80); }
function send(bytes) {
  if (!S.midi.out) return false;
  try { S.midi.out.send(Array.from(bytes)); } catch (e) { toast('MIDI send failed: ' + e.message, true); return false; }
  blink(); log('out', bytes); return true;
}
async function connectMidi() {
  if (!navigator.requestMIDIAccess) { toast('This browser has no Web MIDI. Use Chrome, Edge or Opera; files still work.', true); return; }
  try { S.midi.access = await navigator.requestMIDIAccess({ sysex: true }); }
  catch (e) { toast('MIDI access refused (' + e.message + '). SysEx permission is needed.', true); return; }
  S.midi.access.onstatechange = fillPorts;
  fillPorts();
  $('midiConnect').textContent = 'MIDI on'; $('midiLed').classList.add('ok');
}
function fillPorts() {
  const a = S.midi.access; if (!a) return;
  const outs = [...a.outputs.values()], ins = [...a.inputs.values()];
  options($('midiOut'), [['', '—'], ...outs.map(p => [p.id, p.name])]);
  options($('midiIn'), [['', '—'], ...ins.map(p => [p.id, p.name])]);
  const pick = (list, cur, name) => (cur && list.find(p => p.id === cur.id)) || list.find(p => p.name === name) || list.find(p => /virus/i.test(p.name)) || null;
  setOut(pick(outs, S.midi.out, prefs.out)); setIn(pick(ins, S.midi.in, prefs.in));
}
function setOut(p) { S.midi.out = p; $('midiOut').value = p ? p.id : ''; savePrefs(); }
function setIn(p) {
  if (S.midi.in) S.midi.in.onmidimessage = null;
  S.midi.in = p; $('midiIn').value = p ? p.id : '';
  if (p) p.onmidimessage = e => onMidi(e.data);
  savePrefs();
}
$('midiConnect').onclick = connectMidi;
$('midiOut').onchange = e => setOut(S.midi.access && S.midi.access.outputs.get(e.target.value) || null);
$('midiIn').onchange = e => setIn(S.midi.access && S.midi.access.inputs.get(e.target.value) || null);
options($('devId'), [...Array.from({ length: 16 }, (_, i) => [i, String(i + 1)]), [16, 'Omni']], S.dev);
options($('midiCh'), Array.from({ length: 16 }, (_, i) => [i, String(i + 1)]), S.ch);
options($('part'), [[V.SINGLE_PART, 'Single'], ...Array.from({ length: 16 }, (_, i) => [i, 'Multi ' + (i + 1)])], S.part);
$('sendMode').value = S.mode;
$('devId').onchange = e => { S.dev = +e.target.value; savePrefs(); };
$('midiCh').onchange = e => { S.ch = +e.target.value; savePrefs(); };
$('part').onchange = e => { S.part = +e.target.value; savePrefs(); };
$('sendMode').onchange = e => { S.mode = e.target.value; savePrefs(); };

function onMidi(data) {
  blink(); log('in', data);
  const st = data[0];
  if (st === 0xF0) {
    const m = V.parseMessage(data);
    if (!m) return;
    if (m.type === 'single' || m.type === 'multi') return onDump(m);
    if (m.type === 'param' && m.page !== 'C' && (m.part === S.part || m.part === V.SINGLE_PART || S.part === V.SINGLE_PART)) {
      const p = V.PARAM_BY_KEY[m.page + m.index];
      if (p) setValue(p, m.value, true);
      else if (m.page === 'B' && m.index >= 112 && m.index < 122) { S.patch[128 + m.index] = m.value; renderLcd(); }
    }
    return;
  }
  const chan = st & 0x0F, hi = st & 0xF0;
  const wantCh = S.part === V.SINGLE_PART ? S.ch : chan;
  if (chan !== wantCh) return;
  if (hi === 0xB0 && V.CC_PAGE_A.has(data[1])) { const p = V.PARAM_BY_KEY['A' + data[1]]; if (p) setValue(p, data[2], true); }
  if (hi === 0xA0 && V.PP_PAGE_B.has(data[1])) { const p = V.PARAM_BY_KEY['B' + data[1]]; if (p) setValue(p, data[2], true); }
}
function onDump(m) {
  const pb = S.pending.bank;
  if (pb && m.type === pb.kind && m.bank === pb.src) {
    const bank = bankById(pb.bankId);
    bank.patches[m.program] = m.data; pb.got++; pb.last = Date.now();
    progress(`Receiving ${V.BANK_NAMES[m.bank]}: ${pb.got}/128`, pb.got / 128);
    if (pb.got >= 128) finishBankReceive();
    return;
  }
  if (!m.checksumOk) toast('Received dump with a bad checksum', true);
  if (m.type === 'single' && m.bank === V.BANK.EDIT) {
    clearTimeout(S.pending.edit); S.pending.edit = null;
    loadIntoEditor(m.data, null); toast(`Received edit buffer "${m.name.trim()}"`);
    return;
  }
  // a dump the Virus sent on its own (e.g. its Transmit function): collect it
  const name = m.type === 'single' ? 'Received' : 'Received multis';
  let bank = S.banks.find(b => b.name === name && b.kind === m.type);
  if (!bank) bank = addBank(name, m.type);
  bank.patches[m.program & 127] = m.data;
  saveLib(); if (bank.id === S.bankId) renderSlots();
  toast(`Received ${m.type} "${m.name.trim()}" into bank "${name}"`);
}

// ---------------------------------------------------------------- monitor
const LOG_MAX = 300;
function describe(b) {
  const st = b[0];
  if (st === 0xF0) {
    const m = V.parseMessage(b);
    if (!m) return 'SysEx (other manufacturer)';
    const dev = m.dev === 16 ? 'omni' : 'id ' + (m.dev + 1);
    if (m.type === 'single' || m.type === 'multi')
      return `${m.type === 'single' ? 'Single' : 'Multi'} dump ${V.BANK_NAMES[m.bank]} #${m.program === 64 ? 'single' : m.program + 1} "${m.name.trim()}"${m.checksumOk ? '' : ' BAD CHECKSUM'} (${dev})`;
    if (m.type === 'param') {
      const p = V.PARAM_BY_KEY[m.page + m.index];
      const part = m.part === 64 ? 'single' : 'part ' + (m.part + 1);
      const pc = m.page === 'C' ? V.PAGE_C.find(x => x.idx === m.index) : null;
      return `Param ${m.page}${m.index} ${p ? p.id + ' = ' + V.formatValue(p, m.value) : pc ? pc.id + ' = ' + m.value : '= ' + m.value} (${part})`;
    }
    if (m.type === 'request') return 'Request ' + ({ 0x30: 'single', 0x31: 'multi', 0x32: 'single bank', 0x33: 'multi bank', 0x34: 'arrangement', 0x35: 'global', 0x36: 'total', 0x37: 'controller dump' }[m.cmd]) + ' ' + m.args.join(' ');
    return 'Virus SysEx cmd ' + m.cmd.toString(16);
  }
  const hi = st & 0xF0, ch = (st & 15) + 1;
  if (hi === 0xB0) { const p = V.PARAM_BY_KEY['A' + b[1]]; return `CC ${b[1]} = ${b[2]} ch${ch}${p && V.CC_PAGE_A.has(b[1]) ? ' (' + p.id + ')' : ''}`; }
  if (hi === 0xA0) { const p = V.PARAM_BY_KEY['B' + b[1]]; return `Poly Pressure ${b[1]} = ${b[2]} ch${ch}${p ? ' (' + p.id + ')' : ''}`; }
  if (hi === 0x90) return `Note on ${b[1]} vel ${b[2]} ch${ch}`;
  if (hi === 0x80) return `Note off ${b[1]} ch${ch}`;
  if (hi === 0xC0) return `Program change ${b[1] + 1} ch${ch}`;
  if (st === 0xF8 || st === 0xFE) return null;
  return 'MIDI ' + st.toString(16);
}
function log(dir, b) {
  const d = describe(b); if (d === null) return;
  const ol = $('log');
  const hx = V.hex(b.length > 48 ? b.slice(0, 48) : b) + (b.length > 48 ? ` … (${b.length} bytes)` : '');
  ol.prepend(h('li', {}, h('span', { class: 'dir ' + dir, text: dir === 'in' ? 'IN' : 'OUT' }), h('div', {}, h('div', { class: 'desc', text: d }), h('div', { class: 'hex', text: hx }))));
  while (ol.children.length > LOG_MAX) ol.lastChild.remove();
}
$('btnClearLog').onclick = () => $('log').replaceChildren();
$('btnReqGlobal').onclick = () => send(V.requestGlobal(S.dev)) || toast('Connect a MIDI output first', true);
$('pollyPP').onchange = e => send(V.paramChange('C', 0, V.GLOBAL.MIDI_CONTROL_HIGH_PAGE, e.target.checked ? 1 : 0, S.dev)) || toast('Connect a MIDI output first', true);

// ---------------------------------------------------------------- parameter sending (batched per frame)
const queue = new Map();
let raf = 0;
function queueSend(p, v) {
  if (S.mode === 'off' || !S.midi.out) return;
  queue.set(p.key, v);
  if (!raf) raf = requestAnimationFrame(() => {
    raf = 0;
    for (const [k, val] of queue) for (const m of V.paramMessages(V.PARAM_BY_KEY[k], val, { mode: S.mode, channel: S.ch, part: S.part, dev: S.dev })) send(m);
    queue.clear();
  });
}
function sendName() {
  if (S.mode === 'off') return;
  for (let i = 0; i < V.NAME_LEN; i++) send(V.paramChange('B', S.part, 112 + i, S.patch[V.NAME_OFFSET + i], S.dev));
}
function sendDump(data = S.patch) { return send(V.singleDump(V.BANK.EDIT, S.part, data, S.dev)); }
function sendDiff(a, b) {   // params that differ between two patches, as individual messages
  if (S.mode === 'off' || !S.midi.out) return;
  let n = 0;
  for (const p of V.PARAMS) if (a[p.offset] !== b[p.offset]) { queueSend(p, b[p.offset]); n++; }
  for (let i = 0; i < V.NAME_LEN; i++) if (a[V.NAME_OFFSET + i] !== b[V.NAME_OFFSET + i]) { sendName(); break; }
  return n;
}

// ---------------------------------------------------------------- editor model
const PAGES = [
  ['sound', 'Oscillators & Filters', ['osc1', 'osc2', 'osc3', 'mix', 'filter1', 'filter2', 'filters', 'fenv', 'aenv']],
  ['mod', 'Modulation', ['lfo1', 'lfo2', 'lfo3', 'matrix', 'velo']],
  ['fx', 'Effects', ['chorus', 'delay', 'phaser', 'dist', 'bass', 'eq', 'input']],
  ['perf', 'Arp & Common', ['common', 'unison', 'arp', 'softknob']],
];
const SECTION_TITLE = Object.fromEntries(V.SECTIONS);
const isReverb = () => { const m = S.patch[V.PARAM_BY_KEY.A112.offset]; return m >= 2 && m <= 4; };
// Delay/Reverb parameters change meaning with the mode
function view(p) {
  const rev = isReverb();
  const o = {
    A114: { label: rev ? 'Predelay' : 'Time' }, A116: { label: rev ? 'Decay' : 'Rate' },
    A117: rev ? { label: 'Room Size', max: 3, fmt: 'reverbRoomSize', disc: 1 } : { label: 'Depth', max: 127, fmt: 'unsignedZero', disc: 0 },
    A118: rev ? { label: 'Damping', max: 127, fmt: 'unsignedZero', disc: 0 } : { label: 'LFO Shape', max: 5, fmt: 'delayLfoShape', disc: 1 },
  }[p.key];
  return o ? Object.assign({}, p, o) : p;
}
const visible = p => S.showC || V.supportedOnB(p);
const ui = new Map();   // param key -> update function
const fmt = (p, v) => V.formatValue(p, v);

function setValue(p, v, fromMidi = false) {
  const vp = view(p);
  v = Math.max(vp.min, Math.min(vp.max, v | 0));
  if (S.comparing) toggleCompare();
  if (S.patch[p.offset] === v) return;
  const now = performance.now();
  if (!fromMidi && (S.lastEdit.key !== p.key || now - S.lastEdit.t > 1200)) pushUndo();
  S.lastEdit = { key: p.key, t: now };
  S.patch[p.offset] = v;
  const u = ui.get(p.key); if (u) u();
  $('lcdParam').textContent = `${SECTION_TITLE[p.sec]} ${vp.label}: ${fmt(vp, v)}`;
  if (p.key === 'A112') renderModules();
  if (p.key === 'B123' || p.key === 'B124') renderCats();
  if (!fromMidi) queueSend(p, v);
  markDirty();
}
function pushUndo() { S.undo.push(Uint8Array.from(S.patch)); if (S.undo.length > 200) S.undo.shift(); S.redo = []; updateUndoButtons(); }
function updateUndoButtons() { $('btnUndo').disabled = !S.undo.length; $('btnRedo').disabled = !S.redo.length; }
function restore(from, to) {
  if (!from.length) return;
  to.push(Uint8Array.from(S.patch));
  const prev = S.patch; S.patch = from.pop();
  sendDiff(prev, S.patch); S.lastEdit = { key: null, t: 0 };
  renderAll(); updateUndoButtons();
}
$('btnUndo').onclick = () => restore(S.undo, S.redo);
$('btnRedo').onclick = () => restore(S.redo, S.undo);

function loadIntoEditor(data, origin, sendIt = false) {
  if (S.comparing) S.comparing = false;
  pushUndo();
  S.patch = Uint8Array.from(data); S.original = Uint8Array.from(data); S.origin = origin;
  renderAll();
  if (sendIt) sendDump();
}
function dirty() { return S.patch.some((v, i) => v !== S.original[i]); }
function markDirty() { renderLcdInfo(); }

// ---------------------------------------------------------------- controls
function knob(p) {
  const vp = view(p);
  const el = h('div', { class: 'knob', tabindex: 0, role: 'slider', 'aria-label': vp.label, 'aria-valuemin': vp.min, 'aria-valuemax': vp.max });
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-25 -25 50 50');
  const arc = (a0, a1, r) => { const x0 = r * Math.sin(a0), y0 = -r * Math.cos(a0), x1 = r * Math.sin(a1), y1 = -r * Math.cos(a1); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${Math.abs(a1 - a0) > Math.PI ? 1 : 0} ${a1 > a0 ? 1 : 0} ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
  const A0 = -Math.PI * 0.75, A1 = Math.PI * 0.75;
  svg.innerHTML = `<path d="${arc(A0, A1, 21)}" fill="none" stroke="#3b3e43" stroke-width="3.5" stroke-linecap="round"/>
    <path class="v" fill="none" stroke="#d42a33" stroke-width="3.5" stroke-linecap="round"/>
    <circle r="15.5" fill="#111214" stroke="#2c2e32" stroke-width="1.5"/><circle r="12" fill="url(#kg)"/>
    <line class="ptr" x1="0" y1="-5" x2="0" y2="-13.5" stroke="#f2f1ec" stroke-width="2.6" stroke-linecap="round"/>`;
  const lbl = h('span', { class: 'lbl', text: vp.label }), val = h('span', { class: 'val' });
  el.append(svg, lbl, val);
  const update = () => {
    const q = view(p), v = S.patch[p.offset], t = (Math.min(q.max, Math.max(q.min, v)) - q.min) / ((q.max - q.min) || 1);
    const a = A0 + t * (A1 - A0), mid = q.bip ? 0 : A0;
    const path = svg.querySelector('.v');
    if (Math.abs(a - mid) < 0.01) path.removeAttribute('d'); else path.setAttribute('d', a > mid ? arc(mid, a, 21) : arc(a, mid, 21));
    svg.querySelector('.ptr').setAttribute('transform', `rotate(${(a * 180 / Math.PI).toFixed(1)})`);
    val.textContent = fmt(q, v); el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', fmt(q, v));
    el.classList.toggle('changed', v !== S.original[p.offset]);
  };
  let drag = null;
  el.addEventListener('pointerdown', e => { if (e.button) return; el.setPointerCapture(e.pointerId); drag = { y: e.clientY, v: S.patch[p.offset] }; el.focus(); e.preventDefault(); });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const q = view(p), range = q.max - q.min, sens = e.shiftKey ? 600 : 160;
    setValue(p, Math.round(drag.v + (drag.y - e.clientY) * range / sens));
  });
  const end = () => { drag = null; S.lastEdit.t = 0; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('wheel', e => { e.preventDefault(); setValue(p, S.patch[p.offset] + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 8 : 1)); }, { passive: false });
  el.addEventListener('dblclick', () => setValue(p, V.INIT_VALUES[p.key] ?? p.def));
  el.addEventListener('keydown', e => {
    const q = view(p), v = S.patch[p.offset];
    const n = { ArrowUp: v + 1, ArrowRight: v + 1, ArrowDown: v - 1, ArrowLeft: v - 1, PageUp: v + 8, PageDown: v - 8, Home: q.min, End: q.max }[e.key];
    if (n !== undefined) { e.preventDefault(); setValue(p, n); }
  });
  update(); ui.set(p.key, update);
  return el;
}
function choice(p) {
  const vp = view(p);
  const sel = h('select', { 'aria-label': vp.label, id: 'p-' + p.key });
  const fill = () => {
    const q = view(p), cur = S.patch[p.offset], max = S.showC ? q.max : Math.min(q.max, V.maxOnB(q));
    const opts = [];
    for (let v = q.min; v <= q.max; v++) {
      const label = fmt(q, v);
      const cOnly = v > V.maxOnB(q) || (q.fmt === 'modmatrixDest' && V.C_ONLY_DESTINATIONS.has(label));
      if ((v > max || (cOnly && !S.showC)) && v !== cur) continue;
      opts.push(h('option', { value: v, text: label + (cOnly ? '  (C)' : '') }));
    }
    if (cur < q.min || cur > q.max) opts.unshift(h('option', { value: cur, text: `${cur} (out of range)` }));
    sel.replaceChildren(...opts);
  };
  const wrap = h('div', { class: 'sel' }, h('span', { class: 'lbl', text: vp.label }), sel);
  sel.onchange = () => setValue(p, +sel.value);
  const update = () => { if (![...sel.options].some(o => +o.value === S.patch[p.offset])) fill(); sel.value = S.patch[p.offset]; wrap.classList.toggle('changed', S.patch[p.offset] !== S.original[p.offset]); };
  fill(); update(); ui.set(p.key, update);
  return wrap;
}
function toggle(p) {
  const vp = view(p);
  const b = h('button', { type: 'button', 'aria-label': vp.label });
  const wrap = h('div', { class: 'tog' }, b, h('span', { class: 'lbl', text: vp.label }));
  b.onclick = () => setValue(p, S.patch[p.offset] ? 0 : 1);
  const update = () => { b.setAttribute('aria-pressed', S.patch[p.offset] ? 'true' : 'false'); wrap.classList.toggle('changed', S.patch[p.offset] !== S.original[p.offset]); };
  update(); ui.set(p.key, update);
  return wrap;
}
function control(p) {
  const vp = view(p);
  const el = vp.bool ? toggle(p) : vp.disc ? choice(p) : knob(p);
  if (!V.supportedOnB(p)) { el.classList.add('c-only'); el.title = 'Virus C parameter: stored in the patch, no effect on a Virus B'; }
  return el;
}
// Mod matrix: one row per destination of each slot
const MATRIX = [
  ['Slot 1', 'B64', [['B65', 'B66']]], ['Slot 2', 'B67', [['B68', 'B69'], ['B70', 'B71']]],
  ['Slot 3', 'B72', [['B73', 'B74'], ['B75', 'B76'], ['B77', 'B78']]],
  ['Slot 4', 'B103', [['B104', 'B105']]], ['Slot 5', 'B106', [['B107', 'B108']]], ['Slot 6', 'B109', [['B110', 'B111']]],
];
function matrixModule() {
  const box = h('div', { class: 'matrix' });
  for (const [name, src, dests] of MATRIX) {
    const sp = V.PARAM_BY_KEY[src];
    if (!visible(sp)) continue;
    dests.forEach(([d, a], i) => {
      const dp = V.PARAM_BY_KEY[d], ap = V.PARAM_BY_KEY[a];
      const srcSel = i === 0 ? choice(sp).querySelector('select') : h('span');
      const dSel = choice(dp).querySelector('select');
      const range = h('input', { type: 'range', min: 0, max: 127, 'aria-label': `${name} amount ${i + 1}` });
      const out = h('span');
      range.oninput = () => setValue(ap, +range.value);
      range.ondblclick = () => setValue(ap, 64);
      const upd = () => { range.value = S.patch[ap.offset]; out.textContent = fmt(ap, S.patch[ap.offset]); };
      upd(); ui.set(a, upd);
      const row = h('div', { class: 'mrow' + (V.supportedOnB(sp) ? '' : ' c-only') }, h('span', { class: 'slot', text: i === 0 ? name : '' }), srcSel, dSel, h('div', { class: 'amt' }, range, out));
      if (!V.supportedOnB(sp)) row.title = 'Virus C only';
      box.append(row);
    });
  }
  return box;
}
function renderModules() {
  ui.clear();
  const host = $('modules'); host.replaceChildren();
  const page = PAGES.find(p => p[0] === S.page);
  for (const sec of page[2]) {
    const params = V.PARAMS.filter(p => p.sec === sec && visible(p));
    if (!params.length) continue;
    const allC = params.every(p => !V.supportedOnB(p));
    const head = h('h3', {}, SECTION_TITLE[sec], allC ? h('small', { text: 'Virus C only' }) : sec === 'delay' ? h('small', { text: isReverb() ? 'reverb' : 'delay' }) : null);
    let body;
    if (sec === 'matrix') body = matrixModule();
    else {
      body = h('div', { class: 'ctl' });
      for (const p of params) body.append(control(p));
    }
    host.append(h('div', { class: 'mod' + (allC ? ' c-only' : '') }, head, body));
  }
  // categories live in the LCD area
  for (const k of ['B123', 'B124']) ui.set(k, renderCats);
}
function renderPages() {
  $('pages').replaceChildren(...PAGES.map(([id, title]) => h('button', { role: 'tab', class: id === S.page ? 'on' : '', 'aria-selected': id === S.page,
    text: title, onclick: () => { S.page = id; savePrefs(); renderPages(); renderModules(); } })));
}
function renderCats() {
  $('cat1').value = S.patch[V.CATEGORY_OFFSETS[0]]; $('cat2').value = S.patch[V.CATEGORY_OFFSETS[1]];
}
function renderLcdInfo() {
  const b = S.origin && bankById(S.origin.bank);
  const where = b ? `${b.name.slice(0, 10)} ${String(S.origin.slot + 1).padStart(3, '0')}` : 'Edit';
  $('lcdInfo').textContent = (S.comparing ? 'COMPARE ' : '') + where + (dirty() ? ' *' : '');
}
function renderLcd() {
  const inp = $('patchName');
  if (document.activeElement !== inp) inp.value = V.getName(S.patch).trimEnd();
  renderLcdInfo();
}
function renderAll() { renderLcd(); renderCats(); renderModules(); }

options($('cat1'), CATS.map((c, i) => [i, c])); options($('cat2'), CATS.map((c, i) => [i, c]));
$('cat1').onchange = e => setValue(V.PARAM_BY_KEY.B123, +e.target.value);
$('cat2').onchange = e => setValue(V.PARAM_BY_KEY.B124, +e.target.value);
$('patchName').oninput = e => {
  pushUndo();
  V.setName(S.patch, e.target.value); sendName(); markDirty();
};
$('patchName').onblur = renderLcd;
$('showC').checked = S.showC;
$('showC').onchange = e => { S.showC = e.target.checked; savePrefs(); renderModules(); };

// ---------------------------------------------------------------- editor actions
$('btnGet').onclick = () => {
  if (!send(V.requestSingle(V.BANK.EDIT, S.part, S.dev))) return toast('Connect a MIDI output and input first', true);
  clearTimeout(S.pending.edit);
  S.pending.edit = setTimeout(() => { S.pending.edit = null; toast('No answer from the Virus. Check the MIDI input, device ID and cables.', true); }, 2500);
};
$('btnSend').onclick = () => sendDump() ? toast('Sent to the edit buffer') : toast('Connect a MIDI output first', true);
$('btnInit').onclick = () => { loadIntoEditor(V.initPatch('Init'), null); sendDump(); };
$('btnRandom').onclick = () => {
  pushUndo();
  const amt = +$('randAmt').value;
  const r = V.randomize(S.patch, amt, Math.random, p => visible(p));
  if (!S.showC) for (const p of V.PARAMS) r[p.offset] = Math.min(r[p.offset], V.maxOnB(p));
  S.patch = r; renderAll(); sendDump();
};
function toggleCompare() {
  S.comparing = !S.comparing;
  if (S.comparing) { S.edited = S.patch; S.patch = Uint8Array.from(S.original); }
  else S.patch = S.edited;
  $('btnCompare').classList.toggle('primary', S.comparing);
  renderAll(); sendDump();
}
$('btnCompare').onclick = toggleCompare;
$('btnStore').onclick = async () => {
  const bank = curBank();
  if (bank.kind !== 'single') return toast('Select a bank of singles to store into', true);
  const slot = S.sel.size ? Math.min(...S.sel) : S.origin && S.origin.bank === bank.id ? S.origin.slot : 0;
  bank.patches[slot] = Uint8Array.from(S.patch);
  S.original = Uint8Array.from(S.patch); S.origin = { bank: bank.id, slot };
  saveLib(); renderSlots(); renderAll();
  toast(`Stored "${V.getName(S.patch).trim()}" in ${bank.name} ${slot + 1}`);
};
document.addEventListener('keydown', e => {
  if (e.target.matches('input,select,textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); restore(e.shiftKey ? S.redo : S.undo, e.shiftKey ? S.undo : S.redo); }
});

// ---------------------------------------------------------------- library model
let seq = 1;
const uid = () => 'b' + Date.now().toString(36) + (seq++);
const bankById = id => S.banks.find(b => b.id === id);
const curBank = () => bankById(S.bankId) || S.banks[0];
function addBank(name, kind = 'single', patches) {
  const b = { id: uid(), name, kind, patches: patches || Array.from({ length: 128 }, () => kind === 'single' ? V.initPatch('Init') : V.initMulti()) };
  while (b.patches.length < 128) b.patches.push(kind === 'single' ? V.initPatch('Init') : V.initMulti());
  S.banks.push(b); return b;
}
function saveLib() {
  const ok = store.set('virusb.library.v1', { cur: S.bankId, banks: S.banks.map(b => {
    const all = new Uint8Array(128 * 256); b.patches.forEach((p, i) => all.set(p, i * 256));
    return { id: b.id, name: b.name, kind: b.kind, data: V.toBase64(all) };
  }) });
  if (!ok) toast('Browser storage is full or off: download banks to keep them', true);
}
function loadLib() {
  const s = store.get('virusb.library.v1', null);
  if (s && Array.isArray(s.banks) && s.banks.length) {
    for (const b of s.banks) {
      const all = V.fromBase64(b.data);
      S.banks.push({ id: b.id, name: b.name, kind: b.kind, patches: Array.from({ length: 128 }, (_, i) => all.slice(i * 256, i * 256 + 256)) });
    }
    S.bankId = bankById(s.cur) ? s.cur : S.banks[0].id;
  } else {
    S.bankId = addBank('Starter', 'single', PRE.starterBank()).id;
    addBank('User', 'single');
  }
}
const nameOf = (b, p) => b.kind === 'single' ? V.getName(p) : V.getMultiName(p);

// ---------------------------------------------------------------- library view
function renderBankTabs() {
  $('bankTabs').replaceChildren(...S.banks.map(b => {
    const t = h('button', { class: b.id === S.bankId ? 'on' : '', title: b.name }, b.name, b.kind === 'multi' ? h('span', { class: 'kind', text: 'multi' }) : null);
    t.onclick = () => { S.bankId = b.id; S.sel.clear(); saveLib(); renderBankTabs(); renderSlots(); };
    t.ondblclick = () => bankAction('rename');
    let hover;
    t.ondragover = e => { e.preventDefault(); t.classList.add('drop'); if (!hover) hover = setTimeout(() => t.click(), 650); };
    t.ondragleave = () => { t.classList.remove('drop'); clearTimeout(hover); hover = null; };
    t.ondrop = e => { e.preventDefault(); t.classList.remove('drop'); clearTimeout(hover); hover = null; dropOn(b, 0, e); };
    return t;
  }));
}
function rowFor(b, i, showBank) {
  const p = b.patches[i];
  const cat = b.kind === 'single' ? CATS[p[V.CATEGORY_OFFSETS[0]]] || '' : '';
  const cur = S.origin && S.origin.bank === b.id && S.origin.slot === i;
  const r = h('div', { class: 'slot-row' + (b.id === S.bankId && S.sel.has(i) ? ' sel' : '') + (cur ? ' cur' : ''), draggable: 'true', 'data-i': i, 'data-b': b.id },
    h('span', { class: 'no', text: String(i + 1).padStart(3, '0') }),
    h('span', { class: 'nm', text: nameOf(b, p) }),
    showBank ? h('span', { class: 'bk', text: b.name }) : h('span', { class: 'ct', text: cat === '--' ? '' : cat }));
  return r;
}
function renderSlots() {
  const host = $('slots'), q = $('search').value.trim().toLowerCase(), cf = $('catFilter').value;
  host.replaceChildren();
  if (q || cf !== '') {
    let n = 0;
    for (const b of S.banks) b.patches.forEach((p, i) => {
      if (n > 400) return;
      const nm = nameOf(b, p).toLowerCase();
      const okCat = cf === '' || (b.kind === 'single' && (p[V.CATEGORY_OFFSETS[0]] === +cf || p[V.CATEGORY_OFFSETS[1]] === +cf));
      if ((!q || nm.includes(q)) && okCat) { host.append(rowFor(b, i, true)); n++; }
    });
    if (!n) host.append(h('p', { class: 'empty', text: 'No patch matches.' }));
  } else {
    const b = curBank();
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 128; i++) frag.append(rowFor(b, i, false));
    host.append(frag);
  }
  renderSelInfo();
}
function renderSelInfo() {
  const b = curBank(), n = S.sel.size;
  $('selInfo').textContent = n ? `${n} selected in ${b.name}` + (n === 1 ? `: ${nameOf(b, b.patches[[...S.sel][0]]).trim()}` : '') : `${b.name} — ${b.kind === 'single' ? 'singles' : 'multis'}`;
}
function select(i, e = {}) {
  if (e.shiftKey) { S.sel.clear(); const [a, z] = [Math.min(S.anchor, i), Math.max(S.anchor, i)]; for (let k = a; k <= z; k++) S.sel.add(k); }
  else if (e.ctrlKey || e.metaKey) { S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i); S.anchor = i; }
  else { S.sel = new Set([i]); S.anchor = i; }
  for (const r of $('slots').querySelectorAll('.slot-row')) r.classList.toggle('sel', r.dataset.b === S.bankId && S.sel.has(+r.dataset.i));
  renderSelInfo();
}
function audition(b, i) {
  if (b.kind === 'single') loadIntoEditor(b.patches[i], { bank: b.id, slot: i }, true);
  else send(V.multiDump(V.BANK.EDIT, 0, b.patches[i], S.dev));
  for (const r of $('slots').querySelectorAll('.slot-row')) r.classList.toggle('cur', S.origin && r.dataset.b === S.origin.bank && +r.dataset.i === S.origin.slot);
}
$('slots').addEventListener('click', e => {
  const r = e.target.closest('.slot-row'); if (!r) return;
  if (r.dataset.b !== S.bankId) { S.bankId = r.dataset.b; renderBankTabs(); }
  select(+r.dataset.i, e);
  if (!e.shiftKey && !e.ctrlKey && !e.metaKey && $('audition').checked) audition(curBank(), +r.dataset.i);
});
$('slots').addEventListener('dblclick', async e => {
  const r = e.target.closest('.slot-row'); if (!r) return;
  const b = bankById(r.dataset.b), i = +r.dataset.i;
  const f = await dialog('Rename patch', body => ({ name: field(body, 'Name (10 characters)', h('input', { type: 'text', maxlength: 10, value: nameOf(b, b.patches[i]).trimEnd(), id: 'dlgName' })) }), 'Rename');
  if (!f) return;
  (b.kind === 'single' ? V.setName : V.setMultiName)(b.patches[i], f.name);
  if (S.origin && S.origin.bank === b.id && S.origin.slot === i && b.kind === 'single') { V.setName(S.patch, f.name); V.setName(S.original, f.name); renderLcd(); sendName(); }
  saveLib(); renderSlots();
});
$('slots').addEventListener('keydown', e => {
  const b = curBank(); const i = S.anchor;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = Math.max(0, Math.min(127, i + (e.key === 'ArrowDown' ? 1 : -1)));
    if (e.shiftKey) { S.sel.add(n); S.anchor = n; select(n, { ctrlKey: true }); S.sel.add(i); }
    else { select(n); if ($('audition').checked) audition(b, n); }
    const row = $('slots').querySelector(`.slot-row[data-i="${n}"]`); if (row) row.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') { audition(b, i); }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'c') { copySel(); }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'v') { pasteSel(); }
  else if (e.key === 'Delete') { initSel(); }
});
// drag & drop: move inside a bank, copy across banks (hold Alt/Ctrl to copy inside a bank too)
let dragging = null;
$('slots').addEventListener('dragstart', e => {
  const r = e.target.closest('.slot-row'); if (!r) return;
  const b = bankById(r.dataset.b), i = +r.dataset.i;
  if (!(b.id === S.bankId && S.sel.has(i))) { if (b.id !== S.bankId) { S.bankId = b.id; renderBankTabs(); } select(i); }
  dragging = { bank: b.id, slots: [...S.sel].sort((x, y) => x - y) };
  e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', 'virus-slots');
});
$('slots').addEventListener('dragover', e => {
  if (!dragging) return; e.preventDefault();
  for (const r of $('slots').querySelectorAll('.over')) r.classList.remove('over');
  const r = e.target.closest('.slot-row'); if (r) r.classList.add('over');
});
$('slots').addEventListener('dragleave', e => { const r = e.target.closest('.slot-row'); if (r) r.classList.remove('over'); });
$('slots').addEventListener('drop', e => {
  const r = e.target.closest('.slot-row'); if (!dragging || !r) return;
  e.preventDefault(); r.classList.remove('over');
  dropOn(bankById(r.dataset.b), +r.dataset.i, e);
});
document.addEventListener('dragend', () => { dragging = null; });
function dropOn(target, at, e) {
  if (!dragging) return;
  const src = bankById(dragging.bank);
  if (src.kind !== target.kind) { toast('Singles and multis cannot be mixed in one bank', true); dragging = null; return; }
  const items = dragging.slots.map(i => Uint8Array.from(src.patches[i]));
  if (src === target && !(e.altKey || e.ctrlKey || e.metaKey)) {
    // move: take out, insert before the target slot
    const keep = src.patches.filter((_, i) => !dragging.slots.includes(i));
    const before = dragging.slots.filter(i => i < at).length;
    keep.splice(Math.max(0, at - before), 0, ...items);
    src.patches = keep.slice(0, 128);
    S.sel = new Set(items.map((_, k) => Math.max(0, at - before) + k).filter(k => k < 128));
  } else {
    items.forEach((p, k) => { if (at + k < 128) target.patches[at + k] = p; });
    S.bankId = target.id; S.sel = new Set(items.map((_, k) => at + k).filter(k => k < 128));
    toast(`Copied ${items.length} patch${items.length > 1 ? 'es' : ''} to ${target.name} ${at + 1}`);
  }
  dragging = null; saveLib(); renderBankTabs(); renderSlots();
}
function copySel() { const b = curBank(); S.clip = { kind: b.kind, items: [...S.sel].sort((x, y) => x - y).map(i => Uint8Array.from(b.patches[i])) }; toast(`Copied ${S.clip.items.length}`); }
function pasteSel() {
  const b = curBank(); if (!S.clip.items || !S.clip.items.length) return toast('Clipboard is empty', true);
  if (S.clip.kind !== b.kind) return toast('Singles and multis cannot be mixed in one bank', true);
  const at = S.sel.size ? Math.min(...S.sel) : 0;
  S.clip.items.forEach((p, k) => { if (at + k < 128) b.patches[at + k] = Uint8Array.from(p); });
  saveLib(); renderSlots(); toast(`Pasted ${S.clip.items.length} at ${at + 1}`);
}
function initSel() { const b = curBank(); for (const i of S.sel) b.patches[i] = b.kind === 'single' ? V.initPatch('Init') : V.initMulti(); saveLib(); renderSlots(); }
$('btnCopy').onclick = copySel; $('btnPaste').onclick = pasteSel; $('btnSlotInit').onclick = initSel;
$('btnLoad').onclick = () => { if (S.sel.size) audition(curBank(), Math.min(...S.sel)); };
$('search').oninput = renderSlots; $('catFilter').onchange = renderSlots;
options($('catFilter'), [['', 'All categories'], ...CATS.slice(1).map((c, i) => [i + 1, c])]);

// ---------------------------------------------------------------- files
function download(bytes, name) {
  try {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(`Downloaded ${name} (${bytes.length} bytes)`);
  } catch (e) { toast('Download blocked here: ' + e.message, true); }
}
const safe = s => s.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_') || 'virus';
async function importFiles(files) {
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const r = V.importFile(bytes, f.name);
    const base = f.name.replace(/\.[^.]+$/, '');
    const bad = r.singles.filter(s => !s.checksumOk).length + r.multis.filter(s => !s.checksumOk).length;
    const place = (list, kind, label) => {
      if (!list.length) return 0;
      // keep program numbers when every dump of a chunk has its own slot
      const byBank = new Map();
      for (const s of list) { const k = r.kind === 'rom' ? s.bank : 'all'; if (!byBank.has(k)) byBank.set(k, []); byBank.get(k).push(s); }
      for (const [k, group] of byBank) for (let c = 0; c < group.length; c += 128) {
        const chunk = group.slice(c, c + 128);
        const unique = new Set(chunk.map(s => s.program)).size === chunk.length && chunk.every(s => s.program < 128);
        const name = r.kind === 'rom' ? `${label} ${kind === 'single' ? V.BANK_NAMES[k] : 'multis'}` : base + (group.length > 128 ? ` ${c / 128 + 1}` : '') + (kind === 'multi' ? ' multis' : '');
        const b = addBank(name.slice(0, 40), kind);
        chunk.forEach((s, i) => { b.patches[unique ? s.program : i] = s.data; });
        S.bankId = b.id;
      }
      return list.length;
    };
    const n1 = place(r.singles, 'single', r.os || 'ROM'), n2 = place(r.multis, 'multi', r.os || 'ROM');
    if (!n1 && !n2) toast(`${f.name}: no Virus singles or multis found`, true);
    else toast(`${f.name}: ${n1} singles, ${n2} multis${bad ? `, ${bad} with bad checksum` : ''}${r.kind === 'rom' ? ' from firmware ' + (r.os || '') : ''}`, !!bad);
  }
  S.sel.clear(); saveLib(); renderBankTabs(); renderSlots();
}
$('importFile').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
document.addEventListener('dragover', e => { if (!dragging && e.dataTransfer.types.includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => { if (!dragging && e.dataTransfer.files.length) { e.preventDefault(); importFiles([...e.dataTransfer.files]); } });

function targetBankField(body, label = 'Target bank on the Virus') {
  return field(body, label, options(h('select', { id: 'dlgTarget' }), [[V.BANK.A, 'RAM A'], [V.BANK.B, 'RAM B']], V.BANK.A));
}
$('btnExportSel').onclick = async () => {
  const b = curBank(); const slots = [...S.sel].sort((x, y) => x - y);
  if (!slots.length) return toast('Select patches first', true);
  const f = b.kind === 'single' ? await dialog('Download selection', body => ({ target: targetBankField(body, 'Bank number written into the dumps') }), 'Download') : { target: V.BANK.A };
  if (!f) return;
  const bytes = V.exportSyx(slots.map(i => ({ bank: +f.target, program: i, data: b.patches[i] })), b.kind, S.dev);
  download(bytes, safe(slots.length === 1 ? nameOf(b, b.patches[slots[0]]) : b.name + '_selection') + '.syx');
};
async function sendSlots(b, slots, target, gap) {
  if (!S.midi.out) return toast('Connect a MIDI output first', true);
  S.cancel = false;
  for (let k = 0; k < slots.length; k++) {
    if (S.cancel) { toast('Cancelled', true); break; }
    const i = slots[k];
    send((b.kind === 'single' ? V.singleDump : V.multiDump)(b.kind === 'single' ? target : V.BANK.A, i, b.patches[i], S.dev));
    progress(`Sending to ${b.kind === 'single' ? V.BANK_NAMES[target] : 'multis'}: ${k + 1}/${slots.length}`, (k + 1) / slots.length);
    await sleep(gap);
  }
  progress(null);
  if (!S.cancel) toast(`Sent ${slots.length} patch${slots.length > 1 ? 'es' : ''}`);
}
const gapField = body => field(body, 'Pause between dumps (ms)', h('input', { type: 'number', min: 20, max: 2000, value: 150, id: 'dlgGap' }));
$('btnSendSel').onclick = async () => {
  const b = curBank(); const slots = [...S.sel].sort((x, y) => x - y);
  if (!slots.length) return toast('Select patches first', true);
  const f = await dialog(`Write ${slots.length} patch${slots.length > 1 ? 'es' : ''} to the Virus`, body => {
    body.append(h('p', { text: 'Overwrites the same slot numbers in the chosen RAM bank. Memory Protect on the Virus must be off.' }));
    return { target: b.kind === 'single' ? targetBankField(body) : h('input', { value: 1 }), gap: gapField(body) };
  }, 'Write');
  if (f) sendSlots(b, slots, +f.target, +f.gap);
};

// ---------------------------------------------------------------- bank menu
$('btnBankMenu').onclick = e => { e.stopPropagation(); $('bankMenu').hidden = !$('bankMenu').hidden; };
document.addEventListener('click', e => { if (!e.target.closest('#bankMenu')) $('bankMenu').hidden = true; });
$('bankMenu').onclick = e => { const a = e.target.dataset.act; if (a) { $('bankMenu').hidden = true; bankAction(a); } };
$('btnNewBank').onclick = async () => {
  const f = await dialog('New bank', body => ({
    name: field(body, 'Name', h('input', { type: 'text', value: 'Bank ' + (S.banks.length + 1), id: 'dlgBankName' })),
    kind: field(body, 'Holds', options(h('select', { id: 'dlgKind' }), [['single', 'Singles'], ['multi', 'Multis']])),
  }), 'Create');
  if (!f) return;
  S.bankId = addBank(f.name || 'Bank', f.kind).id; S.sel.clear(); saveLib(); renderBankTabs(); renderSlots();
};
async function bankAction(a) {
  const b = curBank();
  if (a === 'rename') {
    const f = await dialog('Rename bank', body => ({ name: field(body, 'Name', h('input', { type: 'text', value: b.name, id: 'dlgBankName' })) }), 'Rename');
    if (f && f.name) b.name = f.name.slice(0, 40);
  } else if (a === 'duplicate') {
    S.bankId = addBank(b.name + ' copy', b.kind, b.patches.map(p => Uint8Array.from(p))).id;
  } else if (a === 'sortName' || a === 'sortCat') {
    const key = p => (a === 'sortCat' && b.kind === 'single' ? String(p[V.CATEGORY_OFFSETS[0]] || 99).padStart(2, '0') : '') + nameOf(b, p).toLowerCase();
    b.patches = b.patches.map((p, i) => [key(p), i, p]).sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]).map(x => x[2]);
  } else if (a === 'export') {
    const f = b.kind === 'single' ? await dialog('Download bank', body => ({ target: targetBankField(body, 'Bank number written into the dumps') }), 'Download') : { target: V.BANK.A };
    if (f) download(V.exportSyx(b.patches.map((data, i) => ({ bank: +f.target, program: i, data })), b.kind, S.dev), safe(b.name) + '.syx');
    return;
  } else if (a === 'request') {
    const f = await dialog('Receive a bank from the Virus', body => {
      const src = field(body, 'Source', options(h('select', { id: 'dlgSrc' }), [...V.BANK_NAMES.slice(1).map((n, i) => [`single:${i + 1}`, n + ' (singles)']), ['multi:1', 'Multis']]));
      const into = field(body, 'Into', options(h('select', { id: 'dlgInto' }), [['new', 'A new bank'], ['cur', `This bank (${b.name}), overwriting it`]]));
      return { src, into };
    }, 'Receive');
    if (!f) return;
    const [kind, n] = f.src.split(':'); const src = +n;
    if (f.into === 'cur' && b.kind !== kind) return toast('This bank holds ' + b.kind + 's', true);
    const target = f.into === 'new' ? addBank(kind === 'single' ? V.BANK_NAMES[src] + ' (Virus)' : 'Multis (Virus)', kind) : b;
    S.bankId = target.id;
    S.pending.bank = { bankId: target.id, kind, src, got: 0, last: Date.now() };
    if (!send(kind === 'single' ? V.requestSingleBank(src, S.dev) : V.requestMultiBank(src, S.dev))) { S.pending.bank = null; return toast('Connect MIDI first', true); }
    progress('Waiting for the Virus…', 0);
    const watch = setInterval(() => {
      const pb = S.pending.bank;
      if (!pb) return clearInterval(watch);
      if (Date.now() - pb.last > 4000) { clearInterval(watch); finishBankReceive(); }
    }, 500);
  } else if (a === 'send') {
    const f = await dialog(`Send "${b.name}" to the Virus`, body => {
      body.append(h('p', { text: b.kind === 'single' ? 'Writes all 128 singles into a RAM bank. Memory Protect on the Virus must be off.' : 'Writes all 128 multis.' }));
      return { target: b.kind === 'single' ? targetBankField(body) : h('input', { value: 1 }), gap: gapField(body) };
    }, 'Send');
    if (f) sendSlots(b, Array.from({ length: 128 }, (_, i) => i), +f.target, +f.gap);
    return;
  } else if (a === 'delete') {
    if (S.banks.length === 1) return toast('The last bank cannot be deleted', true);
    const f = await dialog(`Delete "${b.name}"?`, body => { body.append(h('p', { text: 'Its 128 patches are removed from this browser. Download it first to keep a copy.' })); }, 'Delete');
    if (!f) return;
    S.banks = S.banks.filter(x => x !== b); S.bankId = S.banks[0].id;
  }
  S.sel.clear(); saveLib(); renderBankTabs(); renderSlots();
}
function finishBankReceive() {
  const pb = S.pending.bank; if (!pb) return;
  S.pending.bank = null; progress(null); saveLib(); renderBankTabs(); renderSlots();
  toast(pb.got ? `Received ${pb.got} ${pb.kind}s` : 'No answer from the Virus', !pb.got || pb.got < 128);
}

// ---------------------------------------------------------------- views (narrow screens)
$('views').onclick = e => {
  const v = e.target.dataset.view; if (!v) return;
  $('app').dataset.view = v;
  for (const b of $('views').children) b.classList.toggle('on', b.dataset.view === v);
};

// ---------------------------------------------------------------- boot
{
  const NS = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(NS, 'svg'); defs.setAttribute('width', 0); defs.setAttribute('height', 0); defs.style.position = 'absolute';
  defs.innerHTML = '<defs><radialGradient id="kg" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#3a3c40"/><stop offset="1" stop-color="#141517"/></radialGradient></defs>';
  document.body.prepend(defs);
}
$('audition').checked = prefs.audition !== false;
$('audition').onchange = savePrefs;
loadLib();
{
  const b = curBank();
  S.sel = new Set([0]);
  if (b.kind === 'single') { S.patch = Uint8Array.from(b.patches[0]); S.original = Uint8Array.from(b.patches[0]); S.origin = { bank: b.id, slot: 0 }; }
}
renderPages(); renderAll(); renderBankTabs(); renderSlots(); updateUndoButtons();
if (navigator.requestMIDIAccess && navigator.permissions) {
  navigator.permissions.query({ name: 'midi', sysex: true }).then(r => { if (r.state === 'granted') connectMidi(); }).catch(() => {});
}
window.VirusEditor = { S, setValue, loadIntoEditor, onMidi, importFiles };   // for tests and the console
}
