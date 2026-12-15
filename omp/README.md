# Semgrep Guardian for oh-my-pi

Semgrep Guardian scans the code oh-my-pi's agent writes, as it writes it, and hands the findings
back to the agent so it can fix them before you see the result.

## Install

```sh
omp plugin marketplace add semgrep/guardian
omp plugin install semgrep@semgrep-marketplace
```

Restart omp. The first session opens a browser tab to sign in to Semgrep; an existing Guardian
login in `~/.semgrep/guardian.yml` is reused. You can also ask the agent to log in: Guardian's
tools are available to it as `mcp__semgrep_guardian_login`, `mcp__semgrep_guardian_status` and so
on.

To update: `omp plugin marketplace update`, then `omp plugin upgrade semgrep@semgrep-marketplace`.
To remove: `omp plugin uninstall semgrep@semgrep-marketplace`.

## What it covers

- **Code (SAST):** files changed by omp's `write` and `edit` tools, and files written by `bash`
  commands.
- **Supply chain:** changed lockfiles and manifests, including those changed by commands such as
  `npm install`, are checked for vulnerable dependencies.
- **Not covered:** AI-powered detection, `ast_edit`, edits made by subagents or custom tools.
- **Timing:** scans run in the background. Findings reach the agent when its turn ends, or in a
  new turn if a scan finishes after that. A one-line summary is shown at the end of each turn.

Tested with omp 19.1.1 on macOS and Linux. Windows has not been tested.

## Telemetry

Guardian's usual opt-outs apply: `telemetry: false` in `~/.semgrep/guardian.yml`, or
`SEMGREP_SEND_METRICS=off` in the environment omp starts from.
