# Semgrep Guardian for Grok Build

Semgrep Guardian plugin for Grok Build Desktop / Agents Window (formerly Cursor), `@cursor/sdk`, and the legacy `cursor-agent` CLI.

## Local installation

Build the plugin from `guardian-dev`:

```sh
go tool guardian/build guardian-cursor
```

Then copy or install `build/guardian-cursor` into `~/.cursor/plugins/local/guardian-cursor` (or add the `semgrep/guardian` marketplace repository in Grok Build once published with `--cursor`).
