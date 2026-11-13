# Changelog

## 1.0.5 — 2026-11-14

其余工具按同一标准收口（参数真实性、官方能力补齐、超时与默认值），并修掉误抬 token 上限导致的回归。

- `mimo_design_voice`：`optimize_text_preview` 改走官方 `audio` 字段（挂在 `messages` 上无效）；开启时 `text` 可留空，由模型自写朗读稿；去掉无效的 `speed`/`pitch`。
- `mimo_clone_voice`：去掉无效的 `speed`/`pitch`。
- `mimo_understand_image` / `mimo_understand_audio` / `mimo_understand_video`：thinking 模式返回空正文时，自动改用 `thinking=disabled` 重试一次并在结果中注明。
- `mimo_web_search`：`max_results` 默认 50 → 20 并夹紧 1~50（默认 50 时单次约 16.5k prompt token，20 约 7k）。
- 工具超时：`mimo_tts` / `mimo_transcribe_audio` 180s → 600s；其余保持 180s。
- `callApi` 的 `max_completion_tokens` 保持 4096 默认（ASR 硬上限 4096，传 8192 会 400），TTS 单请求路径单独覆盖 8192。
- 打包规范：仓库根目录即包根目录；补 `locale/en.json`、`locale/zh.json`（`meta.title` / `meta.description` / `meta.detail`）、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/preview.svg`、`icon.svg`；host 改为标准具名导出 `export const inject` + `export async function apply`；`exports`/`files` 补全并通过 `npm pack --dry-run` 核对。

## 1.0.4 — 2026-11-14

长语音 / 长音频支持（依据官方文档 + 实测边界）。

- `mimo_tts`：文本 >1200 字自动按句分段，每段 `pcm16` 流式合成，默认 4 路并发，本地按序拼成**单个 WAV**；请求 mp3 时用 ffmpeg 转码后删除 WAV，找不到 ffmpeg 则回落 WAV 并提示。
- `mimo_transcribe_audio`：本地音频 >252 秒自动用 ffmpeg 按 240 秒切块、默认 3 路并发转写后合并；补官方 `asr_options.language`；429/5xx 指数退避；音频 >9.5MB 且无 ffmpeg 时给出明确错误。
- 新增参数：`long_mode`、`concurrency`（tts）、`chunked`、`concurrency`（asr）；阈值可由 `MIMO_TTS_CHUNK_CHARS` / `MIMO_ASR_CHUNK_SECONDS` 覆盖。
- 移除 `mimo_tts` 的 `speed`/`pitch`（官方不支持、实测无效），改 `style` 自然语言指令；单请求路径 `max_completion_tokens` 4096 → 8192。
- 新增 `test/long.mjs`（长链路自检）。

## 1.0.3 — 2026-11-14

首个修复版（修 1.0.2 的三个硬缺陷 + 接入方式管理）。

- ASR 请求只发 `input_audio`，去掉 `text` part（1.0.2 必 400）。
- 音色设计 `messages` 补 `assistant` 角色、去掉被拒的 `system` 角色（1.0.2 必 400）。
- `mimo_tts` / `mimo_design_voice` / `mimo_clone_voice` 支持调用级 `output_dir`（1.0.2 完全忽略）。
- 新增 `mimo_list_models` 工具与 `GET /mimo-config/models`；内置 `BASE_URL_PRESETS`（按量 + Token Plan 三区）。
- 设置页新增「接入方式」下拉与「获取模型列表」按钮。
- 新增 `test/smoke.mjs`。

## 1.0.2 — 2026-08-23

- 最后一次 npm 发布版：8 个工具 + 设置页，默认输出目录为工作区下的 `MiMo-Generate`。
