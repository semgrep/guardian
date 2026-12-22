# Semgrep Guardian for coding agents

### Detect and resolve vulnerabilities, malicious packages, and hardcoded secrets before agent-generated code gets pushed.

[Semgrep](https://semgrep.dev) Guardian integrates natively with Claude Code to catch security issues before they ship. It bundles the Semgrep [MCP server](https://modelcontextprotocol.io/docs/getting-started/intro) and lifecycle hooks into a single install, and scans files the agent generates using Semgrep Code, Supply Chain, and Secrets. When findings are detected, the agent is prompted to regenerate code until Semgrep returns clean results or you choose to dismiss them.

> [!NOTE]
> This project is under active development. We would love your feedback. Join the `#mcp` [community Slack](https://go.semgrep.dev/slack) channel!

### :rocket: Installation instructions

**Get started in under 2 minutes** — follow these five steps inside Claude Code.

1. Start a Claude Code instance:
    ```
    claude
    ```
1. Open the plugin manager:
    ```
    /plugin
    ```
1. Go to **Discover**, search for **Semgrep**, and click **Install**.
1. Tell Claude to load the plugin:
    ```
    /reload-plugins
    ```
1. Ask Claude to login to Semgrep to kickoff onboarding:
    ```
    login to semgrep
    ```

    This calls into the Guardian MCP server. If Claude has trouble, run `/clear` to restart Claude, or exit and reopen it manually.


## What's included in the Semgrep Guardian?

Guardian bundles an MCP server and hooks that check eligible file changes before they reach a pull request.

<table>
<tr>
<td width="50%" valign="top">

### MCP Server

The agent asks Semgrep and Semgrep answers. The MCP server exposes tools to access Semgrep's
findings so the agent can call them directly.

[Learn more about the MCP →](https://semgrep.dev/docs/guardian)

</td>
<td width="50%" valign="top">

### Hooks

Guardian’s hooks scan eligible changes as the agent works and return findings to the session.

[Learn more about Hooks →](https://semgrep.dev/docs/guardian)

</td>

</tr>
</table>

### Catch security issues in realtime, before you push your code.
![Guardian catching a debug=True security issue in agent-generated code](./assets/debug-issue.png)

### Easily pull data from the Semgrep app via the MCP server.
![Asking the Guardian MCP which Semgrep projects exist in a deployment](./assets/projects-call.png)

### Use Semgrep MCP to provide context to your agent for remediation, without leaving your terminal.
![Guardian listing supply chain findings with severity, issue, and location](./assets/sc-findings.png)


## What Guardian sends, and how to turn it off

See [Guardian data and privacy](plugin/PRIVACY.md) for destinations, background hooks and opt-out settings, and the [Semgrep Privacy Notice](https://semgrep.dev/legal/privacy/) for the company policy. For licensing, see the [Semgrep Terms of Service](https://semgrep.dev/legal/terms/) and the [packaged license notice](plugin/LICENSE).

The plugin ships a small launcher. When a session first starts, the launcher downloads the Guardian
program for your computer from this version's
[GitHub release](https://github.com/semgrep/guardian/releases) and checks it against the signed
manifest in `plugin/pin/` before running it. Guardian does not update itself: a newer version
arrives only when you update the plugin in Claude Code's `/plugin` manager.

To check versions, ask your agent to call Guardian's `version` tool. It reports
the running MCP binary, the installed plugin package, and the binary new hooks
would launch. If `restart_required` is true, reconnect Guardian's MCP server to
pick up that binary. The version check works without login.


## Rolling out Guardian across your team

For specific guidance to roll out Semgrep Guardian via an MDM or via your
agent's built-in enterprise security controls, view this detailed documentation
to help your security team enforce the standardization of Guardian across all
their developers. For more details, this is how you roll it out:
[Rolling out Semgrep Guardian](docs/rollout.md).
