# Guardian data and privacy

Guardian checks eligible file changes within its working directory. For direct Write and Edit operations, it skips paths outside that directory and skips paths ending in `.md`, except when malicious skill detection is enabled for your deployment (off by default; override locally with `SEMGREP_GUARDIAN_MALICIOUS_SKILL_DETECTION=on|off`), in which case skill and agent-config files inside the working directory — including Markdown such as `SKILL.md`, `AGENTS.md`, and files under `.claude/`, `.agents/`, `.codex/`, `.cursor/rules/`, `.cursor/skills/`, or a `skills/` folder containing `SKILL.md` — are also sent for scanning.

- **`scanner.semgrep.ai`** receives the contents of files selected for scanning (and their previous contents when available, to identify new findings), plus lockfiles and manifests for supply chain scans. The scanner uses temporary working directories for submitted files and baseline copies and cleans up those directories when the scan finishes. When your deployment's administrators turn off Code or Supply Chain scans in Guardian's settings in the Semgrep app, Guardian does not send files for those scans (turning off Code scans also stops malicious skill scans).
- **`semgrep.dev`** handles login, your account and deployment details, the MCP tools (unless your admins turn them off in Guardian's settings), and downloads of the Guardian binary from `semgrep.dev/dist/guardian`, checked against a signed manifest before it runs.
- **`telemetry.semgrep.dev`** receives OpenTelemetry traces and metrics: hook timings and outcomes, counts and file extensions of what was scanned, plugin and OS versions, identifiers for this installation and your Semgrep account, and, for hooks that scan, the repository name, branch and commit of the working directory with a SHA-256 hash of your git email. Hooks also report how Claude Code started the session (interactive or `claude -p`, and whether someone is attending it), whether a shell command the agent ran committed or pushed, and, for each finding shown to the agent, a SHA-256 hash of the finding's rule, file path and the code or function it points at, with how long after the scan it was shown. It never receives file contents.

To opt out of default telemetry, add `telemetry: false` to `~/.semgrep/guardian.yml`, or set any of `DO_NOT_TRACK`, `DISABLE_TELEMETRY` or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, or set `SEMGREP_SEND_METRICS=off`. This disables the default collector and asks the scanner to skip usage metrics for your scans.

Guardian leaves the collector URL override unset by default, so the opt-out above stops trace exports on a default installation. If you or your administrator explicitly set a collector URL, that collector can still receive traces after opt-out, even if the URL points to `telemetry.semgrep.dev`. To stop trace exports entirely, enable the opt-out above, unset `SEMGREP_GUARDIAN_TELEMETRY_URL` in the plugin’s environment, and remove `telemetry_url` from `~/.semgrep/guardian.yml` if present.

**Update** runs in the background at session start. It requests release metadata from `semgrep.dev/dist/guardian` and downloads the Guardian binary for your operating system and architecture when a newer version is available. Before installing it, Guardian verifies the signature on the release manifest with an embedded public key and checks the binary’s SHA-256 digest against the signed manifest.

Semgrep builds release binaries using GitHub’s SLSA v1 Build Level 3 workflow pattern. After automated tests pass, a reusable GitHub Actions workflow builds each binary and signs a provenance attestation that links its digest to the source commit and build workflow. A release approver authorizes publication before Semgrep signs the checksum manifest. Reviewers with access to Semgrep’s release repository can verify the attestation and inspect the test results and approval for that release. [GitHub’s SLSA Build Level 3 guidance](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/increase-security-rating)

To turn off automatic updates, set `auto_update: false` in `~/.semgrep/guardian.yml` or set `SEMGREP_GUARDIAN_AUTO_UPDATE=0`. Setting `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` also stops the Update hook before it checks for a release. If Semgrep retires your installed version, Guardian stops with an error until you turn auto-update back on.

## What each hook does

Guardian registers these hooks. Hook timings and outcomes from each one follow the telemetry setting above.

- **SessionStatus** runs when a session starts, resumes or is cleared. It checks with Semgrep that your login still works and shows the result. If Semgrep mail is enabled for you, it also collects messages Semgrep has queued for you.
- **SessionStart** runs in the background beside SessionStatus. It refreshes your Semgrep login and starts a browser login if you are not logged in.
- **Update** runs in the background at session start. It is described above.
- **UserPromptSubmit** runs on every prompt you submit. In Claude Code it does nothing: it exits before reading its input or loading settings or telemetry. In Codex, Codex passes your prompt in the hook's input; Guardian ignores that field and never keeps or sends it. The hook hands the agent findings already waiting in the local session mailbox and records in that mailbox that the hook ran. It does not refresh your login or settings, and its only network traffic is a telemetry trace of the hook, which follows the telemetry setting above.
- **PreToolUse** runs before Write, Edit, Bash, PowerShell and `apply_patch`. It records the files the tool is about to change, so a later scan can tell new findings from old ones, and hands Claude findings from scans that have finished.
- **PostToolUse** runs in the background after those tools. It sends the changed files to the scanner as described above.
- **Stop** runs when Claude finishes a turn. It summarizes what the session scanned and found, from the local session mailbox.
- **StopRewake** runs in the background beside Stop. It waits for scans still in progress, reads completed reports from the local session mailbox, and returns findings to Claude. It is an `asyncRewake` hook: it can wake an idle Claude session so that Claude addresses the findings without a new prompt from you. It sends nothing beyond what the original scans sent.
- **AIDetection** runs in the background beside Stop. It submits an AI Detection review as described below. It is also an `asyncRewake` hook, so it can wake an idle Claude session to address the review's findings.
- **SessionEnd** runs when the session ends. It starts a final AI Detection review when AI Detection is enabled, sends a summary of the session's hook counts to `telemetry.semgrep.dev` when telemetry is on, and deletes the local session mailbox. When telemetry is on, a later session also deletes mailboxes that sessions ended without this hook left idle for 24 hours.

## AI Detection reviews

Guardian submits an AI Detection review only if Semgrep has enabled AI Detection for your deployment and you have not opted out locally. A review can run during a session, when a turn ends, or at session end. Each review sends repository and session identifiers, branch and commit, diffs, selected file paths and contents, and applicable prior findings to the configured scanner (by default `scanner.semgrep.ai/api/shadow/review-jobs`). Semgrep's review service temporarily stores the job input encrypted and deletes that input from the job store on completion. The encrypted result stays available briefly so Guardian can retrieve it. The review can send code excerpts and other review context to a model provider. Set `ai_detection_opt_out: true` in `~/.semgrep/guardian.yml` to disable AI Detection reviews. The older `shadow_opt_out: true` still works. Every Guardian install on a machine reads the same `guardian.yml`, and versions from before this name read only `shadow_opt_out`: if you also run an older install that does not update itself, set both.

**Your prompts are not sent by default.** An AI Detection review includes prompts you typed only when all of these hold:

- Semgrep has turned on sending prompts with AI Detection reviews for your organization's deployment. It is off by default, and it applies to the whole deployment, not to individual people.
- Telemetry is not opted out.
- The session runs in Claude Code or Codex.

When they hold, the AIDetection hook reads the session transcript on your machine and keeps the prompts that started turns in which the agent edited, or tried to edit, files. In Claude Code it keeps only prompts Claude Code marks as typed by a person, skips text it flags as not typed by you, and sends no prompts at all from a transcript that does not record who typed them. In Codex it skips turns that Codex records as started by something other than you; in some Codex hosts that don't record who started a turn, messages the host sends on your behalf can be included. It sends at most the 20 most recent of those prompts, cuts each one to 8 KiB, and sends at most 32 KiB of prompt text per review. The prompts travel with the review to the scanner and follow the same storage as the rest of the review input. To keep your prompts from being sent, opt out of telemetry as described above or set `ai_detection_opt_out: true`.

## How long data is kept

- The scanner deletes the working directories for submitted files when each scan finishes. <!-- TODO: retention from fragscan owners -->
- The AI Detection review service deletes job input when the job completes and keeps the encrypted result briefly; Semgrep has not yet published the exact period. <!-- TODO: retention from fragscan owners -->
- The local session mailbox is deleted at session end. One that a session left behind is deleted after 24 idle hours when telemetry is on.
- Telemetry retention at `telemetry.semgrep.dev`: not yet published. <!-- TODO: retention for telemetry.semgrep.dev from fragscan owners -->

To stop Guardian scanning, StopRewake, and all other Guardian hooks, disable the Semgrep plugin in Claude Code’s `/plugin` manager and restart the session.

Semgrep may share information with service providers that need it to perform work on Semgrep’s behalf. See section 4 of the [Semgrep Privacy Notice](https://semgrep.dev/legal/privacy/) for details.
