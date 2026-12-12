# AI SYNTH

A browser instrument with a recorded upright piano, two editable wavetable oscillators, modulation routing and stereo WAV recording. Play locally without an account or an AI key. An optional Scala service stores patch revisions and validates operations suggested by a model.

[中文使用说明](#中文使用说明) · [Sound sources](#sound-sources) · [Backend guide](docs/backend-mvp.md)

## Play a first take

Use Node.js 24 and npm from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open the local address printed by Vite. Choose **Play phrase** to hear a four-bar performance. Press **Record**, play a phrase, then **Stop recording → Save WAV**. Recording taps the final stereo mix and stops after 90 seconds. Use localhost or HTTPS for AudioWorklet. No microphone permission is needed.

| Control | What you hear |
| --- | --- |
| A to K, W E T Y U | Play white and black keys. Z and X shift the computer keyboard by an octave. |
| Shift or the front of a key | A harder strike, with a different piano recording at high velocities. |
| Source → VS Upright | Blend recorded notes with the current synth patch. 100% isolates the recordings. |
| Source → Synth only | Hear oscillator edits, modulation and filter changes alone. |
| Load WAVs | Import a local note or a folder selection of individual notes. A single recording exposes a root selector. |
| Patches | Switch among the piano and four wavetable starters. Local edits reset when switching patches. |

The starter uses **94% sample blend**. Lower it while editing oscillators to hear the synth more clearly. Imported files, the layer mix and recordings live in the current tab. Server patches store the synth graph only. Download takes before leaving.

## Sound sources

The included [VS Upright No. 1 recordings](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e/Keys/Upright%20Nr1) come from Versilian Studios' VSCO 2 Community Edition under [CC0 1.0](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE). We selected 47 takes at C and G across six octaves, trimmed the attacks and tails, filtered low rumble, balanced playback levels and encoded stereo FLAC at 32 kHz. [The zone map](frontend/public/upright/bank.json) lists each file, root note, strike velocity and SHA-256. Soft, medium and hard strikes use different recordings. Repeating a medium note alternates between available takes.

Use 1–48 short mono or stereo PCM WAVs, up to 15 seconds each and 96 MB combined. For sets, include a pitch such as `C4`, `Db4` or `60` in each file name. Optional velocity tags include `pp`, `mf`, `f` or `v1` through `v127`. For example, `Keys_C4_v78_rr1.wav` and `Keys_C4_v78_rr2.wav` alternate. Middle C is MIDI 60. If one file has no pitch tag, its starting root is C4. The player picks the closest recorded key, then the closest velocity. Use closely spaced recordings for a more natural range.

The built-in recordings have per-key microphone timing and balance corrections. A mono speaker should still reproduce the melody around G4, C5 and G5. To check a replacement bank, run `python tests/piano_audio.py` from `frontend/` with NumPy and SoundFile installed. CI measures the first second of each take in stereo and mono, including a separate check around the fundamental.

## Optional AI and saved patches

Run the [Scala backend](docs/backend-mvp.md) with JDK 21, sbt and a dedicated PostgreSQL database. The frontend proxies `/api` to `127.0.0.1:8080` by default. A failed health check leaves the local instrument available. The backend listens on loopback. Use it as a local development service.

Authentication, saved patches, revision history and structured edits work without a model. Natural language design requires an explicitly configured chat completions endpoint. This can transmit goals and patch data to the provider and incur its fees. Keep provider keys in backend environment variables. Never put keys in Vite variables or patch files.

Run `npm test` and `npm run build` in `frontend/` and `sbt test` in `backend/`. The frontend tests read the Scala sources to check the graph version and API contracts. CI runs an HTTP integration test against disposable PostgreSQL and a local model fixture.

## 中文使用说明

在项目根目录进入 `frontend`，依次运行 `npm ci` 和 `npm run dev`，打开终端显示的本地网址。无需登录，点 **Play phrase** 就可以听实录钢琴。按 **Record** 开始录制，演奏后点 **Stop recording**，再点 **Save WAV** 下载立体声录音。

- **Sample** 移到 100% 可单独听钢琴。想听振荡器和调制的变化，降低采样占比或选 **Synth only**。
- **Load WAVs** 可以导入自己的单音录音。多文件可按 `Piano_C4_v78_rr1.wav` 命名。文件只在当前标签页使用，刷新后需重新选择。
- 想保存合成器音色、回放历史或接入模型，请看[后端说明](docs/backend-mvp.md)。AI 提交结构化编辑，音频由浏览器播放。
- 在 FL Studio 中处理录音、试听效果或管理混音台，可使用 [FL Studio MCP 与 EffectorIsCode](https://github.com/justConf1ict/fl-studio-mcp-community)。

## License

[MIT](LICENSE) covers the project's original code. The upright recordings retain their separate CC0 status. Libraries retain their own licenses. Rights in your imported recordings stay with their respective rights holders.
