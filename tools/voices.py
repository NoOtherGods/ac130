"""Packs the takes chosen by tools/record.py for the game, adding the radio sound.
usage: python tools/voices.py TAKES_DIR
Writes src/game/voices.bin (MP3 clips back to back) and src/game/voices.json ({line: [[offset, bytes, seconds], ...]})."""
import json, pathlib, re, subprocess, sys
root = pathlib.Path(__file__).resolve().parent.parent; takes = pathlib.Path(sys.argv[1])
lines = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{LINES}} from '{root}/src/game/lines.js'; console.log(JSON.stringify(LINES))"]))
# A narrow, slightly overdriven set with the noise riding along: how a voice over an engine sounds. The squad's hand radio is rougher than the plane's intercom.
CHAIN = {'crew': ('highpass=f=340:p=2,lowpass=f=3300:p=2,acompressor=threshold=-24dB:ratio=4:attack=5:release=90:makeup=3,equalizer=f=1800:t=q:w=1:g=4,volume=2.1,asoftclip=type=tanh', 0.013),
         'GND': ('highpass=f=460:p=2,lowpass=f=2800:p=2,acompressor=threshold=-28dB:ratio=7:attack=3:release=60:makeup=5,equalizer=f=1700:t=q:w=1:g=5,volume=3.2,asoftclip=type=atan', 0.03)}
blob, index = b'', {}
for key, items in lines.items():
    index[key] = []
    for i, (who, text) in enumerate(items):
        f = takes / f'{key}_{i}.wav'; sec = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])); fx, hiss = CHAIN['GND' if who == 'GND' else 'crew']
        graph = f"[0:a]loudnorm=I=-18:TP=-2:LRA=11,aresample=24000,{fx}[v];anoisesrc=d={sec:.2f}:c=pink:a={hiss},highpass=f=600,lowpass=f=3600,tremolo=f=11:d=0.35[n];[v][n]amix=inputs=2:normalize=0,alimiter=limit=0.85"
        mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-filter_complex', graph, '-ac', '1', '-ar', '24000', '-b:a', '48k', '-write_xing', '0', '-map_metadata', '-1', '-f', 'mp3', '-'], stdout=subprocess.PIPE, check=True).stdout
        index[key].append([len(blob), len(mp3), round(sec, 2)]); blob += mp3
(root / 'src/game/voices.bin').write_bytes(blob); (root / 'src/game/voices.json').write_text(json.dumps(index, separators=(',', ':')))
print(len(blob) // 1024, 'KB', round(sum(c[2] for v in index.values() for c in v)), 'seconds')
