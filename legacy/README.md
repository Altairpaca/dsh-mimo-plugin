# legacy/

Pre-package prototype of this plugin (August 2026), kept for reference only:

- `host.js` / `client.js` — the original loader-era draft (single-file host and client)
- `manifest.json` — the draft's manifest before it became a standard npm/DSH bundle package
- `config.example.json` — old config template pointing at retired `mimo-v2.5-pro` / `mimo-v2.5` models

Nothing here is loaded by DeepSeek Harness. The shipped plugin is the package at the repository
root (`package.json` → `lib/index.js`, `lib/client.js`, `cordis.patch.yml`).
