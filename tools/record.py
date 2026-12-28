"""Performs the radio script with Chatterbox Turbo (MIT). Each crew member's timbre comes from a short
synthetic blend of Kokoro (Apache 2.0) voices, so no real person's voice is copied. Several takes per line are
checked with speech recognition and the best is kept.
usage: python tools/record.py MODELS_DIR TAKES_DIR WORKER WORKERS     (then tools/voices.py packs the winners)
MODELS_DIR holds cb/ (chatterbox-turbo-ONNX) and k/ (Kokoro-82M-v1.0-ONNX)."""
import json, pathlib, re, subprocess, sys, zlib, difflib
import numpy as np, onnxruntime as ort, librosa, soundfile as sf
from transformers import AutoTokenizer
M, OUT, W, NW = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
root = pathlib.Path(__file__).resolve().parent.parent; OUT.mkdir(exist_ok=True)
lines = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{LINES}} from '{root}/src/game/lines.js'; console.log(JSON.stringify(LINES))"]))
so = ort.SessionOptions(); so.intra_op_num_threads = 2
S = {n: ort.InferenceSession(str(M / f'cb/onnx/{n}.onnx'), so) for n in ['speech_encoder', 'embed_tokens', 'language_model', 'conditional_decoder']}
tok = AutoTokenizer.from_pretrained(str(M / 'cb')); SR = 24000; cond = {}
def voice(who):
    if who not in cond:
        a, _ = librosa.load(OUT / f'ref_{who}.wav', sr=SR); cond[who] = S['speech_encoder'].run(None, {'audio_values': a[None].astype(np.float32)})
    return cond[who]
def say(who, text, seed, temp):
    rng = np.random.default_rng(seed); ce, pt, se, sfe = voice(who); lm = S['language_model']; ids = tok(text, return_tensors='np')['input_ids'].astype(np.int64)
    past = {i.name: np.zeros([1, 16, 0, 64], np.float32) for i in lm.get_inputs() if 'past_key_values' in i.name}; gen = [6561]
    for i in range(420):
        e = S['embed_tokens'].run(None, {'input_ids': ids})[0]
        if i == 0: e = np.concatenate((ce, e), 1); n = e.shape[1]; mask = np.ones((1, n), np.int64); pos = np.arange(n, dtype=np.int64)[None]
        lo, *pr = lm.run(None, dict(inputs_embeds=e, attention_mask=mask, position_ids=pos, **past)); x = lo[0, -1].astype(np.float64); g = np.unique(gen); x[g] = np.where(x[g] < 0, x[g] * 1.2, x[g] / 1.2)
        x = x / temp; o = np.argsort(-x)[:400]; p = np.exp(x[o] - x[o[0]]); p /= p.sum(); k = int((np.cumsum(p) < 0.95).sum()) + 1; t = int(rng.choice(o[:k], p=p[:k] / p[:k].sum())); gen.append(t)
        if t == 6562: break
        ids = np.array([[t]], np.int64); mask = np.ones((1, mask.shape[1] + 1), np.int64); pos = pos[:, -1:] + 1; past = dict(zip(past, pr))
    sp = np.concatenate([pt, np.array([gen[1:-1] + [4299] * 3], np.int64)], 1)
    return S['conditional_decoder'].run(None, dict(speech_tokens=sp, speaker_embeddings=se, speaker_features=sfe))[0].squeeze()
from faster_whisper import WhisperModel
asr = WhisperModel('tiny.en', device='cpu', compute_type='int8', cpu_threads=2); norm = lambda s: re.sub(r"[^a-z0-9 ]", '', s.lower().replace("'em", 'them').replace('okay', 'ok').replace('one', '1').replace('two', '2')).split()
if __name__ == '__main__':
    jobs = [(k, i, *l) for k, v in lines.items() for i, l in enumerate(v)]
    for k, i, who, text in jobs[W::NW]:
        f = OUT / f'{k}_{i}.wav'
        if f.exists(): continue
        best = None; good = 0
        for take in range(6):
            w = say(who, text, zlib.crc32(f'v3{k}{i}{take}'.encode()), 1.0 if who == 'GND' else 0.9); w, _ = librosa.effects.trim(w, top_db=38); d = len(w) / SR; exp = 0.35 + len(text) * 0.055
            heard = ' '.join(s.text for s in asr.transcribe(librosa.resample(w, orig_sr=SR, target_sr=16000), language='en', beam_size=1)[0]); r = difflib.SequenceMatcher(None, norm(text), norm(heard)).ratio()
            f0 = librosa.yin(w, fmin=65, fmax=420, sr=SR); e = librosa.feature.rms(y=w)[0]; n = min(len(f0), len(e)); v = f0[:n][e[:n] > 0.25 * e.max()]; live = float(np.std(12 * np.log2(v / np.median(v)))) if len(v) > 4 else 0  # semitones of pitch movement; flat reads sound fake
            score = r - 0.25 * max(0, abs(d / exp - 1) - 0.35) + 0.06 * min(live, 4.5); good += r > 0.9
            if best is None or score > best[0]: best = (score, w, heard, d)
            if good >= 3: break
        sf.write(f, best[1], SR); print(f'{best[0]:.2f} {best[3]:.1f}s {k}_{i} {who} | {text} | {best[2].strip()}', flush=True)
