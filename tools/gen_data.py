"""Generates src/data.js from gearmulator's parameterDescriptions_C.json (GPL-3.0).

usage: python3 -I tools/gen_data.py <parameterDescriptions_C.json> > src/data.js
The JSON describes the Virus A/B/C parameter set. Sections, labels and B-support flags are curated here.
"""
import json, re, sys

src = open(sys.argv[1]).read()
src = re.sub(r'//[^\n]*', '', src)
d = json.loads(src)

# lists rendered by formatter functions in virus.js rather than stored
NUMERIC = {'unsignedZero', 'unsignedOne', 'signed', 'pan', 'oscShape', 'envSustainTime', 'bpm', 'arpSwing',
           'filterKeytrackBase', 'ascii', 'oscWave', 'lfoShape', 'osc3Mode', 'version', 'bank'}

SECTIONS = [
    ('osc1', 'Oscillator 1'), ('osc2', 'Oscillator 2'), ('osc3', 'Oscillator 3'), ('mix', 'Mixer'),
    ('filter1', 'Filter 1'), ('filter2', 'Filter 2'), ('filters', 'Filter Common'), ('fenv', 'Filter Envelope'),
    ('aenv', 'Amp Envelope'), ('lfo1', 'LFO 1'), ('lfo2', 'LFO 2'), ('lfo3', 'LFO 3'), ('matrix', 'Mod Matrix'),
    ('velo', 'Velocity'), ('common', 'Common'), ('unison', 'Unison'), ('arp', 'Arpeggiator'), ('chorus', 'Chorus'),
    ('delay', 'Delay / Reverb'), ('phaser', 'Phaser'), ('dist', 'Distortion'), ('eq', 'EQ'), ('bass', 'Analog Boost'),
    ('input', 'Input / Vocoder'), ('softknob', 'Soft Knobs'), ('patch', 'Patch')]

# (page, index) -> (section, label)
CUR = {}
def s(page, idxs, sec):
    for i in idxs: CUR[(page, i)] = sec

A, B = 112, 113
s(A, [17, 18, 19, 20, 21], 'osc1')
s(A, [22, 23, 24, 25, 26, 27, 28, 29, 30, 31], 'osc2'); s(B, [34], 'osc2')
s(B, [41, 42, 43, 44], 'osc3')
s(A, [33, 34, 35, 36, 37, 38, 39], 'mix'); s(B, [35], 'mix')
s(A, [40, 42, 44, 46, 51], 'filter1'); s(B, [30], 'filter1')
s(A, [41, 43, 45, 47, 52], 'filter2'); s(B, [31, 32], 'filter2')
s(A, [48, 49, 53], 'filters'); s(B, [33, 122], 'filters')
s(A, [54, 55, 56, 57, 58], 'fenv')
s(A, [59, 60, 61, 62, 63], 'aenv')
s(A, list(range(67, 79)), 'lfo1'); s(B, [18, 79, 80], 'lfo1')
s(A, list(range(79, 91)), 'lfo2'); s(B, [19, 81, 82], 'lfo2')
s(B, [7, 8, 9, 10, 11, 12, 13, 21], 'lfo3')
s(B, list(range(64, 79)) + list(range(103, 112)), 'matrix')
s(B, [47, 48, 49, 50, 54, 55, 56, 57, 60, 61], 'velo')
s(A, [5, 10, 91, 93, 94], 'common'); s(B, [25, 26, 27, 28, 58, 36], 'common')
s(A, [97, 98, 99, 100], 'unison')
s(B, [1, 2, 3, 4, 5, 6, 17, 16], 'arp')
s(A, list(range(105, 111)), 'chorus')
s(A, list(range(112, 120)), 'delay'); s(B, [20], 'delay')
s(B, list(range(84, 91)), 'phaser')
s(B, [100, 101], 'dist')
s(B, [45, 46, 92, 93, 94, 95, 96], 'eq')
s(B, [97, 98], 'bass')
s(A, [101, 102], 'input'); s(B, [38, 39, 99], 'input')
s(B, [51, 52, 62, 63], 'softknob')
s(B, [123, 124], 'patch')

LABEL = {
    'Osc1 Shape': 'Shape', 'Osc1 Pulsewidth': 'Pulse Width', 'Osc1 Wave Select': 'Wave', 'Osc1 Semitone': 'Semitone',
    'Osc1 Keyfollow': 'Keyfollow', 'Osc2 Shape': 'Shape', 'Osc2 Pulsewidth': 'Pulse Width', 'Osc2 Wave Select': 'Wave',
    'Osc2 Semitone': 'Semitone', 'Osc2 Detune': 'Detune', 'Osc2 FM Amount': 'FM Amount', 'Osc2 Sync': 'Sync',
    'Osc2 Filt Env Amt': 'Filt Env > Pitch', 'FM Filt Env Amt': 'Filt Env > FM', 'Osc2 Keyfollow': 'Keyfollow',
    'Osc FM Mode': 'FM Mode', 'Osc3 Mode': 'Mode', 'Osc3 Volume': 'Volume', 'Osc3 Semitone': 'Semitone',
    'Osc3 Detune': 'Detune', 'Osc Balance': 'Osc Balance', 'Suboscillator Volume': 'Sub Volume',
    'Suboscillator Shape': 'Sub Shape', 'Osc Mainvolume': 'Osc Volume', 'Noise Volume': 'Noise', 'Ringmodulator Volume': 'Ring Mod',
    'Noise Color': 'Noise Color', 'Osc Init Phase': 'Init Phase',
    'Cutoff': 'Cutoff', 'Filter1 Resonance': 'Resonance', 'Filter1 Env Amt': 'Env Amount', 'Filter1 Keyfollow': 'Keyfollow',
    'Filter1 Mode': 'Mode', 'Filter1 Env Polarity': 'Env Polarity', 'Cutoff2': 'Cutoff 2', 'Filter2 Resonance': 'Resonance',
    'Filter2 Env Amt': 'Env Amount', 'Filter2 Keyfollow': 'Keyfollow', 'Filter2 Mode': 'Mode',
    'Filter2 Env Polarity': 'Env Polarity', 'Filter2 Cutoff Link': 'Cutoff Link', 'Filter Balance': 'Balance',
    'Saturation Curve': 'Saturation', 'Filter Routing': 'Routing', 'Filter Keytrack Base': 'Keytrack Base',
    'Filter Select': 'Panel Select',
    'Filter Env Attack': 'Attack', 'Filter Env Decay': 'Decay', 'Filter Env Sustain': 'Sustain',
    'Filter Env Sustain Time': 'Sus. Slope', 'Filter Env Release': 'Release', 'Amp Env Attack': 'Attack',
    'Amp Env Decay': 'Decay', 'Amp Env Sustain': 'Sustain', 'Amp Env Sustain Time': 'Sus. Slope', 'Amp Env Release': 'Release',
    'Lfo1 Rate': 'Rate', 'Lfo1 Shape': 'Shape', 'Lfo1 Env Mode': 'Env Mode', 'Lfo1 Mode': 'Mode', 'Lfo1 Symmetry': 'Contour',
    'Lfo1 Keyfollow': 'Keyfollow', 'Lfo1 Keytrigger': 'Trig Phase', 'Osc1 Lfo1 Amount': '> Osc1', 'Osc2 Lfo1 Amount': '> Osc2',
    'PW Lfo1 Amount': '> PW', 'Reso Lfo1 Amount': '> Reso', 'FiltGain Lfo1 Amount': '> Filt Gain', 'Lfo1 Clock': 'Clock',
    'LFO1 Assign Dest': 'Assign Dest', 'LFO1 Assign Amount': 'Assign Amt',
    'Lfo2 Rate': 'Rate', 'Lfo2 Shape': 'Shape', 'Lfo2 Env Mode': 'Env Mode', 'Lfo2 Mode': 'Mode', 'Lfo2 Symmetry': 'Contour',
    'Lfo2 Keyfollow': 'Keyfollow', 'Lfo2 Keytrigger': 'Trig Phase', 'Shape Lfo2 Amount': '> Shape', 'FM Lfo2 Amount': '> FM',
    'Cutoff1 Lfo2 Amount': '> Cutoff 1', 'Cutoff2 Lfo2 Amount': '> Cutoff 2', 'Pan Lfo2 Amount': '> Pan', 'Lfo2 Clock': 'Clock',
    'LFO2 Assign Dest': 'Assign Dest', 'LFO2 Assign Amount': 'Assign Amt',
    'Lfo3 Rate': 'Rate', 'Lfo3 Shape': 'Shape', 'Lfo3 Mode': 'Mode', 'Lfo3 Keyfollow': 'Keyfollow',
    'Lfo3 Destination': 'Destination', 'Osc Lfo3 Amount': 'Amount', 'Lfo3 Fade-In Time': 'Fade In', 'Lfo3 Clock': 'Clock',
    'Portamento Time': 'Portamento', 'Panorama': 'Panorama', 'Patch Volume': 'Patch Volume', 'Transpose': 'Transpose',
    'Key Mode': 'Key Mode', 'Control Smooth Mode': 'Smooth Mode', 'Bender Range Up': 'Bend Up', 'Bender Range Down': 'Bend Down',
    'Bender Scale': 'Bend Scale', 'Second Output Balance': '2nd Out Bal', 'Punch Intensity': 'Punch',
    'Unison Mode': 'Voices', 'Unison Detune': 'Detune', 'Unison Pan Spread': 'Pan Spread', 'Unison Lfo Phase': 'LFO Phase',
    'Arp Mode': 'Mode', 'Arp Pattern Selct': 'Pattern', 'Arp Octave Range': 'Octaves', 'Arp Hold Enable': 'Hold',
    'Arp Note Length': 'Note Length', 'Arp Swing': 'Swing', 'Arp Clock': 'Clock', 'Clock Tempo': 'Tempo',
    'Chorus Mix': 'Mix', 'Chorus Rate': 'Rate', 'Chorus Depth': 'Depth', 'Chorus Delay': 'Delay', 'Chorus Feedback': 'Feedback',
    'Chorus Lfo Shape': 'LFO Shape', 'Delay/Reverb Mode': 'Mode', 'Effect Send': 'Send', 'Delay Time': 'Time / Predelay',
    'Delay Feedback': 'Feedback', 'Dly Rate / Rev Decay': 'Rate / Decay', 'Dly Depth ': 'Depth / Size',
    'Delay Lfo Shape': 'LFO Shape / Damping', 'Delay Color': 'Color', 'Delay Clock': 'Clock',
    'Phaser Mode': 'Stages', 'Phaser Mix': 'Mix', 'Phaser Rate': 'Rate', 'Phaser Depth': 'Depth',
    'Phaser Frequency': 'Frequency', 'Phaser Feedback': 'Feedback', 'Phaser Spread': 'Spread',
    'Distortion Curve': 'Curve', 'Distortion Intensity': 'Intensity', 'LowEQ Frequency': 'Low Freq', 'HighEQ Frequency': 'High Freq',
    'MidEQ Gain': 'Mid Gain', 'MidEQ Frequency': 'Mid Freq', 'MidEQ Q-Factor': 'Mid Q', 'LowEQ Gain': 'Low Gain',
    'HighEQ Gain': 'High Gain', 'Bass Intensity': 'Intensity', 'Bass Tune': 'Tune', 'Input Mode': 'Input Mode',
    'Input Select': 'Input Select', 'Input Follower Mode': 'Env Follower', 'Vocoder Mode': 'Vocoder', 'Input Ringmodulator': 'Input Ring Mod',
    'Osc1 Shape Velocity': 'Osc1 Shape', 'Osc2 Shape Velocity': 'Osc2 Shape', 'PulseWidth Velocity': 'Pulse Width',
    'Fm Amount Velocity': 'FM Amount', 'Flt1 EnvAmt Velocity': 'Filt1 Env', 'Flt2 EnvAmt Velocity': 'Filt2 Env',
    'Resonance1 Velocity': 'Reso 1', 'Resonance2 Velocity': 'Reso 2', 'Amp Velocity': 'Amp', 'Panorama Velocity': 'Panorama',
    'Soft Knob1 ShortName': 'Knob 1 Name', 'Soft Knob2 ShortName': 'Knob 2 Name', 'Soft Knob-1 Single': 'Knob 1 Dest',
    'Soft Knob-2 Single': 'Knob 2 Dest', 'Category1': 'Category 1', 'Category2': 'Category 2',
}
for n in range(1, 7):
    pass

def label(name):
    if name in LABEL: return LABEL[name]
    m = re.match(r'Assign ?(\d) ?(Source|Destination|Amount)(\d)?', name)
    if m:
        k = {'Source': 'Src', 'Destination': 'Dst', 'Amount': 'Amt'}[m.group(2)]
        return 'Slot %s %s%s' % (m.group(1), k, (' ' + m.group(3)) if m.group(3) else '')
    return name

pages = {112: 'A', 113: 'B', 114: 'C'}
params = []
seen = set()
for x in d['parameterdescriptions']:
    page, idx, name = x['page'], x['index'], x['name']
    if page not in (112, 113) or x.get('version'):
        continue
    if (page, idx) in seen:
        continue
    seen.add((page, idx))
    sec = CUR.get((page, idx))
    if not sec:
        continue
    tt = x.get('toText', 'unsignedZero')
    p = {'id': name.strip(), 'page': pages[page], 'idx': idx, 'sec': sec, 'label': label(name),
         'min': x.get('min', 0), 'max': x.get('max', 127), 'fmt': tt}
    if x.get('isBipolar'): p['bip'] = 1
    if x.get('isBool'): p['bool'] = 1
    if x.get('isDiscrete') or x.get('isBool') or (tt not in NUMERIC): p['disc'] = 1
    if 'default' in x: p['def'] = x['default']
    params.append(p)

lists = {k: v for k, v in d['valuelists'].items() if k not in NUMERIC}

# Page C (multi / global) parameters, for the multi editor
pagec = []
for x in d['parameterdescriptions']:
    if x['page'] == 114 and 'Undefined' not in x['name'] and not x['name'].startswith('MultiName'):
        pagec.append({'id': x['name'], 'idx': x['index'], 'min': x.get('min', 0), 'max': x.get('max', 127),
                      'fmt': x.get('toText', 'unsignedZero'), 'cls': x.get('class', '')})

out = sys.stdout
out.write('// GENERATED by tools/gen_data.py from gearmulator parameterDescriptions_C.json (GPL-3.0). Do not edit by hand.\n')
out.write('(function (root) {\n')
out.write('const SECTIONS = %s;\n' % json.dumps(SECTIONS))
out.write('const PARAMS = [\n')
for p in params:
    out.write('  %s,\n' % json.dumps(p, separators=(',', ':')))
out.write('];\n')
out.write('const PAGE_C = [\n')
for p in pagec:
    out.write('  %s,\n' % json.dumps(p, separators=(',', ':')))
out.write('];\n')
out.write('const LISTS = %s;\n' % json.dumps(lists, separators=(',', ':')))
out.write("const data = { SECTIONS, PARAMS, PAGE_C, LISTS };\n")
out.write("if (typeof module !== 'undefined' && module.exports) module.exports = data; else root.VirusData = data;\n")
out.write('})(typeof globalThis !== \"undefined\" ? globalThis : this);\n')
