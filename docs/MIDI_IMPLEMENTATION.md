# Access Virus B — MIDI implementation

Reference for the editor in this repository. Every statement here was checked against **gearmulator** running the
original **Virus B firmware (OS "VB_490T", am29f040b 4.9 flash image)**: its DSP56300 emulator executes the real DSP
code, its `virusLib::Microcontroller` reimplements the 80C535 front-panel/MIDI controller. Where the two layers behave
differently from what a manual would suggest, that is noted. Run `npm test` to re-check (see README).

Sources: gearmulator `source/axel/virusLib/microcontroller.cpp`, `microcontrollerTypes.h`, `romfile.cpp`,
`source/axel/osirusJucePlugin/parameterDescriptions_C.json` (GPL-3.0); measurements in `docs/VALIDATION.md`.

## 1. SysEx frame

```
F0 00 20 33 01 dd cc ... F7
   └─Access─┘ │  │  └ command
              │  └ device id: 00–0F (Global > Device ID 1–16), 10 = omni (every Virus answers)
              └ product 01 = Virus A/B/C/Rack/KB/Classic/Indigo
```

The Virus ignores messages for another device id unless the message uses 10 (omni) or its own id is set to omni.
Replies carry the device id of the request.

## 2. Commands

| cc | Message | Body after `cc` | Reply |
|---|---|---|---|
| 10 | Single dump | `bb pp` + 256 data + checksum | stored, or loaded into the edit buffer |
| 11 | Multi dump | `bb pp` + 256 data + checksum | stored, or loaded into the multi edit buffer |
| 30 | Request single | `bb pp` | single dump |
| 31 | Request multi | `bb pp` | multi dump |
| 32 | Request single bank | `bb` | 128 single dumps |
| 33 | Request multi bank | `bb` (01) | 128 multi dumps |
| 34 | Request arrangement | — | multi edit buffer + the 16 part singles + single edit buffer |
| 35 | Request global | — | one page C parameter message per global setting |
| 36 | Request total | — | globals, RAM A + B singles, multis |
| 37 | Request controller dump | `00 pp` | the edit buffer as CC (page A) and Poly Pressure (page B) messages |
| 70 | Parameter change page A | `pp ii vv` | — (echoed when the panel moves the parameter) |
| 71 | Parameter change page B | `pp ii vv` | — |
| 72 | Parameter change page C (multi/global) | `pp ii vv` | — |

**Bank `bb`:** 00 edit buffer, 01 RAM A, 02 RAM B, 03–08 ROM C–H (Virus B: six ROM banks of 128).
**Program/part `pp`:** 00–7F program in a bank; in the edit buffer 40 = single mode edit buffer, 00–0F = multi part 1–16.
In single mode the B also applies parameter changes addressed to part 00 to the single.

**Checksum:** `(dd + cc + bb + pp + data[0] + … + data[255]) & 7F`, i.e. the sum from the device id to the last data byte.
A single or multi dump is 267 bytes.

Example, request the single edit buffer: `F0 00 20 33 01 10 30 00 40 F7`.
Example, Cutoff (page A 40) = 100 on the single: `F0 00 20 33 01 10 70 40 28 64 F7`.

## 3. Real-time control

* **Page A** parameters double as MIDI Control Change numbers (CC number = page A index) on the global channel in
  single mode, or on the part's channel in multi mode. 87 page A parameters have a CC.
* **Page B** parameters are reachable as **Poly Pressure** (`An ii vv`, key = page B index) when Global >
  *MIDI Control High Page* (page C 95) is set to PolyPressure; otherwise only by SysEx. 97 page B parameters are mapped.
* Global > *MIDI Control Low Page* (page C 94) chooses whether page A is sent/received as CC or SysEx.
* Effects-section parameters A112–A119 and Clock Tempo (B16) have no controller and always need SysEx.
* The controller dump (37) emits exactly these two sets: 87 CC + 97 Poly Pressure messages.

## 4. Single patch (256 bytes)

Byte `n` is page A index `n` for 0–127 and page B index `n-128` for 128–255, so a dump byte, a parameter change and
a controller all share one number. Values are 0–127; "signed" parameters centre on 64.

| Byte | Hex | Page/index | Parameter | Range | Controller | Note |
|---|---|---|---|---|---|---|
| 0 | 0x00 | A 0 | Version | 0–5 A, 6 B, 7 C |  | B firmware rewrites it to 7 in the edit buffer |
| 1 | 0x01 | A 1 | Mod Wheel (controller state) |  |  |  |
| 2 | 0x02 | A 2 | Breath (controller state) |  |  |  |
| 3 | 0x03 | A 3 | Contr 3 (controller state) |  |  |  |
| 4 | 0x04 | A 4 | Foot (controller state) |  |  |  |
| 5 | 0x05 | A 5 | Portamento Time | 0–127 | CC 5 |  |
| 6 | 0x06 | A 6 | Data (controller state) |  |  |  |
| 7 | 0x07 | A 7 | Channel Volume (controller state) |  |  |  |
| 8 | 0x08 | A 8 | Balance (controller state) |  |  |  |
| 9 | 0x09 | A 9 | Contr 9 (controller state) |  |  |  |
| 10 | 0x0A | A 10 | Panorama | 0–127 (Left … Right) | CC 10 |  |
| 11 | 0x0B | A 11 | Expression (controller state) |  |  |  |
| 12 | 0x0C | A 12 | Contr 12 (controller state) |  |  |  |
| 13 | 0x0D | A 13 | Contr 13 (controller state) |  |  |  |
| 14 | 0x0E | A 14 | Contr 14 (controller state) |  |  |  |
| 15 | 0x0F | A 15 | Contr 15 (controller state) |  |  |  |
| 16 | 0x10 | A 16 | Contr 16 (controller state) |  |  |  |
| 17 | 0x11 | A 17 | Osc1 Shape | 0–127 (Wave … Pulse) | CC 17 |  |
| 18 | 0x12 | A 18 | Osc1 Pulsewidth | 0–127 | CC 18 |  |
| 19 | 0x13 | A 19 | Osc1 Wave Select | 0–63 (Sine … Wave 64) | CC 19 |  |
| 20 | 0x14 | A 20 | Osc1 Semitone | 16–112 (-48 … +48) | CC 20 |  |
| 21 | 0x15 | A 21 | Osc1 Keyfollow | 0–127 (-64 … +63) | CC 21 |  |
| 22 | 0x16 | A 22 | Osc2 Shape | 0–127 (Wave … Pulse) | CC 22 |  |
| 23 | 0x17 | A 23 | Osc2 Pulsewidth | 0–127 | CC 23 |  |
| 24 | 0x18 | A 24 | Osc2 Wave Select | 0–63 (Sine … Wave 64) | CC 24 |  |
| 25 | 0x19 | A 25 | Osc2 Semitone | 16–112 (-48 … +48) | CC 25 |  |
| 26 | 0x1A | A 26 | Osc2 Detune | 0–127 | CC 26 |  |
| 27 | 0x1B | A 27 | Osc2 FM Amount | 0–127 | CC 27 |  |
| 28 | 0x1C | A 28 | Osc2 Sync | 0–1 | CC 28 |  |
| 29 | 0x1D | A 29 | Osc2 Filt Env Amt | 0–127 (-64 … +63) | CC 29 |  |
| 30 | 0x1E | A 30 | FM Filt Env Amt | 0–127 (-64 … +63) | CC 30 |  |
| 31 | 0x1F | A 31 | Osc2 Keyfollow | 0–127 (-64 … +63) | CC 31 |  |
| 32 | 0x20 | A 32 | Bank Select (not stored) |  |  |  |
| 33 | 0x21 | A 33 | Osc Balance | 0–127 (-64 … +63) | CC 33 |  |
| 34 | 0x22 | A 34 | Suboscillator Volume | 0–127 | CC 34 |  |
| 35 | 0x23 | A 35 | Suboscillator Shape | 0–1 (Square … Triangle) | CC 35 |  |
| 36 | 0x24 | A 36 | Osc Mainvolume | 0–127 | CC 36 |  |
| 37 | 0x25 | A 37 | Noise Volume | 0–127 | CC 37 |  |
| 38 | 0x26 | A 38 | Ringmodulator Volume | 0–127 | CC 38 |  |
| 39 | 0x27 | A 39 | Noise Color | 0–127 (-64 … +63) | CC 39 |  |
| 40 | 0x28 | A 40 | Cutoff | 0–127 | CC 40 |  |
| 41 | 0x29 | A 41 | Cutoff2 | 0–127 | CC 41 |  |
| 42 | 0x2A | A 42 | Filter1 Resonance | 0–127 | CC 42 |  |
| 43 | 0x2B | A 43 | Filter2 Resonance | 0–127 | CC 43 |  |
| 44 | 0x2C | A 44 | Filter1 Env Amt | 0–127 | CC 44 |  |
| 45 | 0x2D | A 45 | Filter2 Env Amt | 0–127 | CC 45 |  |
| 46 | 0x2E | A 46 | Filter1 Keyfollow | 0–127 (-64 … +63) | CC 46 |  |
| 47 | 0x2F | A 47 | Filter2 Keyfollow | 0–127 (-64 … +63) | CC 47 |  |
| 48 | 0x30 | A 48 | Filter Balance | 0–127 (-64 … +63) | CC 48 |  |
| 49 | 0x31 | A 49 | Saturation Curve | 0–14 (Off … High+Flw) | CC 49 |  |
| 50 | 0x32 | A 50 | — |  |  |  |
| 51 | 0x33 | A 51 | Filter1 Mode | 0–7 (LowPass … Analog 4P) | CC 51 | B uses 0–3; higher values are C only |
| 52 | 0x34 | A 52 | Filter2 Mode | 0–3 (LowPass … BandStop) | CC 52 |  |
| 53 | 0x35 | A 53 | Filter Routing | 0–3 (Serial 4 … Split) | CC 53 |  |
| 54 | 0x36 | A 54 | Filter Env Attack | 0–127 | CC 54 |  |
| 55 | 0x37 | A 55 | Filter Env Decay | 0–127 | CC 55 |  |
| 56 | 0x38 | A 56 | Filter Env Sustain | 0–127 | CC 56 |  |
| 57 | 0x39 | A 57 | Filter Env Sustain Time | 0–127 (Infinite … Rise) | CC 57 |  |
| 58 | 0x3A | A 58 | Filter Env Release | 0–127 | CC 58 |  |
| 59 | 0x3B | A 59 | Amp Env Attack | 0–127 | CC 59 |  |
| 60 | 0x3C | A 60 | Amp Env Decay | 0–127 | CC 60 |  |
| 61 | 0x3D | A 61 | Amp Env Sustain | 0–127 | CC 61 |  |
| 62 | 0x3E | A 62 | Amp Env Sustain Time | 0–127 (Infinite … Rise) | CC 62 |  |
| 63 | 0x3F | A 63 | Amp Env Release | 0–127 | CC 63 |  |
| 64 | 0x40 | A 64 | Hold Pedal (controller state) |  |  |  |
| 65 | 0x41 | A 65 | Portamento Pedal (controller state) |  |  |  |
| 66 | 0x42 | A 66 | Sostenuto (controller state) |  |  |  |
| 67 | 0x43 | A 67 | Lfo1 Rate | 0–127 | CC 67 |  |
| 68 | 0x44 | A 68 | Lfo1 Shape | 0–67 (Sine … Wave 64) | CC 68 |  |
| 69 | 0x45 | A 69 | Lfo1 Env Mode | 0–1 | CC 69 |  |
| 70 | 0x46 | A 70 | Lfo1 Mode | 0–1 (Poly … Mono) | CC 70 |  |
| 71 | 0x47 | A 71 | Lfo1 Symmetry | 0–127 (-64 … +63) | CC 71 |  |
| 72 | 0x48 | A 72 | Lfo1 Keyfollow | 0–127 | CC 72 |  |
| 73 | 0x49 | A 73 | Lfo1 Keytrigger | 0–127 | CC 73 |  |
| 74 | 0x4A | A 74 | Osc1 Lfo1 Amount | 0–127 (-64 … +63) | CC 74 |  |
| 75 | 0x4B | A 75 | Osc2 Lfo1 Amount | 0–127 (-64 … +63) | CC 75 |  |
| 76 | 0x4C | A 76 | PW Lfo1 Amount | 0–127 (-64 … +63) | CC 76 |  |
| 77 | 0x4D | A 77 | Reso Lfo1 Amount | 0–127 (-64 … +63) | CC 77 |  |
| 78 | 0x4E | A 78 | FiltGain Lfo1 Amount | 0–127 (-64 … +63) | CC 78 |  |
| 79 | 0x4F | A 79 | Lfo2 Rate | 0–127 | CC 79 |  |
| 80 | 0x50 | A 80 | Lfo2 Shape | 0–67 (Sine … Wave 64) | CC 80 |  |
| 81 | 0x51 | A 81 | Lfo2 Env Mode | 0–1 | CC 81 |  |
| 82 | 0x52 | A 82 | Lfo2 Mode | 0–1 (Poly … Mono) | CC 82 |  |
| 83 | 0x53 | A 83 | Lfo2 Symmetry | 0–127 (-64 … +63) | CC 83 |  |
| 84 | 0x54 | A 84 | Lfo2 Keyfollow | 0–127 | CC 84 |  |
| 85 | 0x55 | A 85 | Lfo2 Keytrigger | 0–127 | CC 85 |  |
| 86 | 0x56 | A 86 | Shape Lfo2 Amount | 0–127 (-64 … +63) | CC 86 |  |
| 87 | 0x57 | A 87 | FM Lfo2 Amount | 0–127 (-64 … +63) | CC 87 |  |
| 88 | 0x58 | A 88 | Cutoff1 Lfo2 Amount | 0–127 (-64 … +63) | CC 88 |  |
| 89 | 0x59 | A 89 | Cutoff2 Lfo2 Amount | 0–127 (-64 … +63) | CC 89 |  |
| 90 | 0x5A | A 90 | Pan Lfo2 Amount | 0–127 (-64 … +63) | CC 90 |  |
| 91 | 0x5B | A 91 | Patch Volume | 0–127 | CC 91 |  |
| 92 | 0x5C | A 92 | — |  |  |  |
| 93 | 0x5D | A 93 | Transpose | 0–127 (-64 … +63) | CC 93 |  |
| 94 | 0x5E | A 94 | Key Mode | 0–5 (Poly … Hold) | CC 94 |  |
| 95 | 0x5F | A 95 | — |  |  |  |
| 96 | 0x60 | A 96 | — |  |  |  |
| 97 | 0x61 | A 97 | Unison Mode | 0–15 (Off … 16) | CC 97 |  |
| 98 | 0x62 | A 98 | Unison Detune | 0–127 | CC 98 |  |
| 99 | 0x63 | A 99 | Unison Pan Spread | 0–127 | CC 99 |  |
| 100 | 0x64 | A 100 | Unison Lfo Phase | 0–127 (-64 … +63) | CC 100 |  |
| 101 | 0x65 | A 101 | Input Mode | 0–3 (Off … To Effects) | CC 101 |  |
| 102 | 0x66 | A 102 | Input Select | 0–8 (IN L … AUX 2 R) | CC 102 |  |
| 103 | 0x67 | A 103 | — |  |  |  |
| 104 | 0x68 | A 104 | — |  |  |  |
| 105 | 0x69 | A 105 | Chorus Mix | 0–127 | CC 105 |  |
| 106 | 0x6A | A 106 | Chorus Rate | 0–127 | CC 106 |  |
| 107 | 0x6B | A 107 | Chorus Depth | 0–127 | CC 107 |  |
| 108 | 0x6C | A 108 | Chorus Delay | 0–127 | CC 108 |  |
| 109 | 0x6D | A 109 | Chorus Feedback | 0–127 (-64 … +63) | CC 109 |  |
| 110 | 0x6E | A 110 | Chorus Lfo Shape | 0–67 (Sine … Wave 64) | CC 110 |  |
| 111 | 0x6F | A 111 | — |  |  |  |
| 112 | 0x70 | A 112 | Delay/Reverb Mode | 0–26 (Off … Pattern X+Y) | SysEx only | B uses 0–25; higher values are C only |
| 113 | 0x71 | A 113 | Effect Send | 0–127 | SysEx only |  |
| 114 | 0x72 | A 114 | Delay Time | 0–127 | SysEx only |  |
| 115 | 0x73 | A 115 | Delay Feedback | 0–127 | SysEx only |  |
| 116 | 0x74 | A 116 | Dly Rate / Rev Decay | 0–127 | SysEx only |  |
| 117 | 0x75 | A 117 | Dly Depth | 0–127 | SysEx only |  |
| 118 | 0x76 | A 118 | Delay Lfo Shape | 0–5 (Sine … S&G) | SysEx only |  |
| 119 | 0x77 | A 119 | Delay Color | 0–127 (-64 … +63) | SysEx only |  |
| 120 | 0x78 | A 120 | — |  |  |  |
| 121 | 0x79 | A 121 | — |  |  |  |
| 122 | 0x7A | A 122 | Keyb Local (global) |  |  |  |
| 123 | 0x7B | A 123 | All Notes Off |  |  |  |
| 124 | 0x7C | A 124 | — |  |  |  |
| 125 | 0x7D | A 125 | — |  |  |  |
| 126 | 0x7E | A 126 | — |  |  |  |
| 127 | 0x7F | A 127 | — |  |  |  |
| 128 | 0x80 | B 0 | — |  |  |  |
| 129 | 0x81 | B 1 | Arp Mode | 0–6 (Off … Chord) | PolyPr 1 |  |
| 130 | 0x82 | B 2 | Arp Pattern Selct | 0–63 (1 … 64) | PolyPr 2 |  |
| 131 | 0x83 | B 3 | Arp Octave Range | 0–3 (1 … 4) | PolyPr 3 |  |
| 132 | 0x84 | B 4 | Arp Hold Enable | 0–1 | PolyPr 4 |  |
| 133 | 0x85 | B 5 | Arp Note Length | 0–127 (-64 … +63) | PolyPr 5 |  |
| 134 | 0x86 | B 6 | Arp Swing | 0–127 (50% … 74%) | PolyPr 6 | Virus C only: inert on B |
| 135 | 0x87 | B 7 | Lfo3 Rate | 0–127 | PolyPr 7 |  |
| 136 | 0x88 | B 8 | Lfo3 Shape | 0–67 (Sine … Wave 64) | PolyPr 8 |  |
| 137 | 0x89 | B 9 | Lfo3 Mode | 0–1 (Poly … Mono) | PolyPr 9 |  |
| 138 | 0x8A | B 10 | Lfo3 Keyfollow | 0–127 | PolyPr 10 |  |
| 139 | 0x8B | B 11 | Lfo3 Destination | 0–5 (Osc1 … PW2) | PolyPr 11 |  |
| 140 | 0x8C | B 12 | Osc Lfo3 Amount | 0–127 | PolyPr 12 |  |
| 141 | 0x8D | B 13 | Lfo3 Fade-In Time | 0–127 | PolyPr 13 |  |
| 142 | 0x8E | B 14 | — |  |  |  |
| 143 | 0x8F | B 15 | — |  |  |  |
| 144 | 0x90 | B 16 | Clock Tempo | 0–127 (63 BPM … 190 BPM) | SysEx only | In single mode the tempo also lives in the multi edit buffer |
| 145 | 0x91 | B 17 | Arp Clock | 0–17 (Off … 1/2) | PolyPr 17 |  |
| 146 | 0x92 | B 18 | Lfo1 Clock | 0–21 (Off … 16/1) | PolyPr 18 |  |
| 147 | 0x93 | B 19 | Lfo2 Clock | 0–21 (Off … 16/1) | PolyPr 19 |  |
| 148 | 0x94 | B 20 | Delay Clock | 0–16 (Off … 3/4) | SysEx only |  |
| 149 | 0x95 | B 21 | Lfo3 Clock | 0–21 (Off … 16/1) | PolyPr 21 |  |
| 150 | 0x96 | B 22 | — |  |  |  |
| 151 | 0x97 | B 23 | — |  |  |  |
| 152 | 0x98 | B 24 | — |  |  |  |
| 153 | 0x99 | B 25 | Control Smooth Mode | 0–3 (Off … Note) | PolyPr 25 |  |
| 154 | 0x9A | B 26 | Bender Range Up | 0–127 (-64 … +63) | PolyPr 26 |  |
| 155 | 0x9B | B 27 | Bender Range Down | 0–127 (-64 … +63) | PolyPr 27 |  |
| 156 | 0x9C | B 28 | Bender Scale | 0–1 (Linear … Exponential) | PolyPr 28 |  |
| 157 | 0x9D | B 29 | — |  |  |  |
| 158 | 0x9E | B 30 | Filter1 Env Polarity | 0–1 (Negative … Positive) | PolyPr 30 |  |
| 159 | 0x9F | B 31 | Filter2 Env Polarity | 0–1 (Negative … Positive) | PolyPr 31 |  |
| 160 | 0xA0 | B 32 | Filter2 Cutoff Link | 0–1 | PolyPr 32 |  |
| 161 | 0xA1 | B 33 | Filter Keytrack Base | 0–127 (C-2 … G8) | PolyPr 33 |  |
| 162 | 0xA2 | B 34 | Osc FM Mode | 0–12 (Pos-Tri … Aux2 R) | PolyPr 34 |  |
| 163 | 0xA3 | B 35 | Osc Init Phase | 0–127 | PolyPr 35 |  |
| 164 | 0xA4 | B 36 | Punch Intensity | 0–127 | PolyPr 36 |  |
| 165 | 0xA5 | B 37 | — |  |  |  |
| 166 | 0xA6 | B 38 | Input Follower Mode | 0–9 (Off … Aux2 R) | PolyPr 38 |  |
| 167 | 0xA7 | B 39 | Vocoder Mode | 0–12 (Off … Aux2 R) | PolyPr 39 |  |
| 168 | 0xA8 | B 40 | — |  |  |  |
| 169 | 0xA9 | B 41 | Osc3 Mode | 0–67 (Off … Wave 64) | PolyPr 41 |  |
| 170 | 0xAA | B 42 | Osc3 Volume | 0–127 | PolyPr 42 |  |
| 171 | 0xAB | B 43 | Osc3 Semitone | 16–112 (-48 … +48) | PolyPr 43 |  |
| 172 | 0xAC | B 44 | Osc3 Detune | 0–127 | PolyPr 44 |  |
| 173 | 0xAD | B 45 | LowEQ Frequency | 0–127 | PolyPr 45 | Virus C only: inert on B |
| 174 | 0xAE | B 46 | HighEQ Frequency | 0–127 | PolyPr 46 | Virus C only: inert on B |
| 175 | 0xAF | B 47 | Osc1 Shape Velocity | 0–127 (-64 … +63) | PolyPr 47 |  |
| 176 | 0xB0 | B 48 | Osc2 Shape Velocity | 0–127 (-64 … +63) | PolyPr 48 |  |
| 177 | 0xB1 | B 49 | PulseWidth Velocity | 0–127 (-64 … +63) | PolyPr 49 |  |
| 178 | 0xB2 | B 50 | Fm Amount Velocity | 0–127 (-64 … +63) | PolyPr 50 |  |
| 179 | 0xB3 | B 51 | Soft Knob1 ShortName | 0–71 (~Para … Width) | SysEx only |  |
| 180 | 0xB4 | B 52 | Soft Knob2 ShortName | 0–71 (~Para … Width) | SysEx only |  |
| 181 | 0xB5 | B 53 | — |  |  |  |
| 182 | 0xB6 | B 54 | Flt1 EnvAmt Velocity | 0–127 (-64 … +63) | PolyPr 54 |  |
| 183 | 0xB7 | B 55 | Flt2 EnvAmt Velocity | 0–127 (-64 … +63) | PolyPr 55 |  |
| 184 | 0xB8 | B 56 | Resonance1 Velocity | 0–127 (-64 … +63) | PolyPr 56 |  |
| 185 | 0xB9 | B 57 | Resonance2 Velocity | 0–127 (-64 … +63) | PolyPr 57 |  |
| 186 | 0xBA | B 58 | Second Output Balance | 0–127 | PolyPr 58 |  |
| 187 | 0xBB | B 59 | — |  |  |  |
| 188 | 0xBC | B 60 | Amp Velocity | 0–127 (-64 … +63) | PolyPr 60 |  |
| 189 | 0xBD | B 61 | Panorama Velocity | 0–127 (-64 … +63) | PolyPr 61 |  |
| 190 | 0xBE | B 62 | Soft Knob-1 Single | 0–117 (Off … Assign6Amt) | PolyPr 62 |  |
| 191 | 0xBF | B 63 | Soft Knob-2 Single | 0–117 (Off … Assign6Amt) | PolyPr 63 |  |
| 192 | 0xC0 | B 64 | Assign1 Source | 0–27 (Off … Random) | PolyPr 64 |  |
| 193 | 0xC1 | B 65 | Assign1 Destination | 0–122 (Off … Assign6Amt) | PolyPr 65 |  |
| 194 | 0xC2 | B 66 | Assign1 Amount | 0–127 (-64 … +63) | PolyPr 66 |  |
| 195 | 0xC3 | B 67 | Assign2 Source | 0–27 (Off … Random) | PolyPr 67 |  |
| 196 | 0xC4 | B 68 | Assign2 Destination1 | 0–122 (Off … Assign6Amt) | PolyPr 68 |  |
| 197 | 0xC5 | B 69 | Assign2 Amount1 | 0–127 (-64 … +63) | PolyPr 69 |  |
| 198 | 0xC6 | B 70 | Assign2 Destination2 | 0–122 (Off … Assign6Amt) | PolyPr 70 |  |
| 199 | 0xC7 | B 71 | Assign2 Amount2 | 0–127 (-64 … +63) | PolyPr 71 |  |
| 200 | 0xC8 | B 72 | Assign3 Source | 0–27 (Off … Random) | PolyPr 72 |  |
| 201 | 0xC9 | B 73 | Assign3 Destination1 | 0–122 (Off … Assign6Amt) | PolyPr 73 |  |
| 202 | 0xCA | B 74 | Assign3 Amount1 | 0–127 (-64 … +63) | PolyPr 74 |  |
| 203 | 0xCB | B 75 | Assign3 Destination2 | 0–122 (Off … Assign6Amt) | PolyPr 75 |  |
| 204 | 0xCC | B 76 | Assign3 Amount2 | 0–127 (-64 … +63) | PolyPr 76 |  |
| 205 | 0xCD | B 77 | Assign3 Destination3 | 0–122 (Off … Assign6Amt) | PolyPr 77 |  |
| 206 | 0xCE | B 78 | Assign3 Amount3 | 0–127 (-64 … +63) | PolyPr 78 |  |
| 207 | 0xCF | B 79 | LFO1 Assign Dest | 0–122 (Off … Assign6Amt) | PolyPr 79 |  |
| 208 | 0xD0 | B 80 | LFO1 Assign Amount | 0–127 (-64 … +63) | PolyPr 80 |  |
| 209 | 0xD1 | B 81 | LFO2 Assign Dest | 0–122 (Off … Assign6Amt) | PolyPr 81 |  |
| 210 | 0xD2 | B 82 | LFO2 Assign Amount | 0–127 (-64 … +63) | PolyPr 82 |  |
| 211 | 0xD3 | B 83 | — |  |  |  |
| 212 | 0xD4 | B 84 | Phaser Mode | 0–6 (Off … 6 Stages) | PolyPr 84 |  |
| 213 | 0xD5 | B 85 | Phaser Mix | 0–127 | PolyPr 85 |  |
| 214 | 0xD6 | B 86 | Phaser Rate | 0–127 | PolyPr 86 |  |
| 215 | 0xD7 | B 87 | Phaser Depth | 0–127 | PolyPr 87 |  |
| 216 | 0xD8 | B 88 | Phaser Frequency | 0–127 | PolyPr 88 |  |
| 217 | 0xD9 | B 89 | Phaser Feedback | 0–127 (-64 … +63) | PolyPr 89 |  |
| 218 | 0xDA | B 90 | Phaser Spread | 0–127 | PolyPr 90 |  |
| 219 | 0xDB | B 91 | — |  |  |  |
| 220 | 0xDC | B 92 | MidEQ Gain | 0–127 | PolyPr 92 | Virus C only: inert on B |
| 221 | 0xDD | B 93 | MidEQ Frequency | 0–127 | PolyPr 93 | Virus C only: inert on B |
| 222 | 0xDE | B 94 | MidEQ Q-Factor | 0–127 | PolyPr 94 | Virus C only: inert on B |
| 223 | 0xDF | B 95 | LowEQ Gain | 0–127 | PolyPr 95 | Virus C only: inert on B |
| 224 | 0xE0 | B 96 | HighEQ Gain | 0–127 | PolyPr 96 | Virus C only: inert on B |
| 225 | 0xE1 | B 97 | Bass Intensity | 0–127 | PolyPr 97 |  |
| 226 | 0xE2 | B 98 | Bass Tune | 0–127 | PolyPr 98 |  |
| 227 | 0xE3 | B 99 | Input Ringmodulator | 0–127 | PolyPr 99 |  |
| 228 | 0xE4 | B 100 | Distortion Curve | 0–11 (Off … HighPass) | PolyPr 100 |  |
| 229 | 0xE5 | B 101 | Distortion Intensity | 0–127 | PolyPr 101 |  |
| 230 | 0xE6 | B 102 | — |  |  |  |
| 231 | 0xE7 | B 103 | Assign 4 Source | 0–27 (Off … Random) | PolyPr 103 | Virus C only: inert on B |
| 232 | 0xE8 | B 104 | Assign 4 Destination | 0–122 (Off … Assign6Amt) | PolyPr 104 | Virus C only: inert on B |
| 233 | 0xE9 | B 105 | Assign 4 Amount | 0–127 (-64 … +63) | PolyPr 105 | Virus C only: inert on B |
| 234 | 0xEA | B 106 | Assign 5 Source | 0–27 (Off … Random) | PolyPr 106 | Virus C only: inert on B |
| 235 | 0xEB | B 107 | Assign 5 Destination | 0–122 (Off … Assign6Amt) | PolyPr 107 | Virus C only: inert on B |
| 236 | 0xEC | B 108 | Assign 5 Amount | 0–127 (-64 … +63) | PolyPr 108 | Virus C only: inert on B |
| 237 | 0xED | B 109 | Assign 6 Source | 0–27 (Off … Random) | PolyPr 109 | Virus C only: inert on B |
| 238 | 0xEE | B 110 | Assign 6 Destination | 0–122 (Off … Assign6Amt) | PolyPr 110 | Virus C only: inert on B |
| 239 | 0xEF | B 111 | Assign 6 Amount | 0–127 (-64 … +63) | PolyPr 111 | Virus C only: inert on B |
| 240 | 0xF0 | B 112 | Name char 1 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 241 | 0xF1 | B 113 | Name char 2 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 242 | 0xF2 | B 114 | Name char 3 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 243 | 0xF3 | B 115 | Name char 4 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 244 | 0xF4 | B 116 | Name char 5 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 245 | 0xF5 | B 117 | Name char 6 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 246 | 0xF6 | B 118 | Name char 7 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 247 | 0xF7 | B 119 | Name char 8 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 248 | 0xF8 | B 120 | Name char 9 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 249 | 0xF9 | B 121 | Name char 10 | ASCII 32–127 | SysEx (71 .. 70+n) |  |
| 250 | 0xFA | B 122 | Filter Select | 0–2 (Filter 1 … Filter 1+2) | SysEx only |  |
| 251 | 0xFB | B 123 | Category1 | 0–16 (-- … Favourite 3) | PolyPr 123 |  |
| 252 | 0xFC | B 124 | Category2 | 0–16 (-- … Favourite 3) | PolyPr 124 |  |
| 253 | 0xFD | B 125 | — |  |  |  |
| 254 | 0xFE | B 126 | — |  |  |  |
| 255 | 0xFF | B 127 | — |  |  |  |

## 5. Multi (256 bytes)

| Bytes | Content |
|---|---|
| 0–3 | unused / version |
| 4–13 | Multi name, 10 ASCII characters |
| 15 | Clock tempo (value + 63 = BPM) |
| 16 | Delay/Reverb mode |
| 17 | Delay time |
| 18 | Delay feedback |
| 19 | Delay rate / reverb decay |
| 20 | Delay depth / reverb size |
| 21 | Delay LFO shape / reverb damping |
| 22 | Delay output select |
| 23 | Delay clock |
| 24 | Delay color |
| 32–47 | Part 1–16 bank |
| 48–63 | Part 1–16 program |
| 64–79 | Part 1–16 MIDI channel |
| 80–95 | Part low key |
| 96–111 | Part high key |
| 112–127 | Part transpose (64 = 0) |
| 128–143 | Part detune (64 = 0) |
| 144–159 | Part volume (64 = 0 dB) |
| 160–175 | Part initial MIDI volume |
| 176–191 | Part output select |
| 192–207 | Part effect send |
| 240–255 | Part flags: bit0 enable, bit1 MIDI volume enable, bit2 hold pedal, bit3 keyb to MIDI, bit5 note steal priority high, bit6 program change enable |

## 6. Page C — multi and global parameters

Sent as `F0 00 20 33 01 dd 72 pp ii vv F7` (`pp` = part for part parameters, 00 otherwise).

| Index | Hex | Parameter | Range | Scope |
|---|---|---|---|---|
| 22 | 0x16 | Delay Output Select | 0–14 | multi |
| 31 | 0x1F | Part Bank Select | 0–29 | multi / part |
| 32 | 0x20 | Part Bank Change | 0–29 | multi / part |
| 33 | 0x21 | Part Program Change | 0–127 | multi / part |
| 34 | 0x22 | Part Midi Channel | 0–15 | multi / part |
| 35 | 0x23 | Part Low Key | 0–127 | multi / part |
| 36 | 0x24 | Part High Key | 0–127 | multi / part |
| 37 | 0x25 | Part Transpose | 0–127 | multi / part |
| 38 | 0x26 | Part Detune | 0–127 | multi / part |
| 39 | 0x27 | Part Volume | 0–127 | multi / part |
| 40 | 0x28 | Part Midi Volume Init | 0–127 | multi / part |
| 41 | 0x29 | Part Output Select | 0–14 | multi / part |
| 45 | 0x2D | Second Output Select | 0–15 | global |
| 63 | 0x3F | Keyb Transpose Buttons | 0–1 | global |
| 64 | 0x40 | Global Keyb Local | 0–1 | global |
| 65 | 0x41 | Keyb Mode | 0–1 | global |
| 66 | 0x42 | Keyb Transpose | 0–127 | global |
| 67 | 0x43 | Keyb ModWheel Contr | 0–127 | global |
| 68 | 0x44 | Keyb Pedal 1 Contr | 0–127 | global |
| 69 | 0x45 | Keyb Pedal 2 Contr | 0–127 | global |
| 70 | 0x46 | Keyb Pressure Sens | 0–127 | global |
| 72 | 0x48 | Part Enable | 0–1 | multi / part |
| 73 | 0x49 | Part Midi Volume Enable | 0–1 | multi / part |
| 74 | 0x4A | Part Hold Pedal Enable | 0–1 | multi / part |
| 75 | 0x4B | Keyb To Midi | 0–1 | multi / part |
| 76 | 0x4C | Pure Tuning | 0–127 | multi / part |
| 77 | 0x4D | Note Steal Priority | 0–1 | multi / part |
| 78 | 0x4E | Part Prog Change Enable | 0–1 | multi / part |
| 85 | 0x55 | Glob Prog Change Enable | 0–1 | global |
| 86 | 0x56 | MultiProg Change Enable | 0–1 | global |
| 87 | 0x57 | Glob Midi Volume Enable | 0–1 | global |
| 90 | 0x5A | Input Thru Level | 0–127 | global |
| 91 | 0x5B | Input Boost | 0–127 | global |
| 92 | 0x5C | Master Tune | 0–127 | global |
| 93 | 0x5D | Device ID | 0–16 | global |
| 94 | 0x5E | Midi Control Low Page | 0–1 | global |
| 95 | 0x5F | Midi Control High Page | 0–1 | global |
| 96 | 0x60 | Midi Arpeggiator Send | 0–1 | global |
| 97 | 0x61 | Knob Display | 0–3 | global |
| 98 | 0x62 | Midi Dump Tx | 0–4 | global |
| 99 | 0x63 | Midi Dump Rx | 0–4 | global |
| 105 | 0x69 | Multi Program Change | 0–127 | global |
| 106 | 0x6A | Midi Clock Rx | 0–3 | global |
| 110 | 0x6E | Soft Knob-1 Mode | 0–2 | global |
| 111 | 0x6F | Soft Knob-2 Mode | 0–2 | global |
| 112 | 0x70 | Soft Knob-1 Global | 0–2 | global |
| 113 | 0x71 | Soft Knob-2 Global | 0–2 | global |
| 114 | 0x72 | Soft Knob-1 Midi | 0–127 | global |
| 115 | 0x73 | Soft Knob-2 Midi | 0–127 | global |
| 116 | 0x74 | Expert Mode | 0–2 | global |
| 117 | 0x75 | Knob Mode | 0–2 | global |
| 118 | 0x76 | Memory Protect | 0–1 | global |
| 120 | 0x78 | Soft Thru | 0–1 | global |
| 121 | 0x79 | Panel Destination | 0–2 | global |
| 122 | 0x7A | Play Mode | 0–2 | global |
| 123 | 0x7B | Part Number | 0–127 | global |
| 124 | 0x7C | Midi Channel | 0–15 | global |
| 125 | 0x7D | Led Mode | 0–2 | global |
| 126 | 0x7E | LCD Contrast | 0–127 | global |
| 127 | 0x7F | Master Volume | 0–127 | global |

## 7. Virus B versus Virus C parameters

The single format is shared by A, B and C; the B leaves some fields unused. Measured by rendering a note in the
emulator with each parameter at two values (bit-identical output = no effect):

* **No effect on a B:** B6 Arp Swing, B45 LowEQ Frequency, B46 HighEQ Frequency, B92 MidEQ Gain, B93 MidEQ Frequency, B94 MidEQ Q-Factor, B95 LowEQ Gain, B96 HighEQ Gain, B103 Assign 4 Source, B104 Assign 4 Destination, B105 Assign 4 Amount, B106 Assign 5 Source, B107 Assign 5 Destination, B108 Assign 5 Amount, B109 Assign 6 Source, B110 Assign 6 Destination, B111 Assign 6 Amount.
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
  bank, six banks in the B 4.9 image, each name at offset 240–249). The OS version string follows `(C)ACCESS [date][`.
