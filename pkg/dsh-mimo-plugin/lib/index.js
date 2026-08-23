/**
 * @yyfather/dsh-mimo-plugin — host half.
 *
 * A Cordis plugin (loaded as a profile row, see cordis.patch.yml) that ports
 * the MiMo MCP server (mimo_mcp_server.py) into native DSH agent tools:
 * web search / image·audio·video understanding / ASR transcription / TTS /
 * voice design / voice clone — no Python, no MCP, no sandbox worker needed.
 *
 * Responsibilities:
 *   1. Register 8 native tools via ctx.tools.register (raw JSON schemas).
 *   2. Persist config (API key, models, output dir) in ~/.dsh/mimo-config.json
 *      (DSH_HOME), with XIAOMI_API_KEY env fallback for the key.
 *   3. Serve same-origin routes the browser half uses:
 *        GET  /mimo-config/status  → public config view (key masked)
 *        POST /mimo-config/save    → merge + persist config
 *   4. Inject the usage rules as a systemPrompt section (mimo-tools-usage).
 *
 * The MiMo API is OpenAI-compatible (POST {base}/chat/completions) — invoked
 * through Node's global fetch; TTS audio comes back base64 and is written to
 * the resolved output directory by node:fs (default: <workspace>/MiMo-Generate).
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const CONFIG_FILE = 'mimo-config.json';
const DEFAULT_BASE = 'https://api.xiaomimimo.com/v1';
const DEFAULT_MODELS = {
  search: 'mimo-v2.5-pro',
  vision: 'mimo-v2.5',
  tts: 'mimo-v2.5-tts',
  design: 'mimo-v2.5-tts-voicedesign',
  clone: 'mimo-v2.5-tts-voiceclone',
  asr: 'mimo-v2.5-asr',
};

// 使用规则：注入系统提示词，让代理按统一流程使用 MiMo 工具（音频优先）。
const USAGE_RULES = `MiMo 工具使用规则（音频优先，来自项目记忆 mimo-mcp-audio-rules）：
1. 工具：mimo_web_search / mimo_understand_image / mimo_understand_audio / mimo_transcribe_audio / mimo_understand_video / mimo_tts / mimo_design_voice / mimo_clone_voice。
2. 语音生成（用户意图：生成语音/读一段话/TTS/语音合成）：
   - 先用 ask_user_question 一次性收集参数（不要用文字逐条提问）：文本内容、音色、语速、音调、格式、保存位置；用户已明确给出的参数跳过对应问题。
   - 收集完成后立即调用 mimo_tts，且必须显式传 output_dir（默认 <工作区>/MiMo-Generate），完成后必须报告输出文件路径。
   - 音色：冰糖(甜美女声/温柔治愈) 茉莉(清新女声/日常播报) 苏打(活力女声/轻松活泼) 白桦(沉稳男声/正式商务) mimo_default(通用) Mia/Chloe(英文女声) Milo/Dean(英文男声)。
   - 语速 0.5-2.0（默认 1.0）；音调 0.8-1.5（默认 1.0）；格式 mp3|wav（默认 mp3）。
   - 需要精确值时可让用户自定义输入。
3. 三种语音工具选择：默认 mimo_tts（预设音色）；用户说"设计XX风格音色" → mimo_design_voice（text 为内容，可返回优化文本预览）；用户提供音频样本要克隆 → mimo_clone_voice（voice_sample 路径/URL/data URL，≤10MB，可选 style 风格指令）。
4. 音频理解 vs 语音转写："转写/转录/识别这段语音" → mimo_transcribe_audio（专用 ASR，参数 audio + language auto/zh/en，仅支持 wav/mp3 且 ≤10MB）；对音频内容提问（这是什么声音/背景音乐风格/几个人说话）→ mimo_understand_audio。
5. 媒体参数（image/audio/video/voice_sample）支持本地绝对/相对路径、http(s) URL、data URL；相对路径以工作区为基准。`;

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
}

function configPath() {
  return path.join(dshHome(), CONFIG_FILE);
}

function loadRawConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveRawConfig(cfg) {
  fs.mkdirSync(dshHome(), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2), 'utf8');
}

function configOf(cfg) {
  const key = cfg.apiKey || process.env.XIAOMI_API_KEY || '';
  return {
    apiKey: key,
    apiKeyFromEnv: !cfg.apiKey && !!process.env.XIAOMI_API_KEY,
    baseUrl: cfg.baseUrl || DEFAULT_BASE,
    searchModel: cfg.searchModel || DEFAULT_MODELS.search,
    visionModel: cfg.visionModel || DEFAULT_MODELS.vision,
    ttsModel: cfg.ttsModel || DEFAULT_MODELS.tts,
    voiceDesignModel: cfg.voiceDesignModel || DEFAULT_MODELS.design,
    voiceCloneModel: cfg.voiceCloneModel || DEFAULT_MODELS.clone,
    asrModel: cfg.asrModel || DEFAULT_MODELS.asr,
    outputDir: cfg.outputDir || '',
  };
}

function maskKey(k) {
  if (!k) return '';
  return k.length > 8 ? k.slice(0, 3) + '****' + k.slice(-4) : '****';
}

// Default output directory: <workspace root>/MiMo-Generate (falls back to CWD).
function defaultOutputDir(workspaceRoot) {
  return path.join(workspaceRoot || process.cwd(), 'MiMo-Generate');
}

function publicView(cfg, defaultDir) {
  const c = configOf(cfg);
  const view = {
    ok: true,
    configured: !!c.apiKey,
    keyMasked: maskKey(c.apiKey),
    apiKeyFromEnv: !!c.apiKeyFromEnv,
    baseUrl: c.baseUrl,
    searchModel: c.searchModel,
    visionModel: c.visionModel,
    ttsModel: c.ttsModel,
    voiceDesignModel: c.voiceDesignModel,
    voiceCloneModel: c.voiceCloneModel,
    asrModel: c.asrModel,
    outputDir: c.outputDir,
    defaultOutputDir: defaultDir || defaultOutputDir(process.cwd()),
  };
  view.configPath = configPath();
  return view;
}

// ---------------------------------------------------------------------------
// MiMo API client (Node fetch, mirroring mimo_mcp_server.py)
// ---------------------------------------------------------------------------

const B64EXT = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.aac': 'audio/aac',
  '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
};

function usageLine(u) {
  if (!u) return '';
  const pd = u.prompt_tokens_details || {};
  const cd = u.completion_tokens_details || {};
  const parts = [];
  const cats = [['IMG', pd.image_tokens], ['AUD', pd.audio_tokens], ['VID', pd.video_tokens]];
  for (const [label, v] of cats) if (v) parts.push(label + v);
  const m = parts.length ? ' (' + parts.join(',') + ')' : '';
  const r = cd.reasoning_tokens || 0;
  return '\n\n[Stats: in=' + u.prompt_tokens + 'toks' + m + ', out=' + u.completion_tokens + 'toks(r=' + r + ')]';
}

async function callApi(base, apiKey, model, messages, extra, signal) {
  const body = { model, messages, max_completion_tokens: 4096, ...(extra || {}) };
  const res = await fetch(base.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + String(apiKey || '') },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 500); } catch { detail = ''; }
    throw new Error('HTTP ' + res.status + ': ' + (detail || res.statusText || 'error'));
  }
  return res.json();
}

function firstChoice(data) { return (data.choices && data.choices[0]) || {}; }
function messageOf(choice) { return choice.message || {}; }
function textOf(v) { return typeof v === 'string' ? v : ''; }

async function resolveMedia(p, capMB) {
  const s = String(p || '');
  if (s.startsWith('data:') || s.startsWith('http://') || s.startsWith('https://')) return s;
  if (!fs.existsSync(s)) throw new Error('File not found: ' + s);
  const st = fs.statSync(s);
  const cap = (capMB || 20) * 1024 * 1024;
  if (st.size > cap) throw new Error('File too large (' + st.size + ' bytes, cap ' + cap + ')');
  const buf = fs.readFileSync(s);
  const dot = s.lastIndexOf('.');
  const ext = dot >= 0 ? s.slice(dot).toLowerCase() : '';
  const mime = B64EXT[ext] || 'application/octet-stream';
  return 'data:' + mime + ';base64,' + buf.toString('base64');
}

function saveAudio(outputDir, dataB64, name, fmt) {
  const dir = String(outputDir || '.');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name + '_' + Math.floor(Date.now() / 1000) + '.' + fmt);
  const buf = Buffer.from(dataB64, 'base64');
  fs.writeFileSync(file, buf);
  return { path: file, bytes: buf.length };
}

function failLine(prefix, message) {
  return { ok: false, text: prefix + (message ? ': ' + String(message).slice(0, 600) : '') };
}

function statsOf(data) { return usageLine(data.usage); }

async function runMimo(cfg, toolName, args, signal) {
  const A = (args && typeof args === 'object') ? args : {};
  const M = {
    search: cfg.searchModel,
    vision: cfg.visionModel,
    tts: cfg.ttsModel,
    design: cfg.voiceDesignModel,
    clone: cfg.voiceCloneModel,
    asr: cfg.asrModel,
  };
  try {
    if (toolName === 'web_search') {
      const ul = { type: 'approximate', country: A.country || 'China' };
      if (A.region) ul.region = A.region;
      if (A.city) ul.city = A.city;
      const extra = {
        temperature: 0.7,
        tools: [{ type: 'web_search', max_keyword: 10, force_search: true, limit: Number(A.max_results) || 50, user_location: ul }],
        tool_choice: 'auto',
      };
      if (A.thinking === false) extra.thinking = { type: 'disabled' };
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.search, [
        { role: 'system', content: 'You are MiMo. Answer based on search results.' },
        { role: 'user', content: String(A.query || '') },
      ], extra, signal);
      const choice = firstChoice(data);
      let out = textOf(messageOf(choice).content);
      const ann = messageOf(choice).annotations || [];
      const cites = [];
      for (const c of ann) if (c && c.type === 'url_citation') cites.push({ url: c.url || '', title: c.title || '' });
      if (cites.length) {
        out += '\n\n--- References ---';
        cites.forEach((c, i) => { out += '\n[' + (i + 1) + '] ' + (c.title || '?') + ' - ' + (c.url || ''); });
      }
      const w = (data.usage && data.usage.web_search_usage) || {};
      if (w.tool_usage || w.page_usage) out += '\n[Search: ' + (w.tool_usage || '?') + ' kw, ' + (w.page_usage || '?') + ' pg]';
      return { ok: true, text: out + statsOf(data) };
    }
    if (toolName === 'understand_image') {
      const url = await resolveMedia(A.image, 20);
      const extra = A.thinking === false ? { thinking: { type: 'disabled' } } : {};
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.vision, [{ role: 'user', content: [
        { type: 'image_url', image_url: { url } },
        { type: 'text', text: String(A.question || 'Describe this image') },
      ] }], extra, signal);
      return { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
    }
    if (toolName === 'understand_audio') {
      const url = await resolveMedia(A.audio, 20);
      const extra = A.thinking === false ? { thinking: { type: 'disabled' } } : {};
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.vision, [{ role: 'user', content: [
        { type: 'input_audio', input_audio: { data: url } },
        { type: 'text', text: String(A.question || 'Transcribe this audio') },
      ] }], extra, signal);
      return { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
    }
    if (toolName === 'transcribe_audio') {
      if (A.audio) {
        const raw = String(A.audio);
        if (!(raw.startsWith('data:') || raw.startsWith('http://') || raw.startsWith('https://'))) {
          const dot = raw.lastIndexOf('.');
          const ext = dot >= 0 ? raw.slice(dot).toLowerCase() : '';
          if (ext !== '.wav' && ext !== '.mp3') throw new Error('transcribe_audio only supports wav/mp3 files');
        }
      }
      const url = await resolveMedia(A.audio, 10);
      const lang = A.language && String(A.language) !== 'auto' ? ' (language: ' + String(A.language) + ')' : '';
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.asr, [{ role: 'user', content: [
        { type: 'input_audio', input_audio: { data: url } },
        { type: 'text', text: 'Transcribe this audio' + lang },
      ] }], { thinking: { type: 'disabled' } }, signal);
      return { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
    }
    if (toolName === 'understand_video') {
      const url = await resolveMedia(A.video, 50);
      const vp = { type: 'video_url', video_url: { url } };
      const fps = Number(A.fps);
      if (fps && fps !== 2) vp.fps = Math.max(0.1, Math.min(10, fps));
      if (A.resolution === 'max') vp.video_url.media_resolution = 'max';
      const extra = A.thinking === false ? { thinking: { type: 'disabled' } } : {};
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.vision, [{ role: 'user', content: [
        vp,
        { type: 'text', text: String(A.question || 'Describe this video') },
      ] }], extra, signal);
      return { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
    }
    if (toolName === 'synthesize_speech') {
      const ac = { format: A.format || 'mp3', voice: A.voice || 'mimo_default' };
      const sp = Number(A.speed); const pt = Number(A.pitch);
      if (sp && sp !== 1) ac.speed = sp;
      if (pt && pt !== 1) ac.pitch = pt;
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.tts, [
        { role: 'user', content: 'Read:' },
        { role: 'assistant', content: String(A.text || '') },
      ], { audio: ac, thinking: { type: 'disabled' } }, signal);
      const choice = firstChoice(data);
      const ao = messageOf(choice).audio || {};
      const ad = textOf(ao.data);
      if (!ad) {
        const mc = textOf(messageOf(choice).content);
        return { ok: false, text: 'TTS failed: no audio' + (mc ? '\n' + mc.slice(0, 200) : '') };
      }
      const saved = saveAudio(cfg.outputDir, ad, 'tts_' + (A.voice || 'mimo_default'), A.format || 'mp3');
      return { ok: true, text: 'TTS success (id=' + (ao.id || '') + ', voice=' + (A.voice || 'mimo_default') + ')' + '\nWrote: ' + saved.path + ' (' + saved.bytes + ' bytes)' + statsOf(data) };
    }
    if (toolName === 'design_voice') {
      const ac = { format: A.format || 'mp3' };
      const sp = Number(A.speed); const pt = Number(A.pitch);
      if (sp && sp !== 1) ac.speed = sp;
      if (pt && pt !== 1) ac.pitch = pt;
      const msgs = [{ role: 'user', content: String(A.text || '') }];
      if (A.optimize_text_preview) msgs.unshift({ role: 'system', content: 'Assistant.' });
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.design, msgs, { audio: ac, thinking: { type: 'disabled' } }, signal);
      const choice = firstChoice(data);
      const ao = messageOf(choice).audio || {};
      const ad = textOf(ao.data);
      if (!ad) {
        const mc = textOf(messageOf(choice).content);
        return { ok: false, text: 'Voice design failed: no audio' + (mc ? '\n' + mc.slice(0, 200) : '') };
      }
      const msg = messageOf(choice);
      let ft = textOf(msg.final_text_preview);
      if (!ft && msg.model_extra && msg.model_extra.final_text_preview) ft = String(msg.model_extra.final_text_preview);
      const saved = saveAudio(cfg.outputDir, ad, 'voice_design', A.format || 'mp3');
      const lines = ['Voice design success (id=' + (ao.id || '') + ')', 'Wrote: ' + saved.path + ' (' + saved.bytes + ' bytes)'];
      if (ft) lines.push('Optimized text:\n' + ft);
      return { ok: true, text: lines.join('\n') + statsOf(data) };
    }
    if (toolName === 'clone_voice') {
      const voiceUrl = await resolveMedia(A.voice_sample, 10);
      const ac = { format: A.format || 'mp3', voice: voiceUrl };
      const sp = Number(A.speed); const pt = Number(A.pitch);
      if (sp && sp !== 1) ac.speed = sp;
      if (pt && pt !== 1) ac.pitch = pt;
      const data = await callApi(cfg.baseUrl, cfg.apiKey, M.clone, [
        { role: 'user', content: String(A.style || '') },
        { role: 'assistant', content: String(A.text || '') },
      ], { audio: ac, thinking: { type: 'disabled' } }, signal);
      const choice = firstChoice(data);
      const ao = messageOf(choice).audio || {};
      const ad = textOf(ao.data);
      if (!ad) {
        const mc = textOf(messageOf(choice).content);
        return { ok: false, text: 'Voice clone failed: no audio' + (mc ? '\n' + mc.slice(0, 200) : '') };
      }
      const saved = saveAudio(cfg.outputDir, ad, 'voice_clone', A.format || 'mp3');
      return { ok: true, text: 'Voice clone success (id=' + (ao.id || '') + ')' + '\nWrote: ' + saved.path + ' (' + saved.bytes + ' bytes)' + statsOf(data) };
    }
    return failLine('MiMo: unknown tool', toolName);
  } catch (err) {
    return failLine('MiMo failed', err && err.message);
  }
}

// ---------------------------------------------------------------------------
// HTTP route helpers (browser half talks same-origin)
// ---------------------------------------------------------------------------

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('invalid JSON body')); }
    });
    req.on('error', (err) => { if (!done) { done = true; reject(err); } });
  });
}

// ---------------------------------------------------------------------------
// Tool definitions (raw JSON schema — the form ToolRuntime.register expects)
// ---------------------------------------------------------------------------

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
  required: ['ok', 'text'],
};

function toolDef(getConfig, name, description, parameters, toolName) {
  return {
    name,
    description,
    parameters,
    output: {
      schema: OUTPUT_SCHEMA,
      render(args, value) {
        const text = (value && typeof value === 'object' && typeof value.text === 'string') ? value.text : String(value);
        return [{ type: 'text', text }];
      },
    },
    timeoutMs: 180000,
    async execute(args, exec) {
      try {
        const cfg = await getConfig();
        if (!cfg.apiKey) {
          return { ok: false, text: 'MiMo API Key 未配置：打开 设置 → MiMo 填写并保存（或设置环境变量 XIAOMI_API_KEY）。' };
        }
        return await runMimo(cfg, toolName, args, exec && exec.signal);
      } catch (err) {
        return { ok: false, text: 'MiMo: ' + String((err && err.message) || err) };
      }
    },
  };
}

function buildTools(getConfig) {
  const make = (name, description, parameters, toolName) => toolDef(getConfig, name, description, parameters, toolName);
  return [
    make('mimo_web_search', '使用小米 MiMo 模型进行联网搜索并返回带引用来源的答案。参数：query 查询内容，max_results 最大结果数(默认50)，country/region/city 地域定位(默认China)，thinking 是否启用思考(默认true)。', {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索查询内容' },
        max_results: { type: 'number', description: '最大搜索结果数，默认 50' },
        country: { type: 'string', description: '定位国家，默认 China' },
        region: { type: 'string', description: '可选：省份/地区' },
        city: { type: 'string', description: '可选：城市' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true' },
      },
      required: ['query'],
    }, 'web_search'),
    make('mimo_understand_image', '使用小米 MiMo 视觉模型理解图片。参数：image 本地文件路径或 http(s) URL 或 data URL，question 提问(默认 Describe this image)，thinking 是否启用思考(默认 true)。', {
      type: 'object',
      properties: {
        image: { type: 'string', description: '图片路径(http/https URL、data URL 或本地绝对/相对路径)' },
        question: { type: 'string', description: '对图的提问，默认 Describe this image' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true' },
      },
      required: ['image'],
    }, 'understand_image'),
    make('mimo_understand_audio', '使用小米 MiMo 通用多模态模型理解音频内容并回答问题（这是什么声音/背景音乐风格/几个人说话等）。参数：audio 本地文件路径或 http(s) URL 或 data URL，question 提问(默认 Transcribe this audio)，thinking 默认 true。', {
      type: 'object',
      properties: {
        audio: { type: 'string', description: '音频路径(http/https URL、data URL 或本地绝对/相对路径)' },
        question: { type: 'string', description: '对音频的提问，默认 Transcribe this audio' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true' },
      },
      required: ['audio'],
    }, 'understand_audio'),
    make('mimo_transcribe_audio', '使用小米 MiMo 专用 ASR 模型(mimo-v2.5-asr)把语音转成文字（会议转写、歌词识别、方言转写、嘈杂环境）。注意：仅支持 wav/mp3 文件(Base64 ≤10MB)。参数：audio 音频路径或 URL，language 语言 auto/zh/en(默认 auto)。', {
      type: 'object',
      properties: {
        audio: { type: 'string', description: '音频路径(wav/mp3，≤10MB；本地绝对/相对路径、http(s) URL 或 data URL)' },
        language: { type: 'string', enum: ['auto', 'zh', 'en'], description: '语言：auto/zh/en，默认 auto' },
      },
      required: ['audio'],
    }, 'transcribe_audio'),
    make('mimo_understand_video', '使用小米 MiMo 模型理解视频。参数：video 本地文件路径或 http(s) URL，question 提问(默认 Describe this video)，fps 采样帧率(0.1-10，默认2)，resolution 分辨率(default|max)，thinking 默认 true。', {
      type: 'object',
      properties: {
        video: { type: 'string', description: '视频路径(http/https URL 或本地绝对/相对路径)' },
        question: { type: 'string', description: '对视频的提问，默认 Describe this video' },
        fps: { type: 'number', description: '采样帧率 0.1-10，默认 2' },
        resolution: { type: 'string', enum: ['default', 'max'], description: '分辨率，默认 default' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true' },
      },
      required: ['video'],
    }, 'understand_video'),
    make('mimo_tts', '使用小米 MiMo 语音合成(TTS)朗读文本，保存为音频文件并返回路径。参数：text 要朗读的文本，voice 预设声线(冰糖|茉莉|苏打|白桦|mimo_default|Mia|Chloe|Milo|Dean)，speed 语速(0.5-2.0)，pitch 音调(0.8-1.5)，format mp3|wav，output_dir 输出目录(默认 <工作区>/MiMo-Generate)。', {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要朗读的文本' },
        voice: { type: 'string', description: '预设声线：冰糖(甜美女声)/茉莉(清新女声)/苏打(活力女声)/白桦(沉稳男声)/mimo_default(通用)/Mia/Chloe(英文女声)/Milo/Dean(英文男声)' },
        speed: { type: 'number', description: '语速 0.5-2.0，默认 1.0' },
        pitch: { type: 'number', description: '音调 0.8-1.5，默认 1.0' },
        format: { type: 'string', enum: ['mp3', 'wav'], description: '输出格式，默认 mp3' },
        output_dir: { type: 'string', description: '输出目录，绝对或相对路径，默认 <工作区>/MiMo-Generate；调用语音生成时必须显式传入' },
      },
      required: ['text'],
    }, 'synthesize_speech'),
    make('mimo_design_voice', '小米 MiMo 台词设计+语音合成：为文本设计合适的朗读风格(可先优化文本)并合成音频，返回文件路径。参数：text 文本，optimize_text_preview 是否返回优化后的文本，speed/pitch/format/output_dir 同上。', {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要朗读/设计的文本' },
        optimize_text_preview: { type: 'boolean', description: '返回优化后的文本预览，默认 false' },
        speed: { type: 'number', description: '语速 0.5-2.0，默认 1.0' },
        pitch: { type: 'number', description: '音调 0.8-1.5，默认 1.0' },
        format: { type: 'string', enum: ['mp3', 'wav'], description: '输出格式，默认 mp3' },
        output_dir: { type: 'string', description: '输出目录，绝对或相对路径，默认 <工作区>/MiMo-Generate；调用语音生成时必须显式传入' },
      },
      required: ['text'],
    }, 'design_voice'),
    make('mimo_clone_voice', '使用一个音频样本克隆声线并合成指定文本的语音，保存为音频文件并返回路径。参数：voice_sample 样音文件路径/URL/data URL(≤10MB)，text 要合成的文本，style 可选风格指令，speed/pitch/format/output_dir 同上。', {
      type: 'object',
      properties: {
        voice_sample: { type: 'string', description: '声音样本音频路径(http/https URL、data URL 或本地绝对/相对路径，≤10MB)' },
        text: { type: 'string', description: '要合成的文本' },
        style: { type: 'string', description: '可选风格指令' },
        speed: { type: 'number', description: '语速 0.5-2.0，默认 1.0' },
        pitch: { type: 'number', description: '音调 0.8-1.5，默认 1.0' },
        format: { type: 'string', enum: ['mp3', 'wav'], description: '输出格式，默认 mp3' },
        output_dir: { type: 'string', description: '输出目录，绝对或相对路径，默认 <工作区>/MiMo-Generate；调用语音生成时必须显式传入' },
      },
      required: ['voice_sample', 'text'],
    }, 'clone_voice'),
  ];
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

const inject = ['tools'];

async function apply(ctx) {
  const disposers = [];

  const sandboxPolicy = ctx.get('sandboxPolicy');
  const webServer = ctx.get('webServer');
  const systemPrompt = ctx.get('systemPrompt');
  const workspaceRoot = sandboxPolicy ? sandboxPolicy.workspaceRoot : undefined;

  // Config accessor used by tool execute closures.
  const getConfig = async () => {
    const cfg = configOf(loadRawConfig());
    let od = cfg.outputDir;
    if (!od) {
      od = defaultOutputDir(workspaceRoot);
    } else if (!path.isAbsolute(od) && workspaceRoot) {
      od = path.resolve(workspaceRoot, od);
    }
    cfg.outputDir = od;
    return cfg;
  };

  // 1. Register the 8 tools.
  for (const def of buildTools(getConfig)) {
    disposers.push(ctx.tools.register(def));
  }

  // 2. Usage rules prompt section.
  if (systemPrompt !== undefined) {
    disposers.push(systemPrompt.section({ name: 'mimo-tools-usage', order: 500, text: USAGE_RULES }));
  }

  // 3. Same-origin config routes for the browser half.
  if (webServer !== undefined) {
    disposers.push(webServer.register({
      kind: 'exact',
      path: '/mimo-config/status',
      handler(req, res) {
        try {
          sendJson(res, 200, publicView(loadRawConfig(), defaultOutputDir(workspaceRoot)));
        } catch (err) {
          sendJson(res, 500, { ok: false, error: String((err && err.message) || err) });
        }
      },
    }));
    disposers.push(webServer.register({
      kind: 'exact',
      path: '/mimo-config/save',
      async handler(req, res) {
        try {
          if (req.method !== 'POST') {
            sendJson(res, 405, { ok: false, error: 'POST only' });
            return;
          }
          const a = await readJsonBody(req, 1024 * 1024);
          const cfg = loadRawConfig();
          const next = { ...cfg };
          if (typeof a.apiKey === 'string' && a.apiKey.trim()) next.apiKey = a.apiKey.trim();
          if (typeof a.baseUrl === 'string' && a.baseUrl.trim()) next.baseUrl = a.baseUrl.trim();
          if (typeof a.searchModel === 'string' && a.searchModel.trim()) next.searchModel = a.searchModel.trim();
          if (typeof a.visionModel === 'string' && a.visionModel.trim()) next.visionModel = a.visionModel.trim();
          if (typeof a.ttsModel === 'string' && a.ttsModel.trim()) next.ttsModel = a.ttsModel.trim();
          if (typeof a.voiceDesignModel === 'string' && a.voiceDesignModel.trim()) next.voiceDesignModel = a.voiceDesignModel.trim();
          if (typeof a.voiceCloneModel === 'string' && a.voiceCloneModel.trim()) next.voiceCloneModel = a.voiceCloneModel.trim();
          if (typeof a.asrModel === 'string' && a.asrModel.trim()) next.asrModel = a.asrModel.trim();
          if (typeof a.outputDir === 'string') next.outputDir = a.outputDir.trim();
          saveRawConfig(next);
          sendJson(res, 200, publicView(next, defaultOutputDir(workspaceRoot)));
        } catch (err) {
          sendJson(res, 400, { ok: false, error: String((err && err.message) || err) });
        }
      },
    }));
  }

  return () => {
    for (const d of disposers) { try { d(); } catch { /* ignore */ } }
  };
}

export default { inject, apply };
