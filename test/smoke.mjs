// Smoke test for the local MiMo fork — loads the real plugin module, stubs the
// Cordis context, and exercises the tools + config routes against the live API
// using ~/.dsh/mimo-config.json. Costs a few API tokens per run.
//
//   node test/smoke.mjs            # full run (asr + design + tts + models)
//   node test/smoke.mjs --offline  # routes/config only, no chat/completions calls
//
import fs from 'node:fs';
import path from 'node:path';

const OFFLINE = process.argv.includes('--offline');
const WORKSPACE = process.env.MIMO_TEST_WORKSPACE || 'E:/studywork/DSHwork';
const OUT_REL = 'MiMo-Fork-Test';
const OUT_ABS = path.join(WORKSPACE, OUT_REL);

const { apply, inject } = await import('../lib/index.js');
const tools = new Map();
const routes = new Map();
const promptSections = [];
let failures = 0;

const ctx = {
  tools: { register(def) { tools.set(def.name, def); return () => {}; } },
  webServer: { register(entry) { routes.set(entry.path, entry.handler); return () => {}; } },
  systemPrompt: { section(entry) { promptSections.push(entry); return () => {}; } },
  sandboxPolicy: { workspaceRoot: WORKSPACE },
};

await apply(ctx);

check('host exports named inject', Array.isArray(inject) && inject.includes('tools') && inject.includes('webServer'),
  JSON.stringify(inject));

function check(label, ok, detail) {
  if (!ok) failures += 1;
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
}

async function callTool(name, args) {
  const def = tools.get(name);
  if (!def) throw new Error('tool not registered: ' + name);
  return def.execute(args, { signal: undefined });
}

async function callRoute(p, query) {
  const handler = routes.get(p);
  if (!handler) return { status: 0, body: '(route missing)' };
  const captured = { status: 200, body: '' };
  const res = {
    writeHead(status) { captured.status = status; },
    end(text) { captured.body = String(text || ''); },
  };
  const req = { method: 'GET', url: p + (query || '') };
  await handler(req, res);
  return captured;
}

// --- 1. registration surface ------------------------------------------------
check('9 tools registered', tools.size === 9, [...tools.keys()].join(','));
for (const name of ['mimo_list_models', 'mimo_transcribe_audio', 'mimo_design_voice', 'mimo_tts']) {
  check('tool present: ' + name, tools.has(name));
}
check('usage-rules prompt section', promptSections.some((s) => s.name === 'mimo-tools-usage'));
check('route /mimo-config/status', routes.has('/mimo-config/status'));
check('route /mimo-config/save', routes.has('/mimo-config/save'));
check('route /mimo-config/models', routes.has('/mimo-config/models'));

// --- 2. config routes ------------------------------------------------------
const status = await callRoute('/mimo-config/status');
let view = {};
try { view = JSON.parse(status.body); } catch { /* ignore */ }
check('status route ok', status.status === 200 && view.ok === true);
check('status hides key', typeof view.keyMasked === 'string' && view.keyMasked.indexOf('****') >= 0 && !String(view.apiKey || '').length);
check('status exposes presets', Array.isArray(view.baseUrlPresets) && view.baseUrlPresets.length >= 4,
  (view.baseUrlPresets || []).map((p) => p.id).join(','));

// --- 3. model list ---------------------------------------------------------
const modelsRes = await callRoute('/mimo-config/models');
let models = {};
try { models = JSON.parse(modelsRes.body); } catch { /* ignore */ }
check('models route ok', models.ok === true, models.error || '');
check('models non-empty', Array.isArray(models.models) && models.models.length > 0, (models.models || []).length + ' models');
if (models.models) console.log('      models: ' + models.models.join(', '));

if (OFFLINE) {
  fs.rmSync(OUT_ABS, { recursive: true, force: true });
  console.log(failures === 0 ? '\nOFFLINE OK' : '\n' + failures + ' FAILURE(S)');
  process.exit(failures === 0 ? 0 : 1);
}

// --- 4. output_dir: relative path resolves under the workspace --------------
const tts = await callTool('mimo_tts', { text: '分叉自检。', voice: '茉莉', output_dir: OUT_REL });
check('tts ok', tts.ok === true, tts.text && tts.text.split('\n')[0]);
const ttsPath = (tts.text || '').match(/Wrote: (.+?) \(/);
const ttsFile = ttsPath ? ttsPath[1].trim() : '';
check('tts honours relative output_dir', !!ttsFile && path.resolve(ttsFile).startsWith(path.resolve(OUT_ABS)),
  ttsFile || '(no path)');
check('tts file exists', !!ttsFile && fs.existsSync(ttsFile));

// --- 5. ASR (was 400 before the fix) --------------------------------------
if (ttsFile) {
  const asr = await callTool('mimo_transcribe_audio', { audio: ttsFile, language: 'zh' });
  check('asr ok', asr.ok === true, asr.text && asr.text.split('\n')[0]);
  check('asr returns text', asr.ok === true && /自检|分叉/.test(asr.text || ''), (asr.text || '').slice(0, 80));
}

// --- 6. voice design (was 400 before the fix) ------------------------------
const design = await callTool('mimo_design_voice', {
  text: '今晚的星空特别安静。',
  style: '温柔治愈的深夜电台女声，语速偏慢',
  output_dir: OUT_REL,
});
check('design ok', design.ok === true, design.text && design.text.split('\n')[0]);
const dvPath = (design.text || '').match(/Wrote: (.+?) \(/);
check('design wrote audio', !!dvPath && fs.existsSync(dvPath[1].trim()), dvPath ? dvPath[1].trim() : '(no path)');

// 官方 audio.optimize_text_preview：文本可省略，由模型生成朗读稿
const preview = await callTool('mimo_design_voice', {
  text: '',
  style: '四十多岁的中年男性，声音低沉沙哑，语速很慢',
  optimize_text_preview: true,
  output_dir: OUT_REL,
});
check('design preview without text ok', preview.ok === true, (preview.text || '').split('\n')[0]);

// --- 6b. voice clone（去掉 speed/pitch 后仍可用）---------------------------
if (ttsFile) {
  const clone = await callTool('mimo_clone_voice', {
    voice_sample: ttsFile,
    text: '克隆链路自检。',
    style: '平静地说',
    output_dir: OUT_REL,
  });
  check('clone ok', clone.ok === true, (clone.text || '').split('\n')[0]);
}

// --- 6c. schema / 超时（本次"相关优化"的契约）------------------------------
const designSchema = tools.get('mimo_design_voice').parameters.properties;
check('design has no speed/pitch', !designSchema.speed && !designSchema.pitch);
check('design exposes style + optimize_text_preview', !!designSchema.style && !!designSchema.optimize_text_preview);
const cloneSchema = tools.get('mimo_clone_voice').parameters.properties;
check('clone has no speed/pitch', !cloneSchema.speed && !cloneSchema.pitch);
check('long tools use 600s timeout',
  tools.get('mimo_tts').timeoutMs === 600000 && tools.get('mimo_transcribe_audio').timeoutMs === 600000,
  String(tools.get('mimo_tts').timeoutMs));

// --- 6e. 多模态理解（只有 --media 才跑，避免每次自检都烧 token）-----------
if (process.argv.includes('--media')) {
  const imgPath = process.env.MIMO_TEST_IMAGE || path.join(WORKSPACE, 'plugins/DSH-memory/docs/images/记忆tab.png');
  if (fs.existsSync(imgPath)) {
    const img = await callTool('mimo_understand_image', { image: imgPath, question: '用一句中文说明这是什么界面。' });
    check('understand_image ok', img.ok === true && (img.text || '').length > 5, (img.text || '').slice(0, 60));
  }
  if (ttsFile) {
    const au = await callTool('mimo_understand_audio', { audio: ttsFile, question: '逐字转写这段音频。', thinking: false });
    check('understand_audio ok', au.ok === true && /自检|分叉|自剪/.test(au.text || ''), (au.text || '').slice(0, 60));
  }
}

// --- 7. list_models tool ---------------------------------------------------
const list = await callTool('mimo_list_models', {});
check('list_models tool ok', list.ok === true, (list.text || '').split('\n')[0]);
check('list_models shows presets', /token-plan-cn\.xiaomimimo\.com/.test(list.text || ''));

// --- 8. bad base URL surfaces the HTTP error instead of a fake success -----
const bad = await callTool('mimo_list_models', { base_url: 'https://token-plan-cn.xiaomimimo.com/v1', show_presets: false });
check('wrong-plan endpoint reports auth error (expected without tp- key)',
  bad.ok === false && /40[0-9]/.test(bad.text || ''), (bad.text || '').slice(0, 120));

for (const f of fs.existsSync(OUT_ABS) ? fs.readdirSync(OUT_ABS) : []) {
  console.log('      artifact: ' + path.join(OUT_ABS, f));
}

console.log(failures === 0 ? '\nALL SMOKE CHECKS PASSED' : '\n' + failures + ' FAILURE(S)');
process.exit(failures === 0 ? 0 : 1);
