# Guardian data and privacy

Guardian checks eligible file changes within its working directory. For direct Write and Edit operations, it skips paths ending in `.md` and paths outside that directory.

- **`scanner.semgrep.ai`** receives the contents of files selected for scanning (and their previous contents when available, to identify new findings), plus lockfiles and manifests for supply chain scans. The scanner uses temporary working directories for submitted files and baseline copies and cleans up those directories when the scan finishes.
- **`semgrep.dev`** handles login, your account and deployment details, the MCP tools, and downloads of the Guardian binary from `semgrep.dev/dist/guardian`, checked against a signed manifest before it runs.
- **`telemetry.semgrep.dev`** receives OpenTelemetry traces and metrics: hook timings and outcomes, counts and file extensions of what was scanned, plugin and OS versions, and identifiers for this installation and your Semgrep account. It never receives file contents.

To opt out of default telemetry, add `telemetry: false` to `~/.semgrep/guardian.yml`, or set any of `DO_NOT_TRACK`, `DISABLE_TELEMETRY` or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, or set `SEMGREP_SEND_METRICS=off`. This disables the default collector and asks the scanner to skip usage metrics for your scans.

Guardian leaves the collector URL override unset by default, so the opt-out above stops trace exports on a default installation. If you or your administrator explicitly set a collector URL, that collector can still receive traces after opt-out, even if the URL points to `telemetry.semgrep.dev`. To stop trace exports entirely, enable the opt-out above, unset `SEMGREP_GUARDIAN_TELEMETRY_URL` in the plugin’s environment, and remove `telemetry_url` from `~/.semgrep/guardian.yml` if present.

**Update** runs in the background at session start. It requests release metadata from `semgrep.dev/dist/guardian` and downloads the Guardian binary for your operating system and architecture when a newer version is available. Before installing it, Guardian verifies the signature on the release manifest with an embedded public key and checks the binary’s SHA-256 digest against the signed manifest.

Semgrep builds release binaries using GitHub’s SLSA v1 Build Level 3 workflow pattern. After automated tests pass, a reusable GitHub Actions workflow builds each binary and signs a provenance attestation that links its digest to the source commit and build workflow. A release approver authorizes publication before Semgrep signs the checksum manifest. Reviewers with access to Semgrep’s release repository can verify the attestation and inspect the test results and approval for that release. [GitHub’s SLSA Build Level 3 guidance](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/increase-security-rating)

To turn off automatic updates, set `auto_update: false` in `~/.semgrep/guardian.yml` or set `SEMGREP_GUARDIAN_AUTO_UPDATE=0`. Setting `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` also stops the Update hook before it checks for a release. If Semgrep retires your installed version, Guardian stops with an error until you turn auto-update back on.

**StopRewake** waits for scans already in progress when Claude finishes a turn. It reads completed reports from the local session mailbox and returns findings to the Claude session, which can resume to address them. The scanner receives the files during the original scan. Hook timings and outcomes follow the telemetry setting above.

**ShadowReview** is a background hook. Guardian submits a Shadow review only if Semgrep has enabled the Shadow feature flag for your deployment and you have not opted out locally. A review can run during a session, when a turn ends, or at session end. Each review sends repository and session identifiers, branch and commit, diffs, selected file paths and contents, and applicable prior findings to the configured scanner (by default `scanner.semgrep.ai/api/shadow/review-jobs`). When a separate deployment flag enables prompt collection and telemetry is enabled, recent user prompts can accompany the review. Semgrep’s review service temporarily stores the job input encrypted and deletes that input from the job store on completion. The encrypted result stays available briefly so Guardian can retrieve it. The review can send code excerpts and other review context to a model provider. Set `shadow_opt_out: true` in `~/.semgrep/guardian.yml` to disable Shadow reviews.

To stop Guardian scanning, StopRewake, and all other Guardian hooks, disable the Semgrep plugin in Claude Code’s `/plugin` manager and restart the session.

Semgrep may share information with service providers that need it to perform work on Semgrep’s behalf. See section 4 of the [Semgrep Privacy Notice](https://semgrep.dev/legal/privacy/) for details.
