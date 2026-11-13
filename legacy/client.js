// ============================================================================
// MiMo Cordis Plugin — CLIENT half
// Paste this entire file body into `code.client` of the SAME Cordis package
// as host.js (define one Package with both halves).
// (Plain JavaScript, function body only — React.createElement only, no JSX.)
// ============================================================================
function StatusLine(props) {
  const cfg = props.cfg;
  const text = cfg && cfg.configured ? '已配置密钥 ' + (cfg.keyMasked || '') : '未配置 API Key';
  const color = cfg && cfg.configured ? '#3fb56b' : '#e0a23c';
  return React.createElement('div', { style: { fontSize: 12, padding: '6px 8px', borderRadius: 6, background: 'rgba(128,128,128,0.08)', margin: '6px 0' } },
    React.createElement('span', { style: { color, fontWeight: 600 } }, text),
    cfg && cfg.configPath ? React.createElement('div', { style: { fontSize: 11, opacity: 0.6, marginTop: 2, wordBreak: 'break-all' } }, '配置文件: ' + cfg.configPath) : null,
  );
}

function Field(props) {
  return React.createElement('div', { style: { margin: '10px 0' } },
    React.createElement('label', { style: { display: 'block', fontSize: 12, opacity: 0.8, marginBottom: 4 } }, props.label),
    React.createElement('input', {
      value: props.value,
      type: props.type || 'text',
      placeholder: props.placeholder || '',
      style: { width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.35)', background: 'transparent', color: 'inherit' },
      onChange: (e) => props.onChange(e.target.value),
    }),
    props.hint ? React.createElement('div', { style: { fontSize: 11, opacity: 0.55, marginTop: 2 } }, props.hint) : null,
  );
}

function MimoForm(props) {
  const cfg = props.cfg || {};
  const [key, setKey] = React.useState('');
  const [baseUrl, setBaseUrl] = React.useState(cfg.baseUrl || '');
  const [searchModel, setSearchModel] = React.useState(cfg.searchModel || '');
  const [visionModel, setVisionModel] = React.useState(cfg.visionModel || '');
  const [ttsModel, setTtsModel] = React.useState(cfg.ttsModel || '');
  const [voiceDesignModel, setVoiceDesignModel] = React.useState(cfg.voiceDesignModel || '');
  const [voiceCloneModel, setVoiceCloneModel] = React.useState(cfg.voiceCloneModel || '');
  const [asrModel, setAsrModel] = React.useState(cfg.asrModel || '');
  const [outputDir, setOutputDir] = React.useState(cfg.outputDir || '');
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState('');

  React.useEffect(() => {
    const c = props.cfg || {};
    setBaseUrl(c.baseUrl || '');
    setSearchModel(c.searchModel || '');
    setVisionModel(c.visionModel || '');
    setTtsModel(c.ttsModel || '');
    setVoiceDesignModel(c.voiceDesignModel || '');
    setVoiceCloneModel(c.voiceCloneModel || '');
    setAsrModel(c.asrModel || '');
    setOutputDir(c.outputDir || '');
  }, [props.cfg]);

  const onSave = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await host.call('mimo-save', {
        apiKey: key.trim() ? key.trim() : null,
        baseUrl: baseUrl.trim() || null,
        searchModel: searchModel.trim() || null,
        visionModel: visionModel.trim() || null,
        ttsModel: ttsModel.trim() || null,
        voiceDesignModel: voiceDesignModel.trim() || null,
        voiceCloneModel: voiceCloneModel.trim() || null,
        asrModel: asrModel.trim() || null,
        outputDir: outputDir.trim() || null,
      });
      if (r && r.ok) {
        setMsg('✔ 已保存');
        setKey('');
        if (props.onSaved) props.onSaved(r);
      } else {
        setMsg('保存失败: ' + ((r && r.error) || '未知错误'));
      }
    } catch (e) {
      setMsg('保存失败: ' + String((e && e.message) || e));
    }
    setBusy(false);
  };

  const onClear = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await host.call('mimo-clear', {});
      if (r && r.ok) {
        setMsg('已清除密钥');
        if (props.onSaved) props.onSaved({ configured: false });
      } else {
        setMsg('清除失败: ' + ((r && r.error) || '未知错误'));
      }
    } catch (e) {
      setMsg('清除失败: ' + String((e && e.message) || e));
    }
    setBusy(false);
  };

  const btn = { padding: '7px 14px', borderRadius: 6, border: 'none', background: 'rgba(128,128,128,0.18)', color: 'inherit', cursor: busy ? 'wait' : 'pointer', fontSize: 13 };
  const ghost = Object.assign({}, btn, { background: 'transparent', border: '1px solid rgba(128,128,128,0.4)' });

  return React.createElement('div', { style: { maxWidth: 560 } },
    React.createElement(Field, { label: 'MiMo API Key（小米大模型开放平台，需开通 mimo-v2.5 系列）', value: key, type: 'password', placeholder: cfg.configured ? '已保存 ' + (cfg.keyMasked || '') + ' —— 留空保持不变' : '粘贴你的 API Key', onChange: setKey }),
    React.createElement(Field, { label: 'Base URL', value: baseUrl, placeholder: 'https://api.xiaomimimo.com/v1', onChange: setBaseUrl }),
    React.createElement(Field, { label: '搜索模型', value: searchModel, placeholder: 'mimo-v2.5-pro', onChange: setSearchModel }),
    React.createElement(Field, { label: '视觉/音频/视频模型', value: visionModel, placeholder: 'mimo-v2.5', onChange: setVisionModel }),
    React.createElement(Field, { label: '语音转写模型(ASR)', value: asrModel, placeholder: 'mimo-v2.5-asr', onChange: setAsrModel }),
    React.createElement(Field, { label: '语音合成模型', value: ttsModel, placeholder: 'mimo-v2.5-tts', onChange: setTtsModel }),
    React.createElement(Field, { label: '音色设计模型', value: voiceDesignModel, placeholder: 'mimo-v2.5-tts-voicedesign', onChange: setVoiceDesignModel }),
    React.createElement(Field, { label: '音色克隆模型', value: voiceCloneModel, placeholder: 'mimo-v2.5-tts-voiceclone', onChange: setVoiceCloneModel }),
    React.createElement(Field, { label: '默认输出目录', value: outputDir, placeholder: '留空 = 工作区根目录', hint: 'TTS / 音色设计 / 音色克隆生成的音频保存到该目录（绝对路径或工作区相对路径）', onChange: setOutputDir }),
    React.createElement('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 } },
      React.createElement('button', { onClick: onSave, disabled: busy, style: btn }, busy ? '保存中…' : '保存设置'),
      cfg.configured ? React.createElement('button', { onClick: onClear, disabled: busy, style: ghost }, '清除密钥') : null,
      msg ? React.createElement('span', { style: { fontSize: 12, opacity: 0.85 } }, msg) : null,
    ),
  );
}

function MimoSection() {
  const [cfg, setCfg] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    let alive = true;
    host.call('mimo-status').then((r) => {
      if (!alive) return;
      if (r && r.ok) setCfg(r);
      else setError((r && r.error) || '读取配置失败');
      setLoading(false);
    }).catch((e) => {
      if (!alive) return;
      setError(String((e && e.message) || e));
      setLoading(false);
    });
    return () => { alive = false; };
  }, []);
  return React.createElement('div', { style: { maxWidth: 600, padding: '4px 0' } },
    React.createElement('div', { style: { fontSize: 16, fontWeight: 600, margin: '0 0 4px' } }, '小米 MiMo'),
    React.createElement('div', { style: { fontSize: 12, opacity: 0.7, marginBottom: 10 } }, '将 MiMo MCP Server 移植为原生工具：mimo_web_search / mimo_understand_image / mimo_understand_audio / mimo_transcribe_audio / mimo_understand_video / mimo_tts / mimo_design_voice / mimo_clone_voice。首次使用请填写 API Key 并保存。'),
    error ? React.createElement('div', { style: { fontSize: 12, color: '#e0a23c', marginBottom: 8 } }, error) : null,
    loading ? React.createElement('div', { style: { fontSize: 12, opacity: 0.6 } }, '加载中…') : React.createElement(MimoForm, { cfg, onSaved: setCfg }),
  );
}

function MimoCard() {
  const [cfg, setCfg] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    let alive = true;
    host.call('mimo-status').then((r) => {
      if (!alive) return;
      setCfg(r && r.ok ? r : null);
      setLoading(false);
    }).catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const needSetup = !loading && cfg && !cfg.configured;
  return React.createElement('div', { style: { maxWidth: 600, padding: '4px 2px' } },
    React.createElement('div', { style: { fontSize: 14, fontWeight: 600, marginBottom: 4 } }, 'MiMo 工具插件'),
    React.createElement('div', { style: { fontSize: 12, opacity: 0.7, marginBottom: 8 } }, '已注册 8 个 MiMo 原生工具：联网搜索 / 图片·视频理解 / 音频理解·转写 / 语音合成(TTS) / 音色设计 / 音色克隆。'),
    loading ? React.createElement('div', { style: { fontSize: 12, opacity: 0.6 } }, '加载中…')
      : needSetup ? React.createElement('div', null,
          React.createElement('div', { style: { fontSize: 12, color: '#e0a23c', marginBottom: 6, fontWeight: 600 } }, '首次使用：请填写小米 MiMo API Key 并保存。'),
          React.createElement(MimoForm, { cfg, onSaved: setCfg }),
        )
      : React.createElement('div', null,
          React.createElement(StatusLine, { cfg }),
          React.createElement('div', { style: { fontSize: 11, opacity: 0.6, marginTop: 4 } }, '可以随时在 设置 → MiMo 中修改配置。'),
        ),
  );
}

return {
  async apply(ctx) {
    const slots = ctx.get('slots');
    if (slots === undefined) return;
    slots.inject('settings.section', () => slots.register(
      { name: 'settings.section', id: 'mimo', order: 30, label: 'MiMo' },
      () => React.createElement(MimoSection),
    ));
    slots.inject('tool.view.cordis', () => slots.register(
      { name: 'tool.view.cordis', key: 'self' },
      () => React.createElement(MimoCard),
    ));
  },
};
