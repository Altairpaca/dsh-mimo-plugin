// ============================================================================
// MiMo Cordis Plugin — HOST half
// Paste this entire file body into `code.host` of a Cordis dynamic package.
// (Plain JavaScript, function body only — no module wrapper.)
// ============================================================================
const CONFIG_PATH = '.mimo/mimo-config.json';
const DEFAULT_BASE = 'https://api.xiaomimimo.com/v1';
const DEFAULT_MODELS = { search: 'mimo-v2.5-pro', vision: 'mimo-v2.5', tts: 'mimo-v2.5-tts', design: 'mimo-v2.5-tts-voicedesign', clone: 'mimo-v2.5-tts-voiceclone', asr: 'mimo-v2.5-asr' };

// 使用规则：注入系统提示词，让代理按统一流程使用 MiMo 工具（音频优先）。
const USAGE_RULES = `MiMo 工具使用规则（音频优先，来自项目记忆 mimo-mcp-audio-rules）：
1. 工具：mimo_web_search / mimo_understand_image / mimo_understand_audio / mimo_transcribe_audio / mimo_understand_video / mimo_tts / mimo_design_voice / mimo_clone_voice。
2. 语音生成（用户意图：生成语音/读一段话/TTS/语音合成）：
   - 先用 ask_user_question 一次性收集参数（不要用文字逐条提问）：文本内容、音色、语速、音调、格式、保存位置；用户已明确给出的参数跳过对应问题。
   - 收集完成后立即调用 mimo_tts，且必须显式传 output_dir（通常为工作区根目录），完成后必须报告输出文件路径。
   - 音色：冰糖(甜美女声/温柔治愈) 茉莉(清新女声/日常播报) 苏打(活力女声/轻松活泼) 白桦(沉稳男声/正式商务) mimo_default(通用) Mia/Chloe(英文女声) Milo/Dean(英文男声)。
   - 语速 0.5-2.0（默认 1.0）；音调 0.8-1.5（默认 1.0）；格式 mp3|wav（默认 mp3）。
   - 需要精确值时可让用户自定义输入。
3. 三种语音工具选择：默认 mimo_tts（预设音色）；用户说"设计XX风格音色" → mimo_design_voice（text 为内容，可返回优化文本预览）；用户提供音频样本要克隆 → mimo_clone_voice（voice_sample 路径/URL/data URL，≤10MB，可选 style 风格指令）。
4. 音频理解 vs 语音转写："转写/转录/识别这段语音" → mimo_transcribe_audio（专用 ASR，参数 audio + language auto/zh/en，仅支持 wav/mp3 且 ≤10MB）；对音频内容提问（这是什么声音/背景音乐风格/几个人说话）→ mimo_understand_audio。
5. 媒体参数（image/audio/video/voice_sample）支持本地绝对/相对路径、http(s) URL、data URL；相对路径以工作区为基准。`;

// TypeScript/JavaScript program executed by ctx.codeRuntime (Node worker thread).
// Receives the full call payload through the `mimo.input()` binding; does the
// actual HTTP POST to the OpenAI-compatible MiMo API and writes audio files.
// NOTE: String.raw keeps the program's own backslash escapes (\n, \/) intact —
// a plain template literal would evaluate them in the HOST process and corrupt
// the worker source. No ${} / backticks inside the program text.
const PROGRAM = String.raw`const CFG = await mimo.input();
const BASE = String(CFG.baseUrl || 'https://api.xiaomimimo.com/v1').replace(/\/+$/, '');
const MODELS = (CFG.models || {});
const M = {
  search: MODELS.searchModel || 'mimo-v2.5-pro',
  vision: MODELS.visionModel || 'mimo-v2.5',
  tts: MODELS.ttsModel || 'mimo-v2.5-tts',
  design: MODELS.voiceDesignModel || 'mimo-v2.5-tts-voicedesign',
  clone: MODELS.voiceCloneModel || 'mimo-v2.5-tts-voiceclone',
  asr: MODELS.asrModel || 'mimo-v2.5-asr',
};
const A = (CFG.args || {});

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
  const pd = (u.prompt_tokens_details || {});
  const cd = (u.completion_tokens_details || {});
  const parts = [];
  const cats = [['IMG', pd.image_tokens], ['AUD', pd.audio_tokens], ['VID', pd.video_tokens]];
  for (let i = 0; i < cats.length; i += 1) {
    const v = cats[i][1] || 0;
    if (v) parts.push(cats[i][0] + v);
  }
  const m = parts.length ? ' (' + parts.join(',') + ')' : '';
  const r = (cd.reasoning_tokens || 0);
  return '\n\n[Stats: in=' + u.prompt_tokens + 'toks' + m + ', out=' + u.completion_tokens + 'toks(r=' + r + ')]';
}

async function api(model, messages, extra) {
  const body = Object.assign({ model, messages, max_completion_tokens: 4096 }, extra || {});
  const res = await fetch(BASE + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + String(CFG.apiKey || '') },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 500); } catch (err) { detail = ''; }
    throw new Error('HTTP ' + res.status + ': ' + (detail || res.statusText || 'error'));
  }
  return res.json();
}

function firstChoice(data) { return (data.choices && data.choices[0]) || {}; }
function messageOf(choice) { return choice.message || {}; }
function textOf(v) { return (typeof v === 'string') ? v : ''; }
function statsOf(data) { return usageLine(data.usage); }

async function resolveMedia(p, capMB) {
  const s = String(p || '');
  if (s.startsWith('data:') || s.startsWith('http://') || s.startsWith('https://')) return s;
  const fsm = await import('node:fs');
  if (!fsm.existsSync(s)) throw new Error('File not found: ' + s);
  const st = fsm.statSync(s);
  const cap = (capMB || 20) * 1024 * 1024;
  if (st.size > cap) throw new Error('File too large (' + st.size + ' bytes, cap ' + cap + ')');
  const buf = fsm.readFileSync(s);
  let ext = '';
  const dot = s.lastIndexOf('.');
  if (dot >= 0) ext = s.slice(dot).toLowerCase();
  const mime = B64EXT[ext] || 'application/octet-stream';
  return 'data:' + mime + ';base64,' + buf.toString('base64');
}

async function saveAudio(dataB64, name, fmt) {
  const fsm = await import('node:fs');
  const pathmod = await import('node:path');
  const dir = String(CFG.outputDir || '.');
  fsm.mkdirSync(dir, { recursive: true });
  const file = pathmod.join(dir, name + '_' + Math.floor(Date.now() / 1000) + '.' + fmt);
  const buf = Buffer.from(dataB64, 'base64');
  fsm.writeFileSync(file, buf);
  return { path: file, bytes: buf.length };
}

function failLine(prefix, message) { return { ok: false, text: prefix + (message ? ': ' + String(message).slice(0, 600) : '') }; }

let result = null;
try {
  if (CFG.tool === 'web_search') {
    const ul = { type: 'approximate', country: A.country || 'China' };
    if (A.region) ul.region = A.region;
    if (A.city) ul.city = A.city;
    const extra = {
      temperature: 0.7,
      tools: [{ type: 'web_search', max_keyword: 10, force_search: true, limit: Number(A.max_results) || 50, user_location: ul }],
      tool_choice: 'auto',
    };
    if (A.thinking === false) extra.thinking = { type: 'disabled' };
    const data = await api(M.search, [
      { role: 'system', content: 'You are MiMo. Answer based on search results.' },
      { role: 'user', content: String(A.query || '') },
    ], extra);
    const choice = firstChoice(data);
    let out = textOf(messageOf(choice).content);
    const ann = messageOf(choice).annotations || [];
    const cites = [];
    for (let i = 0; i < ann.length; i += 1) {
      const c = ann[i] || {};
      if (c.type === 'url_citation') cites.push({ url: c.url || '', title: c.title || '' });
    }
    if (cites.length) {
      out += '\n\n--- References ---';
      for (let i = 0; i < cites.length; i += 1) out += '\n[' + (i + 1) + '] ' + (cites[i].title || '?') + ' - ' + (cites[i].url || '');
    }
    const w = (data.usage && data.usage.web_search_usage) || {};
    if (w.tool_usage || w.page_usage) out += '\n[Search: ' + (w.tool_usage || '?') + ' kw, ' + (w.page_usage || '?') + ' pg]';
    out += statsOf(data);
    result = { ok: true, text: out };
  } else if (CFG.tool === 'understand_image') {
    const url = await resolveMedia(A.image, 20);
    const extra = {};
    if (A.thinking === false) extra.thinking = { type: 'disabled' };
    const data = await api(M.vision, [{ role: 'user', content: [
      { type: 'image_url', image_url: { url } },
      { type: 'text', text: String(A.question || 'Describe this image') },
    ] }], extra);
    result = { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
  } else if (CFG.tool === 'understand_audio') {
    const url = await resolveMedia(A.audio, 20);
    const extra = {};
    if (A.thinking === false) extra.thinking = { type: 'disabled' };
    const data = await api(M.vision, [{ role: 'user', content: [
      { type: 'input_audio', input_audio: { data: url } },
      { type: 'text', text: String(A.question || 'Transcribe this audio') },
    ] }], extra);
    result = { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
  } else if (CFG.tool === 'transcribe_audio') {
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
    const data = await api(M.asr, [{ role: 'user', content: [
      { type: 'input_audio', input_audio: { data: url } },
      { type: 'text', text: 'Transcribe this audio' + lang },
    ] }], { thinking: { type: 'disabled' } });
    result = { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
  } else if (CFG.tool === 'understand_video') {
    const url = await resolveMedia(A.video, 50);
    const vp = { type: 'video_url', video_url: { url } };
    const fps = Number(A.fps);
    if (fps && fps !== 2) vp.fps = Math.max(0.1, Math.min(10, fps));
    if (A.resolution === 'max') vp.video_url.media_resolution = 'max';
    const extra = {};
    if (A.thinking === false) extra.thinking = { type: 'disabled' };
    const data = await api(M.vision, [{ role: 'user', content: [
      vp,
      { type: 'text', text: String(A.question || 'Describe this video') },
    ] }], extra);
    result = { ok: true, text: textOf(messageOf(firstChoice(data)).content) + statsOf(data) };
  } else if (CFG.tool === 'synthesize_speech') {
    const ac = { format: A.format || 'mp3', voice: A.voice || 'mimo_default' };
    const sp = Number(A.speed); const pt = Number(A.pitch);
    if (sp && sp !== 1) ac.speed = sp;
    if (pt && pt !== 1) ac.pitch = pt;
    const data = await api(M.tts, [
      { role: 'user', content: 'Read:' },
      { role: 'assistant', content: String(A.text || '') },
    ], { audio: ac, thinking: { type: 'disabled' } });
    const choice = firstChoice(data);
    const ao = messageOf(choice).audio || {};
    const ad = textOf(ao.data);
    if (!ad) {
      const mc = textOf(messageOf(choice).content);
      result = { ok: false, text: 'TTS failed: no audio' + (mc ? '\n' + mc.slice(0, 200) : '') };
    } else {
      const saved = await saveAudio(ad, 'tts_' + (A.voice || 'mimo_default'), A.format || 'mp3');
      result = { ok: true, text: 'TTS success (id=' + (ao.id || '') + ', voice=' + (A.voice || 'mimo_default') + ')' + '\nWrote: ' + saved.path + ' (' + saved.bytes + ' bytes)' + statsOf(data) };
    }
  } else if (CFG.tool === 'design_voice') {
    const ac = { format: A.format || 'mp3' };
    const sp = Number(A.speed); const pt = Number(A.pitch);
    if (sp && sp !== 1) ac.speed = sp;
    if (pt && pt !== 1) ac.pitch = pt;
    const msgs = [{ role: 'user', content: String(A.text || '') }];
    if (A.optimize_text_preview) msgs.unshift({ role: 'system', content: 'Assistant.' });
    const data = await api(M.design, msgs, { audio: ac, thinking: { type: 'disabled' } });
    const choice = firstChoice(data);
    const ao = messageOf(choice).audio || {};
    const ad = textOf(ao.data);
    if (!ad) {
      const mc = textOf(messageOf(choice).content);
      result = { ok: false, text: 'Voice design failed: no audio' + (mc ? '\n' + mc.slice(0, 200) : '') };
    } else {
      const msg = messageOf(choice);
      let ft = textOf(msg.final_text_preview);
      if (!ft && msg.model_extra && msg.model_extra.final_text_preview) ft = String(msg.model_extra.final_text_preview);
      const saved = await saveAudio(ad, 'voice_design', A.format || 'mp3');
      const lines = ['Voice design success (id=' + (ao.id || '') + ')', 'Wrote: ' + saved.path + ' (' + saved.bytes + ' bytes)'];
      if (ft) lines.push('Optimized text:\n' + ft);
      result = { ok: true, text: lines.join('\n') + statsOf(data) };
    }
  } else if (CFG.tool === 'clone_voice') {
    const voiceUrl = await resolveMedia(A.voice_sample, 10);
    const ac = { format: A.format || 'mp3', voice: voiceUrl };
    const sp = Number(A.speed); const pt = Number(A.pitch);
    if (sp && sp !== 1) ac.speed = sp;
    if (pt && pt !== 1) ac.pitch = pt;
    const data = await api(M.clone, [
      { role: 'user', content: String(A.style || '') },
      { role: 'assistant', content: String(A.text || '') },
    ], { audio: ac, thinking: { type: 'disabled' } });
    const choice = firstChoice(data);
    const ao = messageOf(choice).audio || {};
    const ad = textOf(ao.data);
    if (!ad) {
      const mc = textOf(messageOf(choice).content);
      result = { ok: false, text: 'Voice clone failed: no audio' + (mc ? '\n' + mc.slice(0, 200) : '') };
    } else {
      const saved = await saveAudio(ad, 'voice_clone', A.format || 'mp3');
      result = { ok: true, text: 'Voice clone success (id=' + (ao.id || '') + ')' + '\nWrote: ' + saved.path + ' (' + saved.bytes + ' bytes)' + statsOf(data) };
    }
  } else {
    result = failLine('MiMo: unknown tool', CFG.tool);
  }
} catch (err) {
  result = failLine('MiMo failed', err && err.message);
}
return result;
`;

function maskKey(k) {
  if (!k) return '';
  return k.length > 8 ? k.slice(0, 3) + '****' + k.slice(-4) : '****';
}

function configOf(cfg) {
  return {
    apiKey: cfg.apiKey || '',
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

return {
  async apply(ctx) {
    const fs = ctx.get('fs');
    const codeRuntime = ctx.get('codeRuntime');
    const sandboxPolicy = ctx.get('sandboxPolicy');
    const systemPrompt = ctx.get('systemPrompt');
    const workspaceRoot = sandboxPolicy ? sandboxPolicy.workspaceRoot : undefined;
    const cwdOpts = workspaceRoot ? { cwd: workspaceRoot } : undefined;

    let configCache = null;
    let configTarget = null;

    async function target() {
      if (configTarget) return configTarget;
      if (!fs) throw new Error('fs service unavailable');
      configTarget = await fs.resolve(CONFIG_PATH, cwdOpts);
      return configTarget;
    }

    async function loadConfig() {
      if (configCache) return configCache;
      const t = await target();
      try {
        const info = await fs.stat(t);
        if (!info) configCache = {};
        else {
          const raw = await fs.readText(t);
          const parsed = JSON.parse(raw);
          configCache = parsed && typeof parsed === 'object' ? parsed : {};
        }
      } catch (err) {
        configCache = {};
      }
      return configCache;
    }

    async function saveConfig(next) {
      const t = await target();
      await fs.writeText(t, JSON.stringify(next, null, 2));
      configCache = next;
    }

    function publicView(cfg) {
      const c = configOf(cfg);
      return {
        ok: true,
        configured: !!c.apiKey,
        keyMasked: maskKey(c.apiKey),
        baseUrl: c.baseUrl,
        searchModel: c.searchModel,
        visionModel: c.visionModel,
        ttsModel: c.ttsModel,
        voiceDesignModel: c.voiceDesignModel,
        voiceCloneModel: c.voiceCloneModel,
        asrModel: c.asrModel,
        outputDir: c.outputDir,
      };
    }

    harness.handle('mimo-status', async () => {
      try {
        const view = publicView(await loadConfig());
        view.configPath = fs.processPath(await target());
        return view;
      } catch (err) {
        return { ok: false, error: String((err && err.message) || err) };
      }
    });

    harness.handle('mimo-save', async (args) => {
      try {
        const a = (args && typeof args === 'object') ? args : {};
        const cfg = await loadConfig();
        const next = configOf(cfg);
        if (typeof a.apiKey === 'string' && a.apiKey.trim()) next.apiKey = a.apiKey.trim();
        if (typeof a.baseUrl === 'string' && a.baseUrl.trim()) next.baseUrl = a.baseUrl.trim();
        if (typeof a.searchModel === 'string' && a.searchModel.trim()) next.searchModel = a.searchModel.trim();
        if (typeof a.visionModel === 'string' && a.visionModel.trim()) next.visionModel = a.visionModel.trim();
        if (typeof a.ttsModel === 'string' && a.ttsModel.trim()) next.ttsModel = a.ttsModel.trim();
        if (typeof a.voiceDesignModel === 'string' && a.voiceDesignModel.trim()) next.voiceDesignModel = a.voiceDesignModel.trim();
        if (typeof a.voiceCloneModel === 'string' && a.voiceCloneModel.trim()) next.voiceCloneModel = a.voiceCloneModel.trim();
        if (typeof a.asrModel === 'string' && a.asrModel.trim()) next.asrModel = a.asrModel.trim();
        if (typeof a.outputDir === 'string') next.outputDir = a.outputDir.trim();
        await saveConfig(next);
        const view = publicView(next);
        view.configPath = fs.processPath(await target());
        return view;
      } catch (err) {
        return { ok: false, error: String((err && err.message) || err) };
      }
    });

    harness.handle('mimo-clear', async () => {
      try {
        const cfg = await loadConfig();
        cfg.apiKey = '';
        await saveConfig(cfg);
        return { ok: true, configured: false };
      } catch (err) {
        return { ok: false, error: String((err && err.message) || err) };
      }
    });

    async function resolveAbs(p) {
      const t = await fs.resolve(String(p), cwdOpts);
      return fs.processPath(t);
    }

    async function resolveOutputDir(outputDir) {
      const cfg = configOf(await loadConfig());
      const od = (outputDir && String(outputDir).trim()) ? String(outputDir).trim() : (cfg.outputDir || '');
      if (!od) return workspaceRoot || '';
      if (/^([a-zA-Z]:|\/)/.test(od)) return od;
      try { return await resolveAbs(od); } catch (err) { return od; }
    }

    function normalizeArgv(toolName, args) {
      const a = (args && typeof args === 'object') ? Object.assign({}, args) : {};
      let mediaKey = '';
      if (toolName === 'understand_image') mediaKey = 'image';
      else if (toolName === 'understand_audio') mediaKey = 'audio';
      else if (toolName === 'transcribe_audio') mediaKey = 'audio';
      else if (toolName === 'understand_video') mediaKey = 'video';
      else if (toolName === 'clone_voice') mediaKey = 'voice_sample';
      if (mediaKey) {
        const v = a[mediaKey];
        if (v && typeof v === 'string' && !/^(data:|https?:)/i.test(v)) {
          a[mediaKey] = resolveAbs(v);
        }
      }
      return a;
    }

    async function runMimo(toolName, args, signal) {
      const cfg = configOf(await loadConfig());
      if (!cfg.apiKey) {
        return { ok: false, text: 'MiMo API Key 未配置：点击本插件卡片，或在 设置 → MiMo 中填写 API Key 并保存后再试。' };
      }
      if (!codeRuntime) {
        return { ok: false, text: 'MiMo: codeRuntime 服务不可用，无法发起 API 调用。' };
      }
      const normalized = await normalizeArgv(toolName, args);
      const payload = {
        apiKey: cfg.apiKey,
        baseUrl: cfg.baseUrl,
        models: {
          searchModel: cfg.searchModel,
          visionModel: cfg.visionModel,
          ttsModel: cfg.ttsModel,
          voiceDesignModel: cfg.voiceDesignModel,
          voiceCloneModel: cfg.voiceCloneModel,
          asrModel: cfg.asrModel,
        },
        outputDir: await resolveOutputDir(args && args.output_dir),
        tool: toolName,
        args: normalized,
      };
      const result = await codeRuntime.run({
        program: PROGRAM,
        bindings: [{ global: 'mimo', functions: { input: async () => payload } }],
        signal,
      });
      if (result.error) return { ok: false, text: 'MiMo 执行失败: ' + String(result.error.message || result.error.kind) };
      const v = result.value;
      if (v && typeof v === 'object' && typeof v.text === 'string') {
        return { ok: v.ok !== false, text: v.text };
      }
      return { ok: false, text: 'MiMo: 无输出' };
    }

    function defineTool(name, description, parameters, run) {
      return {
        name,
        description,
        parameters,
        output: {
          schema: { type: 'object', properties: { ok: { type: 'boolean', required: true }, text: { type: 'string', required: true } }, additionalProperties: false },
          render: (args, value) => {
            const text = (value && typeof value === 'object' && typeof value.text === 'string') ? value.text : String(value);
            return [{ type: 'text', text }];
          },
        },
        timeoutMs: 180000,
        execute: async (args, exec) => {
          try {
            return await run(args, exec ? exec.signal : undefined);
          } catch (err) {
            return { ok: false, text: 'MiMo: ' + String((err && err.message) || err) };
          }
        },
      };
    }

    const tools = [
      defineTool('mimo_web_search', '使用小米 MiMo 模型进行联网搜索并返回带引用来源的答案。参数：query 查询内容，max_results 最大结果数(默认50)，country/region/city 地域定位(默认China)，thinking 是否启用思考(默认true)。', {
        query: { type: 'string', description: '搜索查询内容', required: true },
        max_results: { type: 'number', description: '最大搜索结果数，默认 50', default: 50 },
        country: { type: 'string', description: '定位国家，默认 China', default: 'China' },
        region: { type: 'string', description: '可选：省份/地区' },
        city: { type: 'string', description: '可选：城市' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true', default: true },
      }, (args, signal) => runMimo('web_search', args, signal)),

      defineTool('mimo_understand_image', '使用小米 MiMo 视觉模型理解图片。参数：image 本地文件路径或 http(s) URL 或 data URL，question 提问(默认 Describe this image)，thinking 是否启用思考(默认 true)。', {
        image: { type: 'string', description: '图片路径(http/https URL、data URL 或本地绝对/相对路径)', required: true },
        question: { type: 'string', description: '对图的提问，默认 Describe this image', default: 'Describe this image' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true', default: true },
      }, (args, signal) => runMimo('understand_image', args, signal)),

      defineTool('mimo_understand_audio', '使用小米 MiMo 通用多模态模型理解音频内容并回答问题（这是什么声音/背景音乐风格/几个人说话等）。参数：audio 本地文件路径或 http(s) URL 或 data URL，question 提问(默认 Transcribe this audio)，thinking 默认 true。', {
        audio: { type: 'string', description: '音频路径(http/https URL、data URL 或本地绝对/相对路径)', required: true },
        question: { type: 'string', description: '对音频的提问，默认 Transcribe this audio', default: 'Transcribe this audio' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true', default: true },
      }, (args, signal) => runMimo('understand_audio', args, signal)),

      defineTool('mimo_transcribe_audio', '使用小米 MiMo 专用 ASR 模型(mimo-v2.5-asr)把语音转成文字（会议转写、歌词识别、方言转写、嘈杂环境）。注意：仅支持 wav/mp3 文件(Base64 ≤10MB)。参数：audio 音频路径或 URL，language 语言 auto/zh/en(默认 auto)。', {
        audio: { type: 'string', description: '音频路径(wav/mp3，≤10MB；本地绝对/相对路径、http(s) URL 或 data URL)', required: true },
        language: { type: 'string', enum: ['auto', 'zh', 'en'], description: '语言：auto/zh/en，默认 auto', default: 'auto' },
      }, (args, signal) => runMimo('transcribe_audio', args, signal)),

      defineTool('mimo_understand_video', '使用小米 MiMo 模型理解视频。参数：video 本地文件路径或 http(s) URL，question 提问(默认 Describe this video)，fps 采样帧率(0.1-10，默认2)，resolution 分辨率(default|max)，thinking 默认 true。', {
        video: { type: 'string', description: '视频路径(http/https URL 或本地绝对/相对路径)', required: true },
        question: { type: 'string', description: '对视频的提问，默认 Describe this video', default: 'Describe this video' },
        fps: { type: 'number', description: '采样帧率 0.1-10，默认 2', default: 2 },
        resolution: { type: 'string', enum: ['default', 'max'], description: '分辨率，默认 default', default: 'default' },
        thinking: { type: 'boolean', description: '是否启用思考模式，默认 true', default: true },
      }, (args, signal) => runMimo('understand_video', args, signal)),

      defineTool('mimo_tts', '使用小米 MiMo 语音合成(TTS)朗读文本，保存为音频文件并返回路径。参数：text 要朗读的文本，voice 预设声线(冰糖|茉莉|苏打|白桦|mimo_default|Mia|Chloe|Milo|Dean)，speed 语速(0.5-2.0)，pitch 音调(0.8-1.5)，format mp3|wav，output_dir 输出目录(默认工作区)。', {
        text: { type: 'string', description: '要朗读的文本', required: true },
        voice: { type: 'string', description: '预设声线：冰糖(甜美女声)/茉莉(清新女声)/苏打(活力女声)/白桦(沉稳男声)/mimo_default(通用)/Mia/Chloe(英文女声)/Milo/Dean(英文男声)', default: 'mimo_default' },
        speed: { type: 'number', description: '语速 0.5-2.0，默认 1.0', default: 1.0 },
        pitch: { type: 'number', description: '音调 0.8-1.5，默认 1.0', default: 1.0 },
        format: { type: 'string', enum: ['mp3', 'wav'], description: '输出格式，默认 mp3', default: 'mp3' },
        output_dir: { type: 'string', description: '输出目录，绝对或相对路径，默认工作区根目录；调用语音生成时必须显式传入' },
      }, (args, signal) => runMimo('synthesize_speech', args, signal)),

      defineTool('mimo_design_voice', '小米 MiMo 台词设计+语音合成：为文本设计合适的朗读风格(可先优化文本)并合成音频，返回文件路径。参数：text 文本，optimize_text_preview 是否返回优化后的文本，speed/pitch/format/output_dir 同上。', {
        text: { type: 'string', description: '要朗读/设计的文本', required: true },
        optimize_text_preview: { type: 'boolean', description: '返回优化后的文本预览，默认 false', default: false },
        speed: { type: 'number', description: '语速 0.5-2.0，默认 1.0', default: 1.0 },
        pitch: { type: 'number', description: '音调 0.8-1.5，默认 1.0', default: 1.0 },
        format: { type: 'string', enum: ['mp3', 'wav'], description: '输出格式，默认 mp3', default: 'mp3' },
        output_dir: { type: 'string', description: '输出目录，绝对或相对路径，默认工作区根目录；调用语音生成时必须显式传入' },
      }, (args, signal) => runMimo('design_voice', args, signal)),

      defineTool('mimo_clone_voice', '使用一个音频样本克隆声线并合成指定文本的语音，保存为音频文件并返回路径。参数：voice_sample 样音文件路径/URL/data URL(≤10MB)，text 要合成的文本，style 可选风格指令，speed/pitch/format/output_dir 同上。', {
        voice_sample: { type: 'string', description: '声音样本音频路径(http/https URL、data URL 或本地绝对/相对路径，≤10MB)', required: true },
        text: { type: 'string', description: '要合成的文本', required: true },
        style: { type: 'string', description: '可选风格指令' },
        speed: { type: 'number', description: '语速 0.5-2.0，默认 1.0', default: 1.0 },
        pitch: { type: 'number', description: '音调 0.8-1.5，默认 1.0', default: 1.0 },
        format: { type: 'string', enum: ['mp3', 'wav'], description: '输出格式，默认 mp3', default: 'mp3' },
        output_dir: { type: 'string', description: '输出目录，绝对或相对路径，默认工作区根目录；调用语音生成时必须显式传入' },
      }, (args, signal) => runMimo('clone_voice', args, signal)),
    ];

    for (const tool of tools) {
      harness.registerTool(ctx, harness.defineTool(tool));
    }

    if (systemPrompt !== undefined) {
      systemPrompt.section({ name: 'mimo-tools-usage', order: 500, text: USAGE_RULES });
    }
  },
};
