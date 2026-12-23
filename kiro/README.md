# Semgrep Guardian: Kiro Power

This is an [Agent Plugins 1.0](https://github.com/agentplugins/agent-plugins-spec/blob/main/spec/1.0.0.md)
package, which Kiro installs as a Power, for Kiro CLI and the Kiro IDE alike.

    plugin.json    manifest
    mcp.json       the guardian MCP server, which Kiro names power-semgrep-guardian
    dev.kiro/      INSTRUCTIONS.md, which Kiro gives the agent when the Power activates
    scripts/       the hook launchers

The Power has no hooks.json. Guardian's hooks are Kiro's global hook file,
`~/.kiro/hooks/guardian.json`, which runs in every workspace in Kiro CLI V3 and the Kiro IDE. The
MCP server, which Kiro starts in every session, writes that file to point at this Power's
`scripts/hook`, and rewrites it when the Power moves. Hooks in the Power as well would run twice.

## Install

In the Kiro IDE, open the Powers panel, choose **Add Custom Power**, then **Import power from a
repository URL** (**Import power from GitHub** before Kiro IDE 1.4.236), enter
`https://github.com/semgrep/guardian/tree/main/kiro`, and choose **Install**.

With Kiro CLI, clone [semgrep/guardian](https://github.com/semgrep/guardian) and install the `kiro/`
directory:

    git clone https://github.com/semgrep/guardian.git
    kiro-cli powers install ./guardian/kiro

Kiro copies the folder into `~/.kiro/powers/installed/semgrep`, which Kiro CLI and the Kiro IDE
share. On first session start, the MCP server downloads and verifies the Guardian scanner into
`~/.semgrep/guardian-cache`, writes `~/.kiro/hooks/guardian.json`, and scans from then on, once you
are logged in (see [Logging in](#logging-in)).

On later sessions Guardian checks for scanner updates in the background. To turn off automatic
updates, set `auto_update: false` in `~/.semgrep/guardian.yml` or set
`SEMGREP_GUARDIAN_AUTO_UPDATE=0`. To update the Power itself, pull `semgrep/guardian` and run
`kiro-cli powers install ./guardian/kiro` again, or in the Kiro IDE choose **Check for updates** on the
Power in the Powers panel.

## Build locally

From a Guardian development checkout (`guardian-dev`), after `make`:

    kiro-cli powers install ./build/guardian-kiro

The local build bundles the scanner binary; re-run `kiro-cli powers install ./build/guardian-kiro`
after each `make`.

## Uninstall

In the Kiro IDE, uninstall the Power from the Powers panel. With Kiro CLI on macOS, Linux, and WSL:

    kiro-cli powers uninstall semgrep

Kiro does not know Guardian wrote the hook file, so uninstalling the Power either way leaves
`~/.kiro/hooks/guardian.json` behind. The next time Kiro runs one of its hooks, the hook finds the
Power's script gone, waits two seconds to be sure the Power is not being reinstalled, and deletes
the file without any output. To remove it straight away instead, also run:

    rm ~/.kiro/hooks/guardian.json

On Windows (PowerShell), the hook file does not remove itself, so delete it as well:

    Remove-Item "$env:USERPROFILE\.kiro\hooks\guardian.json"
    kiro-cli powers uninstall semgrep

A hook file left on Windows keeps running a script that is gone. Kiro CLI ignores those failures,
but they cost a process on every hook.

## Logging in

Use the `login` tool of the `power-semgrep-guardian` MCP server, run
`~/.kiro/powers/installed/semgrep/scripts/hook kiro StartLogin` (on Windows,
`& "$env:USERPROFILE\.kiro\powers\installed\semgrep\scripts\hook.exe" kiro StartLogin`),
or set `SEMGREP_APP_TOKEN`.
