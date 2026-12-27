"""Records the radio script with Piper (LibriTTS-R voices, CC BY 4.0) and packs it for the game.
usage: python tools/voices.py path/to/en_US-libritts_r-medium.onnx
Writes public/voices.bin (MP3 clips back to back) and src/game/voices.json ({line: [[offset, bytes, seconds], ...]})."""
import json, subprocess, sys, wave, io, pathlib, tempfile
from piper import PiperVoice, SynthesisConfig
root = pathlib.Path(__file__).resolve().parent.parent
lines = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{LINES}} from '{root}/src/game/lines.js'; console.log(JSON.stringify(LINES))"]))
voice = PiperVoice.load(sys.argv[1])
#            speaker id, pace, extra filter
CREW = {'FCO': (132, 0.98, ''), 'SEN': (22, 0.95, ''), 'NAV': (126, 0.97, ''), 'PIL': (36, 1.0, ''), 'GND': (32, 0.86, ',acrusher=bits=7:mode=log:mix=0.35')}
blob, index = b'', {}
for key, items in lines.items():
    index[key] = []
    for who, text in items:
        sid, pace, extra = CREW[who]; buf = io.BytesIO()
        with wave.open(buf, 'wb') as w: voice.synthesize_wav(text, w, SynthesisConfig(speaker_id=sid, length_scale=pace, noise_scale=0.55, noise_w_scale=0.6))
        with wave.open(io.BytesIO(buf.getvalue())) as w: sec = w.getnframes() / w.getframerate()
        # comms chain: narrow band, squash, grit, a touch of hiss under the words
        fx = f"[0:a]highpass=f=380:p=2,highpass=f=300,lowpass=f=2900:p=2,acompressor=threshold=-26dB:ratio=9:attack=3:release=60:makeup=8,volume=2.2,asoftclip=type=tanh{extra},lowpass=f=3300[v];anoisesrc=d={sec:.2f}:c=white:a=0.02,bandpass=f=1900:w=2200[n];[v][n]amix=inputs=2:normalize=0,volume=0.75"
        mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'wav', '-i', '-', '-filter_complex', fx, '-ac', '1', '-ar', '22050', '-b:a', '32k', '-write_xing', '0', '-map_metadata', '-1', '-f', 'mp3', '-'], input=buf.getvalue(), stdout=subprocess.PIPE, check=True).stdout
        index[key].append([len(blob), len(mp3), round(sec, 2)]); blob += mp3
(root / 'public/voices.bin').write_bytes(blob); (root / 'src/game/voices.json').write_text(json.dumps(index, separators=(',', ':')))
print(len(blob) // 1024, 'KB', sum(c[2] for v in index.values() for c in v), 'seconds')
