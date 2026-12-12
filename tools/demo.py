"""Pulso • tema instrumental original em mi menor.

Execute python3 tools/demo.py com numpy, scipy e ffmpeg (libmp3lame).
Gera a gravação do zero, sem amostras ou bancos de instrumentos.
"""
from pathlib import Path
from subprocess import run

import numpy as np
from scipy.signal import butter, oaconvolve, sosfilt

SR, BPM = 48000, 112
BEAT = 60 / BPM
LENGTH = 36
rng = np.random.default_rng(2307)
tau = 2 * np.pi
sin, exp = np.sin, np.exp
out = Path(__file__).resolve().parents[1] / 'public' / 'pulso.mp3'


def time(seconds):
    return np.arange(round(seconds * SR)) / SR


def tone(note):
    return tau * 440 * 2 ** ((note - 69) / 12)


def filt(samples, cutoff, mode='lowpass'):
    return sosfilt(butter(2, cutoff, btype=mode, fs=SR, output='sos'), samples, axis=0)


def envelope(t, attack, release):
    return (1 - exp(-t / attack)) * (1 - exp((t - t[-1]) / release))


def put(bus, beat, samples, pan=0):
    start = round((.055 + beat * BEAT) * SR)
    length = min(len(bus) - start, len(samples))
    bus[start:start+length] += samples[:length, None] * np.sqrt([1 - pan, 1 + pan])


def mallet(note, length, color):
    # Ataque de vidro, cauda com a afinação de duas lâminas ligeiramente diferentes.
    t = time(length)
    phase = tone(note) * t + .06 * sin(tau * 5 * t) * (1 - exp(-3 * t))
    bend = color * (1.7 * exp(-38 * t) + .5 * exp(-7 * t)) * sin(phase * 2.007)
    body = sin(phase + bend) + .3 * sin(phase * .997 + bend)
    body += .19 * sin(phase * 2.001) + .13 * sin(phase * 3.97) * exp(-20 * t)
    return body * envelope(t, .003, .06) * exp(-3.6 * t / length)


def pad(note, length):
    t = time(length)
    phase = tone(note) * t
    drift = rng.uniform(0, tau)
    p = phase + .28 * sin(2 * t + drift) + drift
    chord = sin(p) + .46 * sin(2 * p) + .23 * sin(3 * p) + .11 * sin(4 * p)
    return chord * envelope(t, .19, .28) * (.83 + .17 * sin(4 * t + drift))


def bass(note, length):
    t = time(length * BEAT)
    p = tone(note) * t
    body = sin(p) + (.41 + .25 * exp(-8 * t)) * sin(2*p) + .17 * sin(3*p)
    return np.tanh(1.24 * body) * envelope(t, .014, .038) * exp(-.84 * t)


def kick():
    t = time(.56)
    phase = tau * (49 * t + 2.55 * (1 - exp(-39 * t)) + .36 * (1 - exp(-480 * t)))
    punch = np.tanh(1.7 * sin(phase) * exp(-8.2 * t))
    click = .19 * filt(rng.normal(size=t.size), 6100) * exp(-310 * t)
    return (punch + click) * envelope(t, .00065, .045)


def snare():
    t = time(.37)
    tap = .58 * sin(tau * (193 * t + .6 * (1 - exp(-110 * t)))) * exp(-27 * t)
    grains = filt(rng.normal(size=t.size), (820, 9400), 'bandpass')
    clap = sum(np.where(t >= d, exp(-195 * (t - d)), 0) for d in (.005, .014, .026))
    return (tap + grains * (.64 * exp(-15 * t) + .6 * clap)) * envelope(t, .001, .04)


def air(length, reverse=False):
    t = time(length)
    noise = filt(rng.normal(size=t.size), (6400, 14600), 'bandpass')
    noise += .09 * sum(sin(tau * f * t) for f in (7957, 9061, 11003, 12385))
    env = exp(4.5 * (t / length - 1)) if reverse else exp(-5 * t / length)
    return envelope(t, .0014, .018) * noise * env


def room(samples):
    # Campo difuso estéreo com pré-atraso de 22 ms e cauda de 2,7 s.
    t = time(2.7)
    ir = rng.normal(size=(t.size, 2)) * (exp(-2.7 * t) * (t > .022))[:, None]
    ir /= np.sqrt(np.sum(ir ** 2, axis=0))
    wet = oaconvolve(samples, ir, axes=0)[:len(samples)]
    return filt(wet, (340, 7100), 'bandpass')


def compose():
    drums, sub, cloud, lead, highs = np.zeros((5, SR * LENGTH, 2))
    duck = np.ones(len(drums))
    # Baixo, voicings abertos e melodias em notas MIDI, com posição em tempos.
    chords = [(28, [52, 59, 66, 67]), (36, [52, 60, 64, 71]),
              (31, [50, 59, 62, 69]), (38, [54, 57, 62, 64])]
    hook = [
        [(0, 71), (.75, 78), (1.5, 76), (2.75, 74), (3.5, 71)],
        [(.5, 67), (1.5, 71), (2, 74), (2.75, 76)],
        [(0, 71), (.75, 78), (1.5, 76), (2.75, 74), (3.5, 81)],
        [(.5, 78), (1.25, 74), (2, 69)],
    ]
    drum = kick()
    for bar, index in enumerate([0, 1, 2, 3, 0, 1, 2, 3, 1, 3, 0, 1, 2, 3, 1, 0]):
        at = 4 * bar
        root, keys = chords[index]
        full = bar in (4, 5, 6, 7, 10, 11, 12, 13)
        floating = bar in (8, 9)
        for n, note in enumerate(keys):
            for side in (-1, 1):
                put(cloud, at, .039 * pad(note + side * .068, 4.8 * BEAT), side * .79)
            if full:
                put(lead, at + n + .5, .045 * mallet(note + 12, .62, .8), (-1)**n * .56)
        melody = hook[index]
        if bar in (7, 9, 13):
            melody = [(.5, 78), (1.25, 81), (2, 78), (2.75, 74), (3.5, 71)]
        if bar == 15:
            melody = [(0, 76), (.75, 71), (1.5, 88)]
        for j, (beat, note) in enumerate(melody):
            length = 2.15 if floating or bar == 15 else 1.16
            volume = .135 * (1 - .1 * (j % 3)) * (.62 if floating or note > 85 else 1)
            put(lead, at + beat, volume * mallet(note, length, .79 if full else .56),
                .23 * sin(j + bar))
        if floating:
            continue
        hits = [0, 1, 2, 3] if full else [0, 1.5, 2.75]
        if bar in (3, 7, 13, 14):
            hits = [0, 1.5]
        if bar == 15:
            hits = [0]
        for beat in hits:
            put(drums, at + beat, .57 * drum)
            t = time(.36)
            start = round((.055 + (at + beat) * BEAT) * SR)
            duck[start:start+t.size] *= 1 - .86 * exp(-10 * t)
        groove = [(.25, .65), (1.3, .58), (2.25, .48), (2.8, .32), (3.45, .42)]
        if len(hits) < 3 or not full:
            groove = [(.12, 1.28), (1.68, 1.09)] if bar != 15 else [(.14, 2.9)]
        for beat, length in groove:
            put(sub, at + beat, .27 * bass(root + (12 if length < .4 else 0), length))
        if bar in (0, 15):
            continue
        for beat in ([1, 3] if full else [2]):
            put(highs, at + beat + .013, .33 * snare())
        for i in range(4):
            put(highs, at + i + .5, .111 * air(.27 if full else .13), .23)
            if full:
                put(highs, at + i + .775, .072 * air(.096), -.44)
    for pos in (16, 32, 40, 60):
        put(highs, pos - 2, .102 * air(2 * BEAT, True), -.3)
        put(highs, pos, .085 * air(1.36), .3)
    # Repetições em colcheia pontuada alternam de lado.
    echo = filt(lead, (420, 4900), 'bandpass')
    delay = round(.75 * BEAT * SR)
    for n in range(1, 5):
        pan = [.55, 1.3] if n % 2 else [1.3, .55]
        lead[n*delay:] += (.39 ** n) * echo[:-n*delay] * pan
    wet = room(lead * .47 + cloud * .61 + highs * .19)
    synth = sub + cloud + .45 * lead + wet
    master = drums + highs + .55 * lead + synth * duck[:, None]
    master = np.tanh(1.38 * filt(master, 25, 'highpass'))
    master[-2 * SR:] *= np.linspace(1, 0, 2 * SR)[:, None] ** 1.5
    return (.74 * master / np.max(np.abs(master))).astype('<f4')


if __name__ == '__main__':
    out.parent.mkdir(parents=True, exist_ok=True)
    run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR),
         '-ac', '2', '-i', '-', '-codec:a', 'libmp3lame', '-b:a', '192k',
         '-metadata', 'title=Pulso', str(out)], input=compose().tobytes(), check=True)
