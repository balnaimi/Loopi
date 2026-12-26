#!/usr/bin/env python3
"""Generate original, deterministic audio fixtures for tests and demos."""
from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

SR = 44100
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "e2e" / "fixtures"


def write_wav(path: Path, left: list[float], right: list[float]) -> None:
    frames = bytearray()
    for l, r in zip(left, right):
        frames += struct.pack("<hh", int(max(-1, min(1, l)) * 32767), int(max(-1, min(1, r)) * 32767))
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(bytes(frames))


def add_sample(buf: list[float], index: int, value: float) -> None:
    if 0 <= index < len(buf):
        buf[index] += value


def make_kick(duration: float, amp: float = 1.0) -> list[float]:
    n = int(duration * SR)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 48 + 105 * math.exp(-t * 28)
        phase += 2 * math.pi * freq / SR
        env = math.exp(-t * 13) * min(1.0, t / 0.002)
        out[i] = math.sin(phase) * env * amp
    return out


def make_noise(duration: float, decay: float, amp: float, rng: random.Random, tone: float = 0.0) -> list[float]:
    n = int(duration * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        env = math.exp(-t * decay) * min(1.0, t / 0.001)
        value = rng.uniform(-1, 1) * 0.55 + math.sin(2 * math.pi * tone * t) * 0.45 if tone else rng.uniform(-1, 1)
        out[i] = value * env * amp
    return out


def mix_into(left: list[float], right: list[float], start_s: float, samples: list[float], pan: float = 0.5) -> None:
    start = int(round(start_s * SR))
    for i, sample in enumerate(samples):
        index = start + i
        if index >= len(left):
            break
        add_sample(left, index, sample * math.cos(pan * math.pi / 2) * 1.25)
        add_sample(right, index, sample * math.sin(pan * math.pi / 2) * 1.25)


def drums_120() -> None:
    bpm = 120.0
    beat = 60.0 / bpm
    bars = 4
    duration = bars * 4 * beat
    left = [0.0] * int(duration * SR)
    right = [0.0] * int(duration * SR)
    rng = random.Random(120)
    kick = make_kick(0.32)
    snare = make_noise(0.22, 34, 0.8, rng, 185.0)
    hat = make_noise(0.06, 110, 0.32, rng)
    open_hat = make_noise(0.14, 45, 0.3, rng)
    for beat_index in range(int(duration / beat)):
        t = beat_index * beat
        mix_into(left, right, t, kick, 0.5)
        if beat_index % 2 == 1:
            mix_into(left, right, t, snare, 0.56)
        for subdivision in range(2):
            tt = t + subdivision * beat / 2
            mix_into(left, right, tt, open_hat if subdivision == 1 and beat_index % 4 == 3 else hat, 0.32)
    # A simple offbeat bass line to make the loop feel musical.
    for bar in range(bars):
        for beat_in_bar, freq in [(0, 55.0), (1.5, 82.41), (2, 55.0), (3, 73.42)]:
            t = bar * 4 * beat + beat_in_bar * beat
            n = int(0.38 * SR)
            for i in range(n):
                tt = i / SR
                value = math.sin(2 * math.pi * freq * tt) * math.exp(-tt * 7) * 0.18
                value += math.sin(2 * math.pi * freq * 2 * tt) * math.exp(-tt * 10) * 0.05
                add_sample(left, int(t * SR) + i, value)
                add_sample(right, int(t * SR) + i, value)
    write_wav(OUT / "drums_120bpm_4bars.wav", left, right)


def percussion_100() -> None:
    bpm = 100.0
    beat = 60.0 / bpm
    duration = 4 * 4 * beat
    left = [0.0] * int(duration * SR)
    right = [0.0] * int(duration * SR)
    rng = random.Random(100)
    tone = make_noise(0.2, 28, 0.6, rng, 240.0)
    shaker = make_noise(0.045, 140, 0.28, rng)
    low = make_kick(0.26, 0.75)
    for beat_index in range(int(duration / beat)):
        t = beat_index * beat
        if beat_index % 2 == 0:
            mix_into(left, right, t, low, 0.48)
        mix_into(left, right, t, tone, 0.38 if beat_index % 2 else 0.64)
        for sixteenth in range(1, 4):
            mix_into(left, right, t + sixteenth * beat / 4, shaker, 0.25 + 0.1 * (sixteenth / 4))
    write_wav(OUT / "percussion_100bpm_4bars.wav", left, right)


def melody_120() -> None:
    bpm = 120.0
    beat = 60.0 / bpm
    duration = 2 * 4 * beat
    left = [0.0] * int(duration * SR)
    right = [0.0] * int(duration * SR)
    notes = [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 329.63,
             261.63, 329.63, 392.0, 523.25, 493.88, 392.0, 329.63, 293.66]
    step = beat / 2
    for index, freq in enumerate(notes):
        t = index * step
        n = int(0.34 * SR)
        for i in range(n):
            tt = i / SR
            env = math.exp(-tt * 7.5) * min(1.0, tt / 0.005)
            tri = 2 / math.pi * math.asin(math.sin(2 * math.pi * freq * tt))
            value = (tri * 0.55 + math.sin(2 * math.pi * freq * 2 * tt) * 0.15) * env * 0.3
            pan = 0.45 + 0.1 * math.sin(index)
            add_sample(left, int(t * SR) + i, value * math.cos(pan * math.pi / 2) * 1.2)
            add_sample(right, int(t * SR) + i, value * math.sin(pan * math.pi / 2) * 1.2)
    # Soft sustained pad.
    for i in range(len(left)):
        t = i / SR
        pad = (math.sin(2 * math.pi * 130.81 * t) + 0.5 * math.sin(2 * math.pi * 196.0 * t)) * 0.035
        left[i] += pad
        right[i] += pad * 0.9
    write_wav(OUT / "melody_120bpm_2bars.wav", left, right)


def break_90() -> None:
    bpm = 90.0
    beat = 60.0 / bpm
    duration = 4 * 4 * beat
    left = [0.0] * int(duration * SR)
    right = [0.0] * int(duration * SR)
    rng = random.Random(90)
    kick = make_kick(0.34, 0.95)
    snare = make_noise(0.24, 30, 0.78, rng, 170.0)
    hat = make_noise(0.05, 120, 0.27, rng)
    for bar in range(4):
        bar_start = bar * 4 * beat
        # kick pattern: 1, 2-and, 3
        for offset in [0, 1.5, 2]:
            mix_into(left, right, bar_start + offset * beat, kick, 0.5)
        for offset in [1, 3]:
            mix_into(left, right, bar_start + offset * beat, snare, 0.5)
        for eighth in range(8):
            mix_into(left, right, bar_start + eighth * beat / 2, hat, 0.28 + 0.06 * (eighth % 2))
    write_wav(OUT / "breakbeat_90bpm_4bars.wav", left, right)


def swing_120() -> None:
    """A straight click on the beat with a 62.5% swung eighth off-beat."""
    bpm = 120.0
    beat = 60.0 / bpm
    bars = 2
    duration = bars * 4 * beat
    left = [0.0] * int(duration * SR)
    right = [0.0] * int(duration * SR)
    for beat_index in range(bars * 4):
        for offset, amplitude, freq in [
            (0.0, 0.8, 1800.0),
            (0.625, 0.55, 1250.0),
        ]:
            start = (beat_index + offset) * beat
            n = int(0.035 * SR)
            for i in range(n):
                tt = i / SR
                env = math.exp(-tt * 95) * min(1.0, tt / 0.0006)
                value = math.sin(2 * math.pi * freq * tt) * env * amplitude
                add_sample(left, int(start * SR) + i, value)
                add_sample(right, int(start * SR) + i, value)
    write_wav(OUT / "swing_120bpm_2bars.wav", left, right)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    drums_120()
    percussion_100()
    melody_120()
    break_90()
    swing_120()
    print("Wrote fixtures to", OUT)


if __name__ == "__main__":
    main()
