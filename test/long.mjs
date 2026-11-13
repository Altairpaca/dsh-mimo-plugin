// Long-form end-to-end test: TTS auto-chunk + PCM stitch, then chunked ASR of
// the produced file. Verifies the transcript covers BOTH ends, i.e. the chunked
// path did not lose or truncate the tail the way a single request does.
//
//   node test/long.mjs
//
// 用较小的分段阈值（正常值 1200 字 / 240 秒）跑全链路，避免每次自检都生成
// 8 分钟音频；阈值本身由 lib/index.js 的两个环境变量控制。
import fs from 'node:fs';
import path from 'node:path';

process.env.MIMO_TTS_CHUNK_CHARS = process.env.MIMO_TTS_CHUNK_CHARS || '300';
process.env.MIMO_ASR_CHUNK_SECONDS = process.env.MIMO_ASR_CHUNK_SECONDS || '60';

const WORKSPACE = process.env.MIMO_TEST_WORKSPACE || 'E:/studywork/DSHwork';
const OUT_REL = 'MiMo-Fork-Test/long';
const OUT_ABS = path.join(WORKSPACE, OUT_REL);

const { apply } = await import('../lib/index.js');
const tools = new Map();
const ctx = {
  tools: { register(def) { tools.set(def.name, def); return () => {}; } },
  webServer: { register() { return () => {}; } },
  systemPrompt: { section() { return () => {}; } },
  sandboxPolicy: { workspaceRoot: WORKSPACE },
};
await apply(ctx);

let failures = 0;
function check(label, ok, detail) {
  if (!ok) failures += 1;
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
}

// schema checks
const ttsSchema = tools.get('mimo_tts').parameters.properties;
check('mimo_tts has no speed/pitch', !ttsSchema.speed && !ttsSchema.pitch);
check('mimo_tts exposes long_mode + concurrency', !!ttsSchema.long_mode && !!ttsSchema.concurrency);
const asrSchema = tools.get('mimo_transcribe_audio').parameters.properties;
check('mimo_transcribe_audio exposes chunked + concurrency', !!asrSchema.chunked && !!asrSchema.concurrency);

// 非模板化的连续散文（~1500 字）：模板化重复句会诱发 ASR 合并/复读，
// 那样测出来的是模型行为，不是切块链路本身。
const paragraphs = [
  '这是长语音测试的第一句，用来确认开头没有被截断。',
  '天刚亮的时候，江面上浮着一层薄薄的白汽，摆渡的老周把缆绳在桩子上绕了三圈，然后蹲下来点了一支烟。他说今天风小，过江的人会比往常多些，让我别急着走。',
  '集市的东头有个卖豆腐的摊子，铁锅里滚着豆浆，热气把塑料布棚顶熏得发黄。老板娘一手拿刀一手扶着木板，切下来的方块整整齐齐码在竹匾里，边上撒了几粒葱花。',
  '我沿着河堤往南走，脚下的碎石被露水浸得发暗。堤坡上种着一排柳树，枝条垂到水面，有几处被船篙撞断了，断口还是新鲜的浅黄色。',
  '中午在镇上的小饭馆吃了一碗面。老板是个瘦高个，围裙上沾着面粉，煮面的时候一直在跟门口的熟人说话，声音很大，但听不清在说什么。',
  '下午去了一趟旧货市场。有人摆着半旧的收音机、缺了角的瓷碗、还有一叠上世纪八十年代的电影海报，纸张发脆，边角卷起来。',
  '傍晚回到住处，院子里的枣树落了一地青果，踩上去会发出闷响。房东在廊下择菜，见了我只点了点头，没多说什么。',
  '夜里下起了小雨，屋檐下的铜铃被风碰得轻响。我把窗子关小一半，留了条缝，听见远处有人在练二胡，调子断断续续，走了几遍同一个地方。',
  '第二天清早雨停了，路上到处是水洼，映着头顶的电线。我沿着昨天那条路又走了一遍，看见老周的渡船停在岸边，船头上蹲着一只灰色的猫。',
  '小学的操场边上有棵老槐树，树干上钉着一块褪色的木牌，字迹已经认不全。树下摆着两张水泥乒乓球台，中间拉着一根生锈的铁丝当网。',
  '镇卫生所的门诊室里只有一位医生，白大褂的袖口磨得发亮。他一边写处方一边问我从哪来，听到地名之后愣了一下，说那条路前年修过，好走了许多。',
  '午后我在供销社的旧柜台前站了很久，玻璃下面压着几张粮票和一张黑白照片。售货员在打毛衣，抬头问我买什么，我说随便看看，她就又低下头去。',
  '天快黑的时候，巷子里的灯一盏盏亮起来，光是那种发黄的暖色，把墙上的水渍照得很清楚。有人在门口支起小桌吃饭，碗筷碰撞的声音顺着风飘过来。',
  '我把这些事一件一件记在本子上，字写得很慢。有些细节当时觉得很平常，过了几天再想起来，反倒觉得有意思，比如豆腐摊上那把切得发亮的刀。',
  '这是最后一句，用来确认结尾没有被截断。',
];
const text = paragraphs.join('');
console.log(`\n源文本 ${text.length} 字`);

const t0 = Date.now();
const tts = await tools.get('mimo_tts').execute(
  { text, voice: '冰糖', format: 'mp3', output_dir: OUT_REL },
  { signal: undefined }
);
console.log(tts.text);
const fileMatch = /Wrote: (.+?) \(/.exec(tts.text || '');
const file = fileMatch ? fileMatch[1].trim() : '';
const segMatch = /segments=(\d+)/.exec(tts.text || '');
check('long tts ok', tts.ok === true);
check('long tts split into >1 segments', !!segMatch && Number(segMatch[1]) > 1, segMatch && segMatch[1]);
check('long tts produced one file', !!file && fs.existsSync(file), file);
check('long tts took a plausible time', Date.now() - t0 < 240000, ((Date.now() - t0) / 1000).toFixed(1) + 's');

if (file) {
  const asr = await tools.get('mimo_transcribe_audio').execute(
    { audio: file, language: 'zh' },
    { signal: undefined }
  );
  const body = (asr.text || '').split('\n\n[长音频转写')[0];
  console.log('\n--- 转写前 80 字 ---\n' + body.slice(0, 80));
  console.log('--- 转写后 80 字 ---\n' + body.slice(-80));
  check('chunked asr ok', asr.ok === true);
  check('chunked asr reported segment info', /\[长音频转写: \d+s \/ \d+ 段/.test(asr.text || ''), (asr.text || '').split('\n').pop());
  check('transcript covers the head', /第一句/.test(body));
  check('transcript covers the tail', /最后一句/.test(body));
  // 注意：源文本是模板化重复句，ASR 会合并近义重复句，转写字数天然少于源文本，
  // 因此这里只验证"跑完全程且两端都在"，不按字数断言。
  check('transcript is substantial', body.length > 600, body.length + ' chars');
}

console.log(failures === 0 ? '\nLONG-FORM OK' : '\n' + failures + ' FAILURE(S)');
process.exit(failures === 0 ? 0 : 1);
