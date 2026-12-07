"""Render the game's English dialogue with Kitten TTS 2 Nano on ONNX Runtime."""

import argparse
import csv
import json
import re
import wave
from pathlib import Path

import numpy as np
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "src/audio/dialogue.tsv"
SAMPLE_RATE = 24_000
VOICE_PRESETS = {
    "Pedestrian": ("martha", 1.02),
    "Police": ("otis", 0.96),
    "Player": ("danny", 0.98),
    "Medha": ("grace", 1.00),
}
PRONUNCIATION_OVERRIDES = {"pedestrian-brakes": {"use": "jˈuz"}, "medha-relay": {"to": "tə"}}


def dialogue_tokens(line, lexicon, vocabulary):
    text = line["text"].lower().replace("’", "'")
    overrides = PRONUNCIATION_OVERRIDES.get(line["id"], {})
    pieces = re.findall(r"[a-z]+(?:'[a-z]+)*|\S", text)
    try:
        phonemes = " ".join((overrides.get(piece) or lexicon[piece]) if piece[0].isalpha() else piece
                            for piece in pieces)
        phonemes = re.sub(r" ([,.!?;:])", r"\1", phonemes)
        # The model expects a start marker, phonemes, then its pause and stop markers.
        return [0, *(vocabulary[phoneme] for phoneme in phonemes), 10, 0]
    except KeyError as error:
        raise ValueError(f"No phoneme mapping for {error.args[0]!r} in {line['id']}") from error


def synthesize(session, tokens, voice, speed):
    style = voice[min(len(tokens) - 1, len(voice) - 1)]
    waveform, durations = session.run(None, {
        "input_ids": np.array([tokens], dtype=np.int64),
        "style": np.array([style], dtype=np.float32),
        "speed": np.array([speed], dtype=np.float32),
    })
    waveform = waveform.reshape(-1)
    durations = durations.reshape(-1)
    samples_per_frame = max(1, round(waveform.size / max(durations.sum(), 1)))
    end_pause = max(0, durations[-1] - 1) * samples_per_frame
    return waveform[:waveform.size - end_pause]


def prepare_audio(samples, sample_rate):
    samples = np.asarray(samples, dtype=np.float64).reshape(-1)
    if not samples.size or not np.isfinite(samples).all():
        raise ValueError("Speech synthesis returned no usable audio")
    samples = samples - samples.mean()
    peak = np.max(np.abs(samples))
    rms = np.sqrt(np.mean(samples ** 2))
    if rms < 1e-5:
        raise ValueError("Speech synthesis returned silence")

    # Aim for consistent speech levels with 1 dB of peak headroom.
    samples *= min(10 ** (-18 / 20) / rms, 10 ** (-1 / 20) / peak)
    fade_frames = min(round(0.006 * sample_rate), samples.size // 2)
    if fade_frames:
        fade = np.linspace(0, 1, fade_frames)
        samples[:fade_frames] *= fade
        samples[-fade_frames:] *= fade[::-1]
    samples = np.pad(samples, (round(0.05 * sample_rate), round(0.10 * sample_rate)))
    return np.rint(samples * 32767).astype("<i2")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "public/assets/audio/dialogue")
    args = parser.parse_args()
    with MANIFEST.open(encoding="utf-8", newline="") as file:
        lines = list(csv.DictReader(file, delimiter="\t", quoting=csv.QUOTE_NONE))
    lexicon = json.loads((args.model_dir / "g2p/cmu_misaki_us.json").read_text(encoding="utf-8"))
    vocabulary = json.loads((args.model_dir / "vocab.json").read_text(encoding="utf-8"))
    ort.set_seed(42)
    session = ort.InferenceSession(
        str(args.model_dir / "kitten_tts_2_nano_en_int4.onnx"), providers=["CPUExecutionProvider"],
    )
    args.output.mkdir(parents=True, exist_ok=True)

    with np.load(args.model_dir / "voices_en.npz") as voices:
        for line in lines:
            voice, speed = VOICE_PRESETS[line["speaker"]]
            tokens = dialogue_tokens(line, lexicon, vocabulary)
            pcm = prepare_audio(synthesize(session, tokens, voices[voice], speed), SAMPLE_RATE)
            target = args.output / f"{line['id']}.wav"
            with wave.open(str(target), "wb") as audio:
                audio.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
                audio.writeframes(pcm.tobytes())
            print(f"{target.name}: {len(pcm) / SAMPLE_RATE:.2f}s ({voice}, {SAMPLE_RATE} Hz)")


if __name__ == "__main__":
    main()
