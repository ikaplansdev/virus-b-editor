// Headless validation harness: boots a Virus A/B/C ROM in gearmulator's virusLib::Device and
// executes a line based script read from stdin.
//   S <hex>          send SysEx
//   M <hex>          send short MIDI message
//   R <frames> [f]   render audio, print RMS, optionally write interleaved float32 stereo to file
//   E <text>         echo marker
// Every MIDI event the device emits is printed as "O <hex>".
#include "virusLib/device.h"
#include "virusLib/deviceModel.h"
#include "synthLib/device.h"

#include <cmath>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <iterator>
#include <sstream>

static std::vector<uint8_t> parseHex(std::istream& _s)
{
	std::vector<uint8_t> r;
	std::string tok;
	while(_s >> tok)
		r.push_back(static_cast<uint8_t>(std::stoul(tok, nullptr, 16)));
	return r;
}

static void printEvents(const std::vector<synthLib::SMidiEvent>& _evs)
{
	for(const auto& e : _evs)
	{
		std::printf("O");
		if(!e.sysex.empty())
			for(auto b : e.sysex) std::printf(" %02x", b);
		else
			std::printf(" %02x %02x %02x", e.a, e.b, e.c);
		std::printf("\n");
	}
	std::fflush(stdout);
}

int main(int _argc, char* _argv[])
{
	if(_argc < 2) { std::cerr << "usage: vbHarness rom.bin < script\n"; return 1; }
	std::ifstream f(_argv[1], std::ios::binary);
	std::vector<uint8_t> rom((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());

	synthLib::DeviceCreateParams p;
	p.romData = rom;
	p.romName = _argv[1];
	p.customData = static_cast<uint32_t>(virusLib::DeviceModel::ABC);
	p.preferredSamplerate = 0;
	p.hostSamplerate = 0;

	virusLib::Device dev(p);
	if(!dev.isValid()) { std::cerr << "invalid ROM\n"; return 2; }
	std::printf("I samplerate %f\n", dev.getSamplerate());

	constexpr size_t block = 64;
	std::vector<float> outBuf[12];
	for(auto& b : outBuf) b.assign(block, 0.0f);
	std::vector<float> inBuf(block, 0.0f);
	synthLib::TAudioInputs ins{inBuf.data(), inBuf.data(), inBuf.data(), inBuf.data()};
	synthLib::TAudioOutputs outs{};
	for(size_t i=0; i<12; ++i) outs[i] = outBuf[i].data();

	std::vector<synthLib::SMidiEvent> pending, midiOut;

	auto runBlock = [&]()
	{
		dev.process(ins, outs, block, pending, midiOut);
		pending.clear();
		printEvents(midiOut);
		midiOut.clear();
	};

	std::string line;
	while(std::getline(std::cin, line))
	{
		if(line.empty() || line[0] == '#') continue;
		std::istringstream ss(line);
		std::string cmd; ss >> cmd;
		if(cmd == "S")
		{
			synthLib::SMidiEvent ev(synthLib::MidiEventSource::Host);
			const auto hx = parseHex(ss);
			ev.sysex.assign(hx.begin(), hx.end());
			pending.push_back(ev);
			runBlock();
		}
		else if(cmd == "M")
		{
			auto b = parseHex(ss);
			b.resize(3, 0);
			pending.emplace_back(synthLib::MidiEventSource::Host, b[0], b[1], b[2]);
		}
		else if(cmd == "R")
		{
			size_t frames = 0; std::string file;
			ss >> frames >> file;
			std::vector<float> inter;
			double sL=0, sR=0, peak=0;
			size_t done = 0;
			while(done < frames)
			{
				runBlock();
				for(size_t i=0; i<block; ++i)
				{
					const float l = outBuf[0][i], r = outBuf[1][i];
					sL += l*l; sR += r*r;
					peak = std::max(peak, (double)std::max(std::fabs(l), std::fabs(r)));
					if(!file.empty()) { inter.push_back(l); inter.push_back(r); }
				}
				done += block;
			}
			if(!file.empty())
			{
				std::ofstream o(file, std::ios::binary);
				o.write(reinterpret_cast<const char*>(inter.data()), inter.size()*sizeof(float));
			}
			std::printf("A %.6f %.6f %.6f\n", std::sqrt(sL/done), std::sqrt(sR/done), peak);
			std::fflush(stdout);
		}
		else if(cmd == "E")
		{
			std::string rest; std::getline(ss, rest);
			std::printf("E%s\n", rest.c_str());
			std::fflush(stdout);
		}
	}
	return 0;
}
