window.__ModuleLoader__.load({
	id: "@yyfather/dsh-mimo-plugin",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;

		const React = require("react");

		// Config routes are same-origin (host profile plugin registers them):
		// GET /mimo-config/status → public view (key masked)
		// POST /mimo-config/save   → merge + persist, returns public view
		function statusUrl() { return "/mimo-config/status"; }
		function saveUrl() { return "/mimo-config/save"; }

		function StatusLine(props) {
			var cfg = props.cfg;
			var text = cfg && cfg.configured ? "已配置密钥 " + (cfg.keyMasked || "") : "未配置 API Key";
			var color = cfg && cfg.configured ? "#3fb56b" : "#e0a23c";
			return React.createElement("div", { style: { fontSize: 12, padding: "6px 8px", borderRadius: 6, background: "rgba(128,128,128,0.08)", margin: "6px 0" } },
				React.createElement("span", { style: { color: color, fontWeight: 600 } }, text),
				cfg && cfg.apiKeyFromEnv ? React.createElement("div", { style: { fontSize: 11, opacity: 0.6, marginTop: 2 } }, "（密钥来自环境变量 XIAOMI_API_KEY）") : null,
				cfg && cfg.configPath ? React.createElement("div", { style: { fontSize: 11, opacity: 0.6, marginTop: 2, wordBreak: "break-all" } }, "配置文件: " + cfg.configPath) : null
			);
		}

		function Field(props) {
			return React.createElement("div", { style: { margin: "10px 0" } },
				React.createElement("label", { style: { display: "block", fontSize: 12, opacity: 0.8, marginBottom: 4 } }, props.label),
				React.createElement("input", {
					value: props.value,
					type: props.type || "text",
					placeholder: props.placeholder || "",
					style: { width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 6, border: "1px solid rgba(128,128,128,0.35)", background: "transparent", color: "inherit" },
					onChange: function (e) { props.onChange(e.target.value); }
				}),
				props.hint ? React.createElement("div", { style: { fontSize: 11, opacity: 0.55, marginTop: 2 } }, props.hint) : null
			);
		}

		function MimoForm(props) {
			var cfg = props.cfg || {};
			var key = React.useState("");
			var baseUrl = React.useState(cfg.baseUrl || "");
			var searchModel = React.useState(cfg.searchModel || "");
			var visionModel = React.useState(cfg.visionModel || "");
			var ttsModel = React.useState(cfg.ttsModel || "");
			var voiceDesignModel = React.useState(cfg.voiceDesignModel || "");
			var voiceCloneModel = React.useState(cfg.voiceCloneModel || "");
			var asrModel = React.useState(cfg.asrModel || "");
			var outputDir = React.useState(cfg.outputDir || "");
			var busy = React.useState(false);
			var msg = React.useState("");
			var setKey = key[1], setBaseUrl = baseUrl[1], setSearchModel = searchModel[1], setVisionModel = visionModel[1], setTtsModel = ttsModel[1], setVoiceDesignModel = voiceDesignModel[1], setVoiceCloneModel = voiceCloneModel[1], setAsrModel = asrModel[1], setOutputDir = outputDir[1], setBusy = busy[1], setMsg = msg[1];

			React.useEffect(function () {
				var c = props.cfg || {};
				setBaseUrl(c.baseUrl || "");
				setSearchModel(c.searchModel || "");
				setVisionModel(c.visionModel || "");
				setTtsModel(c.ttsModel || "");
				setVoiceDesignModel(c.voiceDesignModel || "");
				setVoiceCloneModel(c.voiceCloneModel || "");
				setAsrModel(c.asrModel || "");
				setOutputDir(c.outputDir || "");
			}, [props.cfg]);

			function onSave() {
				setBusy(true);
				setMsg("");
				fetch(saveUrl(), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						apiKey: key[0].trim() ? key[0].trim() : null,
						baseUrl: baseUrl[0].trim() || null,
						searchModel: searchModel[0].trim() || null,
						visionModel: visionModel[0].trim() || null,
						ttsModel: ttsModel[0].trim() || null,
						voiceDesignModel: voiceDesignModel[0].trim() || null,
						voiceCloneModel: voiceCloneModel[0].trim() || null,
						asrModel: asrModel[0].trim() || null,
						outputDir: outputDir[0].trim() || null
					})
				})
					.then(function (r) { return r.json(); })
					.then(function (r) {
						if (r && r.ok) { setMsg("✔ 已保存"); setKey(""); if (props.onSaved) props.onSaved(r); }
						else setMsg("保存失败: " + ((r && r.error) || "未知错误"));
					})
					.catch(function (e) { setMsg("保存失败: " + String((e && e.message) || e)); })
					.finally(function () { setBusy(false); });
			}

			var btn = { padding: "7px 14px", borderRadius: 6, border: "none", background: "rgba(128,128,128,0.18)", color: "inherit", cursor: busy[0] ? "wait" : "pointer", fontSize: 13 };

			return React.createElement("div", { style: { maxWidth: 560 } },
				React.createElement(Field, { label: "MiMo API Key（小米大模型开放平台，需开通 mimo-v2.5 系列）", value: key[0], type: "password", placeholder: cfg.configured ? "已保存 " + (cfg.keyMasked || "") + " —— 留空保持不变" : "粘贴你的 API Key", onChange: setKey }),
				React.createElement(Field, { label: "Base URL", value: baseUrl[0], placeholder: "https://api.xiaomimimo.com/v1", onChange: setBaseUrl }),
				React.createElement(Field, { label: "搜索模型", value: searchModel[0], placeholder: "mimo-v2.5-pro", onChange: setSearchModel }),
				React.createElement(Field, { label: "视觉/音频/视频模型", value: visionModel[0], placeholder: "mimo-v2.5", onChange: setVisionModel }),
				React.createElement(Field, { label: "语音转写模型(ASR)", value: asrModel[0], placeholder: "mimo-v2.5-asr", onChange: setAsrModel }),
				React.createElement(Field, { label: "语音合成模型", value: ttsModel[0], placeholder: "mimo-v2.5-tts", onChange: setTtsModel }),
				React.createElement(Field, { label: "音色设计模型", value: voiceDesignModel[0], placeholder: "mimo-v2.5-tts-voicedesign", onChange: setVoiceDesignModel }),
				React.createElement(Field, { label: "音色克隆模型", value: voiceCloneModel[0], placeholder: "mimo-v2.5-tts-voiceclone", onChange: setVoiceCloneModel }),
				React.createElement(Field, { label: "默认输出目录", value: outputDir[0], placeholder: "留空 = 工作区根目录", hint: "TTS / 音色设计 / 音色克隆生成的音频保存到该目录（绝对路径或工作区相对路径）", onChange: setOutputDir }),
				React.createElement("div", { style: { display: "flex", gap: 8, alignItems: "center", marginTop: 12 } },
					React.createElement("button", { onClick: onSave, disabled: busy[0], style: btn }, busy[0] ? "保存中…" : "保存设置"),
					msg[0] ? React.createElement("span", { style: { fontSize: 12, opacity: 0.85 } }, msg[0]) : null
				)
			);
		}

		function MimoSection() {
			var cfg = React.useState(null);
			var loading = React.useState(true);
			var setCfg = cfg[1], setLoading = loading[1];
			React.useEffect(function () {
				var alive = true;
				fetch(statusUrl())
					.then(function (r) { return r.json(); })
					.then(function (r) { if (alive) { setCfg(r && r.ok ? r : null); setLoading(false); } })
					.catch(function () { if (alive) setLoading(false); });
				return function () { alive = false; };
			}, []);
			return React.createElement("div", { style: { maxWidth: 600, padding: "4px 0" } },
				React.createElement("div", { style: { fontSize: 16, fontWeight: 600, margin: "0 0 4px" } }, "小米 MiMo"),
				React.createElement("div", { style: { fontSize: 12, opacity: 0.7, marginBottom: 10 } }, "原生工具：mimo_web_search / mimo_understand_image / mimo_understand_audio / mimo_transcribe_audio / mimo_understand_video / mimo_tts / mimo_design_voice / mimo_clone_voice。首次使用请填写 API Key 并保存。"),
				loading[0] ? React.createElement("div", { style: { fontSize: 12, opacity: 0.6 } }, "加载中…")
					: React.createElement("div", null,
						React.createElement(StatusLine, { cfg: cfg[0] }),
						React.createElement(MimoForm, { cfg: cfg[0], onSaved: setCfg })
					)
			);
		}

		var inject = ["slots"];

		function apply(ctx) {
			if (ctx.slots) {
				ctx.slots.inject("settings.section", function () {
					return ctx.slots.register(
						{ name: "settings.section", id: "mimo", order: 30, label: "MiMo" },
						function () { return React.createElement(MimoSection); }
					);
				});
			}
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	},
});
