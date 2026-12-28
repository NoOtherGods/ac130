"""Cuts short, broken bits of speech out of the recorded takes. The game buries them in radio static; the captions carry the words.
usage: python tools/scraps.py TAKES_DIR
Writes src/game/scraps.bin (one MP3) and src/game/scraps.json ({speaker: [[start, seconds], ...]})."""
import json, pathlib, random, subprocess, sys, tempfile
import numpy as np, soundfile as sf
root = pathlib.Path(__file__).resolve().parent.parent; takes = pathlib.Path(sys.argv[1]); SR = 24000; random.seed(4)
lines = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{LINES}} from '{root}/src/game/lines.js'; console.log(JSON.stringify(LINES))"]))
pool = {}
for key, items in lines.items():
    for i, (who, _) in enumerate(items):
        if (takes / f'{key}_{i}.wav').exists(): pool.setdefault(who, []).append(takes / f'{key}_{i}.wav')
out, index, t = [np.zeros(int(SR * 0.2))], {}, 0.2
for who, files in pool.items():
    index[who] = []; files = files[:]; random.shuffle(files); n = 14 if who == 'GND' else 8
    for k in range(n):
        f = files[k % len(files)]; sec = random.uniform(0.2, 0.42); shift = random.choice([-1, 1]) * random.randint(70, 170)
        # a set tuned slightly off the station, overdriven, and cut in and out
        fx = f'loudnorm=I=-16:TP=-1.5,aresample={SR},highpass=f=480:p=2,lowpass=f=2300:p=2,afreqshift=shift={shift},volume=3,asoftclip=type=tanh,tremolo=f={random.randint(9, 17)}:d=0.7,highpass=f=420,lowpass=f=2500'
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-af', fx, '-ac', '1', '-ar', str(SR), w.name], check=True); a, _ = sf.read(w.name)
        m = int(sec * SR); e = np.convolve(a * a, np.ones(m) / m, 'valid'); good = np.flatnonzero(e > np.percentile(e, 60)); s = int(random.choice(list(good))); c = a[s:s + m].copy()
        ramp = int(SR * 0.012); c[:ramp] *= np.linspace(0, 1, ramp); c[-ramp:] *= np.linspace(1, 0, ramp); c *= 0.16 / (np.sqrt((c * c).mean()) + 1e-6); c = np.tanh(c * 1.4) / 1.4
        index[who].append([round(t, 3), round(sec, 3)]); out += [c, np.zeros(int(SR * 0.1))]; t += len(c) / SR + int(SR * 0.1) / SR
with tempfile.NamedTemporaryFile(suffix='.wav') as w:
    sf.write(w.name, np.concatenate(out), SR); (root / 'src/game/scraps.bin').write_bytes(subprocess.run(['ffmpeg', '-v', 'error', '-i', w.name, '-b:a', '40k', '-map_metadata', '-1', '-f', 'mp3', '-'], stdout=subprocess.PIPE, check=True).stdout)
(root / 'src/game/scraps.json').write_text(json.dumps(index, separators=(',', ':'))); print((root / 'src/game/scraps.bin').stat().st_size // 1024, 'KB', round(t, 1), 'seconds', {k: len(v) for k, v in index.items()})
