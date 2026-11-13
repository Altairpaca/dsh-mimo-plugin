# dsh-mimo-plugin

把小米 MiMo 的能力封装成 **DeepSeek Harness（DSH）标准插件包**：9 个原生 Agent 工具 —— 联网搜索、图片/音频/视频理解、专用 ASR 转写、语音合成、音色设计、音色克隆、账号模型列表 —— 外加「设置 → MiMo」配置页。不需要 Python、不需要 MCP。

**English:** MiMo (Xiaomi) tools as a standard DSH plugin bundle — 9 native agent tools plus a Settings page, no Python/MCP required.

- 长文本自动分段并发合成，再拼成**单个音频文件**（整章朗读不用你手动切）
- 长音频自动切块并发转写，再按顺序合并（几小时的录音也能一次跑）
- 一条命令装进 profile，重启 DSH Desktop 生效

## 安装

```sh
# 从 GitHub（仓库根目录就是包根目录）
dsh plugin --profile desktop add github:YYfather/dsh-mimo-plugin

# 从 npm
dsh plugin --profile desktop add @yyfather/dsh-mimo-plugin

# 本地源码（开发态，profile 里是 junction）
dsh plugin --profile desktop add "file:E:/studywork/DSHwork/plugins/mimo/dsh-mimo-plugin"
```

包内 `cordis.patch.yml` 会自动挂载 host 行；浏览器半边通过 `package.json` 的 `dsh.client` 加载。**装完重启 DSH Desktop**（host 模块在启动时 import，改源码不热生效），设置页改动刷新页面即可。

## 设置

打开 **设置 → MiMo**：

| 项 | 说明 |
| --- | --- |
| API Key | 保存在 `~/.dsh/mimo-config.json`（仅本机）；也可用环境变量 `XIAOMI_API_KEY` |
| 接入方式 | 下拉即填 Base URL：**按量付费** `api.xiaomimimo.com/v1`（`sk-`）／**Token Plan** 中国 `token-plan-cn`、新加坡 `-sgp`、欧洲 `-ams`（`tp-` / `ttp-`）。地址与 Key 前缀必须匹配，混用直接 401 |
| 模型名 | 搜索 / 视觉·音频·视频 / ASR / TTS / 音色设计 / 音色克隆，各自可改 |
| 默认输出目录 | 留空 = profile 的默认目录；调用时传 `output_dir` 可逐次覆盖（相对路径以工作区为基准） |
| 获取模型列表 | 用当前 Key 调 `GET {base}/models`，核对账号可用模型 |

## 工具

| 工具 | 能力 |
| --- | --- |
| `mimo_web_search` | 联网搜索，带引用来源；`country`/`region`/`city`、`max_results`(1-50, 默认 20)、`thinking` |
| `mimo_understand_image` | 图片理解（本地路径 / http(s) URL / data URL） |
| `mimo_understand_audio` | 通用音频理解（什么声音 / 风格 / 几个人说话） |
| `mimo_transcribe_audio` | 专用 ASR（`mimo-v2.5-asr`，wav/mp3 ≤10MB；`language` auto/zh/en；>4 分钟自动切块并发） |
| `mimo_understand_video` | 视频理解（`fps` 0.1-10、`resolution` default/max） |
| `mimo_tts` | 语音合成，9 种预置声线；>1200 字自动分段拼接；`style` 自然语言控速/情绪 |
| `mimo_design_voice` | 文本描述设计音色；`optimize_text_preview` 可让模型自己写并优化朗读稿（此时 `text` 可留空） |
| `mimo_clone_voice` | 音频样本克隆声线（样本 ≤10MB，mp3/wav） |
| `mimo_list_models` | 列账号可用模型 + 两种接入方式的预置地址 |

三个语音工具（tts / design / clone）**没有**语速、音调数值参数——官方 `audio` 对象不支持，实测传了也没用；语速只能用 `style` 自然语言表达。

## 长语音 / 长音频（实测边界）

官方只给了 token 上限（TTS 8K/8K、ASR 8K/**2K**），没给"多少字/多少分钟"。实测换算是：**音频固定 6.3 token/秒**（TTS 输出与 ASR 输入一致）。

| 项 | 实测 | 插件做法 |
| --- | --- | --- |
| TTS 单请求 | 2000 字→556s 正常；4000 字→551s（**后半被静默截断**，`finish_reason` 仍 `stop`） | 每段 **1200 字**，并发 4，`pcm16` 流式拼接 |
| ASR 单请求 | 2/5 分钟正常；10.7 分钟→输出打满 2048 且开始**复读** | 每段 **240 秒**，ffmpeg 切块 + 并发 3 + 429 退避 |
| ASR 吞吐 | TPM 10K/分钟 ≈ 26 分钟音频/分钟 | 实时重试 |
| 输入体积 | Base64 ≤10MB（24kHz wav 只够 3.5 分钟） | 切块后统一 16k/48k mp3 |

阈值可用环境变量覆盖：`MIMO_TTS_CHUNK_CHARS`、`MIMO_ASR_CHUNK_SECONDS`（自检用小阈值跑全链路）。

**ffmpeg**：长 TTS 要 MP3、长音频要切块都依赖它。查找顺序：`mimo-config.json` 的 `ffmpegPath` → `FFMPEG_PATH` → PATH → 本机常见副本。找不到时：长 TTS 回落 WAV 并提示；长音频报错并提示安装或配置路径。

## 配置

`~/.dsh/mimo-config.json`（DSH_HOME 下，明文只存本机）：

```json
{
  "apiKey": "sk-...",
  "baseUrl": "https://api.xiaomimimo.com/v1",
  "searchModel": "mimo-v2.6-pro",
  "visionModel": "mimo-v2.6-flash",
  "ttsModel": "mimo-v2.5-tts",
  "voiceDesignModel": "mimo-v2.5-tts-voicedesign",
  "voiceCloneModel": "mimo-v2.5-tts-voiceclone",
  "asrModel": "mimo-v2.5-asr",
  "outputDir": "",
  "ffmpegPath": ""
}
```

## 自检

```sh
node test/smoke.mjs            # 注册面 / 配置路由 / 模型列表 / TTS / ASR / 音色设计 / 克隆
node test/smoke.mjs --offline  # 只验注册面与路由，不调 chat/completions
node test/smoke.mjs --media    # 额外跑图片/音频理解（更费 token）
node test/long.mjs             # 长文本分段拼接 + 长音频切块转写（用小阈值跑全链路）
```

测试用真实 `~/.dsh/mimo-config.json` 的 Key；产物写到 `$MIMO_TEST_WORKSPACE/MiMo-Fork-Test`。测试脚本不随 npm 包发布（`files` 未包含 `test`）。

## 目录结构

```
package.json          DSH bundle 清单（dsh.bundle.patch / dsh.client / exports / files）
cordis.patch.yml      插入 host 行的补丁
lib/index.js          host：注册 9 个工具、3 条配置路由、注入使用规则
lib/client.js         浏览器端：设置 → MiMo 页面
locale/en.json        meta.title / meta.description / meta.detail（英文）
locale/zh.json        同上（中文）
docs/DETAIL.md        细节页文档（单图），docs/preview.svg 为配图
icon.svg              插件图标
test/                 本地自检脚本（仅仓库）
legacy/               2026-08 打包前的原型草稿，不参与加载
```

## 已知限制

- ASR 对高度重复/模板化的语料会合并近义句甚至复读（模型行为，非切块丢字）；这类素材建议把 `MIMO_ASR_CHUNK_SECONDS` 调到 120，或改用 `mimo_understand_audio`。
- `mimo_understand_audio` 的"转写"走视觉模型且不切块：超过几分钟的录音请用 `mimo_transcribe_audio`。
- `mimo_understand_video` 未做端到端回归（无样本视频）；代码路径与图片一致，仅多 `fps`/`resolution`。
- `DEFAULT_MODELS` 兜底仍是旧模型名（`mimo-v2.5-pro` / `mimo-v2.5`，已下线）；现有配置文件覆盖了它们，清空配置前需先改这里。
- `max_completion_tokens` 默认固定 4096：ASR 模型硬上限就是 4096，抬高直接 400；TTS 单请求路径单独覆盖 8192。
- `mimo_web_search` 的 `max_results` 服务端下限约 20 页，传更小也不省 token。

## 版本

见 [CHANGELOG.md](CHANGELOG.md)。当前 **1.0.5**。

## License

MIT
