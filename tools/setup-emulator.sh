#!/usr/bin/env bash
# Builds the validation harness: gearmulator's virusLib + tools/vbHarness (a headless Virus A/B/C driven by stdin).
#   tools/setup-emulator.sh [work-dir]      -> prints the harness path
# Needs git, cmake, a C++17 compiler. No JUCE/plugin build. Takes a few minutes.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${1:-$HERE/../.emu}"
mkdir -p "$WORK"; WORK="$(cd "$WORK" && pwd)"
GM="$WORK/gearmulator"
if [ ! -d "$GM/.git" ]; then
  git clone --depth 1 https://github.com/dsp56300/gearmulator.git "$GM"
fi
cd "$GM"
git submodule update --init --depth 1 source/cpu/dsp56300 source/cpu/mc68k source/3rdparty/cpp-terminal \
  source/3rdparty/freetype source/3rdparty/lunasvg source/3rdparty/RmlUi source/3rdparty/portmidi-latest
(cd source/cpu/dsp56300 && git submodule update --init --depth 1 source/asmjit)
(cd source/3rdparty/lunasvg && git submodule update --init --depth 1)
mkdir -p source/axel/vbHarness
cp "$HERE/vbHarness/CMakeLists.txt" "$HERE/vbHarness/vbHarness.cpp" source/axel/vbHarness/
grep -q vbHarness source/axel/CMakeLists.txt || \
  sed -i.bak 's/\tadd_subdirectory(virusArpTest)/\tadd_subdirectory(virusArpTest)\n\tadd_subdirectory(vbHarness)/' source/axel/CMakeLists.txt
OFF=""
for s in OSTIRUS VAVRA XENIA NODALRED2X JE8086 88EMU SXX330 OL3S CANDYVERB DIGISPACE JADE; do OFF="$OFF -Dgearmulator_SYNTH_$s=OFF"; done
cmake . -B temp/vbharness -DCMAKE_BUILD_TYPE=Release -Dgearmulator_BUILD_JUCEPLUGIN=OFF -Dgearmulator_COMPONENT_DSPBRIDGE=OFF $OFF >/dev/null
cmake --build temp/vbharness --target vbHarness -j "$(nproc 2>/dev/null || echo 4)" >/dev/null
echo "$GM/temp/vbharness/source/axel/vbHarness/vbHarness"
