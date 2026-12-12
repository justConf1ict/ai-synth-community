"""Measure the first second of each factory recording, where mic cancellation is most audible."""

import json
from pathlib import Path

import numpy as np
import soundfile as sf


def check_bank():
    root = Path(__file__).resolve().parents[1] / "public" / "upright"
    zones = json.loads((root / "bank.json").read_text("utf-8"))
    assert len(zones) == 47
    fold_losses = []
    for zone in zones:
        name = zone["file"]
        wave, rate = sf.read(root / name, always_2d=True)
        assert rate == 32000 and wave.shape[1] == 2 and rate < len(wave) <= 8 * rate, name
        assert np.isfinite(wave).all() and .05 < np.max(np.abs(wave)) < .9, name
        attack = wave[:rate]
        mono = attack.mean(axis=1)
        loss_db = 10 * np.log10(np.mean(attack**2) / np.mean(mono**2))
        assert loss_db < 2, f"{name} loses {loss_db:.2f} dB when folded to mono"
        fold_losses.append(loss_db)

        # Also catch a hollow fundamental hidden behind a strong transient or harmonics.
        spectrum = np.fft.rfft(attack * np.hanning(rate)[:, None], n=4 * rate, axis=0)
        hz = 440 * 2 ** ((zone["root"] - 69) / 12)
        band = spectrum[round(4 * hz * .95):round(4 * hz * 1.05)]
        stereo_energy = np.mean(np.abs(band)**2)
        mono_energy = np.mean(np.abs(band.mean(axis=1))**2)
        assert mono_energy > stereo_energy * .25, f"{name} loses over 6 dB around {hz:.1f} Hz"

    print(f"{len(zones)} recordings checked. Worst mono loss {max(fold_losses):.2f} dB.")


if __name__ == "__main__":
    check_bank()
