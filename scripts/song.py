"""Cuts a toy train's song out of a phone video into a loop the game can play forever.

    python3 scripts/song.py red    <video or audio file> [out.mp3]   (default: public/sounds/train-song.mp3)
    python3 scripts/song.py yellow <video or audio file> [out.mp3]   (default: public/sounds/yellow-song.mp3)

The red toy repeats itself exactly every `period` seconds (whistles, a bell,
chugging, a toot, then its tune three times), so one whole period, starting in
the quiet gap just before the whistles, loops without a seam. The yellow toy
plays once per push of its button: two toots, then a tune 16 beats long. The
toots go in front (`intro`), and the 16 beats after them are the loop. The motor's rumble (all
below the music) is cut off, the steady hiss is turned down, the loud and
quiet parts are evened out, and it's leveled to the same loudness as the
other clips (an average of -20 dB; the game plays it well under that).

An mp3 can carry a sliver of silence at either end, which would click on every
repeat. So the file holds a little extra of the loop at both ends (WRAP), and
the game loops between two points inside it (src/sfx.js, SONG).
"""
import os, subprocess, sys, tempfile
import numpy as np, scipy.io.wavfile as wavfile, scipy.signal as sg

# where each toy's loop starts and how long it is (s); how much of what comes before
# it to keep, played once; and quiet moments with just the motor and the room in them
TOYS = {
    'red': dict(start=0.86, period=19.017143, intro=0, quiet=[(11.27, 11.42), (15.27, 15.42), (19.05, 19.2)], out='train-song.mp3'),
    'yellow': dict(start=1.69, period=16 * 0.37125, intro=0.79, quiet=[(0.42, 0.86)], out='yellow-song.mp3'),
}
WRAP = 0.2
SEAM = 0.03          # crossfade where the loop meets itself (s)
SR = 44100

toy, src = TOYS[sys.argv[1]], sys.argv[2]
START, PERIOD, INTRO, QUIET = toy['start'], toy['period'], toy['intro'], toy['quiet']
out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), '../public/sounds', toy['out'])
tmp = tempfile.mkdtemp()
raw, wav = os.path.join(tmp, 'raw.wav'), os.path.join(tmp, 'loop.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-ar', str(SR), raw], check=True)
x = wavfile.read(raw)[1].astype(float) / 32768
x = sg.sosfiltfilt(sg.butter(5, [400, 7000], 'bandpass', fs=SR, output='sos'), x)

# turn the steady noise down: in each sliver of time and pitch, whatever is no
# louder than the gaps between notes drops by up to 14 dB, gently (smoothed, so
# it doesn't burble)
N, H = 2048, 512
f, t, Z = sg.stft(x, SR, nperseg=N, noverlap=N - H)
noise = np.median(np.concatenate([np.abs(Z[:, (t > a) & (t < b)]) for a, b in QUIET], axis=1), axis=1)
snr = np.abs(Z) ** 2 / (1e-12 + (1.6 * noise[:, None]) ** 2)
gain = np.maximum(10 ** (-14 / 20), snr / (1 + snr))
k = np.outer([0.25, 0.5, 0.25], [0.1, 0.2, 0.4, 0.2, 0.1])
gain = sg.convolve2d(gain, k, mode='same', boundary='symm')
x = sg.istft(Z * gain, SR, nperseg=N, noverlap=N - H)[1]

# one period, its end faded into the moment just before its start
a, n, m = int(START * SR), round(PERIOD * SR), int(SEAM * SR)
loop = x[a:a + n].copy()
w = 0.5 - 0.5 * np.cos(np.pi * np.arange(m) / m)
loop[-m:] = loop[-m:] * (1 - w) + x[a - m:a] * w

# even out loud and quiet: follow the loudness round the loop (so it joins up)
# and pull it two-thirds of the way to the average
win = int(0.6 * SR)
p = np.fft.irfft(np.fft.rfft(loop ** 2) * np.fft.rfft(np.r_[np.hanning(win), np.zeros(n - win)] / np.hanning(win).sum()), n)
lvl = np.sqrt(np.maximum(np.roll(p, -win // 2), 1e-9))
loop *= (np.sqrt(np.mean(loop ** 2)) / np.maximum(lvl, lvl.max() * 0.05)) ** 0.66
gain = 10 ** (-20 / 20) / np.sqrt(np.mean(loop ** 2))
round_off = lambda y: np.tanh(y / 0.85) * 0.85   # rounds off the odd peak
loop = round_off(loop * gain)

e = int(WRAP * SR)
if INTRO:  # played once, before the loop: made as loud as the loop, fading in from nothing
    lead = x[a - int(INTRO * SR):a].copy()
    lead = round_off(lead * 10 ** (-20 / 20) / np.sqrt(np.mean(lead ** 2)))
    lead[:m] *= w
else:
    lead = loop[-e:]
wavfile.write(wav, SR, (np.concatenate([lead, loop, loop[:e]]) * 32767).astype(np.int16))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-q:a', '4', out], check=True)
print(f'{out}: loops from {len(lead) / SR:.3f} to {len(lead) / SR + PERIOD:.6f} s, {os.path.getsize(out) // 1024} KB')
