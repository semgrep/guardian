---
name: findings-to-rules
description: Turn Semgrep workflow issues in a repository into Semgrep rules that catch the same bug class, check that they catch the original issues, and install them org-wide for Guardian.
disable-model-invocation: true
---

# Findings to rules

Turn security issues that Semgrep's AI workflows found in a repository into
`ftr-` custom rules that Guardian runs for the repository's whole Semgrep
organization.

Run from a checkout of the repository, with Guardian active and logged in. For
several repositories, run once from each checkout; step 4 skips what earlier
runs already cover. You need the Semgrep MCP server (call `semgrep_account`
first; its org `id` is the `deploymentId` for every call) and `git`. Keep
notes, passed rules and `summary.md` in
`~/.semgrep/findings-to-rules/<owner>/<name>/<UTC timestamp>/`.

Do not run `semgrep` locally: it may not be installed. Test code through
Guardian instead, which sends each file you write to Semgrep's scanner with
every rule it runs, your developer rules included. Write a copy of the code as
a **new** file under `ftr-scratch/` in the working directory (Guardian only
scans files under it), flat (`ftr-scratch/<name>-<file name>`, so no ignore
rule for `tests/` or similar applies). It shows as untracked until you delete
it; don't add it to any git ignore file, because Guardian finds files a shell
command wrote through git, and git skips ignored paths.

Guardian scans in the background and reports to the main agent only, on its
next Write, Edit or shell call after the scan finishes, or at the latest when
the turn ends: a message starting
"Semgrep Guardian found", listing each finding's file, rule id and lines. A
file with no findings gets no message at all. So write a batch of copies, then
run `sleep 10` up to six times, until every copy you expect a finding in has
one; after a minute, treat the rest as having none. If a copy you expected to
match stays silent, write it again under a new name once before believing it.
Copy with `git show <commit>:<path> > ftr-scratch/<name>`: Guardian scans
shell-written files too, as long as git doesn't ignore them (if
`git check-ignore ftr-scratch/x` prints anything, use the Write tool instead).
Delete `ftr-scratch/` when you finish.

Subagents' writes are scanned too, but their findings reach nobody. So the main
agent does every scan. Hand subagents the rest, one class each, in parallel:
grouping and locating issues (steps 2 and 3) on a cheaper model such as Sonnet,
writing rules (step 5) and reviewing them (step 6.2) on the strongest model.

## 1. Fetch the issues

Find the repository's Semgrep project from its `origin` remote
(`ProjectsService_ListProjects` with `filter.names: ["<owner>/<name>"]`, then
take the exact name match, since the filter also matches longer names; keep
every path segment, since GitLab has subgroups), or use the project the user
names. If no project matches, ask the user which project to use. List every
open issue in it from the `musketoon`, `blunderbuss`, `ssrf-simple` and
`crypto-weak-hash` workflows, on the primary branch, leaving out ignored ones.
Fetch every page unless the user gives a limit, and ask only for the fields you
need. For only recent issues (a nightly run), add `createdAt.startAt` for the
last N days the user gives; overlapping windows are fine, since step 4 skips
what earlier runs already cover.

Example: in a checkout of `git@github.com:semgrep/semgrep-app.git`, the project
`semgrep/semgrep-app` has id `499382`; then `PublicIssuesService_ListIssues`
with filters `projectIds: ["499382"]`,
the four `workflowIds`, `onPrimaryBranch: true`, triage states open, reopened,
reviewing, fixing and fixed, and `fieldMask:
issues.id,issues.title,issues.description,issues.reasoning,issues.workflowIds,issues.filePaths,issues.lastDetectedAt,issues.cwes,issues.issueUrl`.

## 2. Group them into bug classes

From the titles and descriptions, group issues that are the same bug in the
same language. Drop issues whose bug depends on what the code is for (missing
authorization, business rules) or only shows across files.

Example: twelve issues titled like "bearer token compared with ==" in Python
auth code become one class, `secret-compare`.

## 3. Locate each issue

The API gives files but not lines or commit. After one `git fetch origin`, take
the commit at the issue's `lastDetectedAt`, read the file there, and find the
code the issue's `reasoning` describes (its line numbers can be off). Drop an
issue you cannot locate; never guess.

Example: issue 2147706481 is at commit
`git rev-list -1 --before=2026-11-11T05:38:00Z origin/HEAD`, lines 453-456 of
`server/semgrep_app/util/scm_http_clients.py`, where `HttpSession.request`
passes the raw URL to `super().request`.

## 4. Skip what Guardian already catches

Write each issue's file, as it was at that commit, to
`ftr-scratch/<issue id>-<file name>`. Guardian scans it with every rule it
runs. The issue is already caught when an org rule's finding overlaps its
lines and the rule's message names the same bug. A developer rule (one
`list_developer_semgrep_rules` lists) doesn't count: it isn't org-wide. Count
the located issues an `ftr-` org rule catches; the report gives their share.

Never change an existing rule. If an `ftr-` rule covers part of a class but
misses some issues, write a new rule for just the code it misses; if that code
can't be described without this repository's own names, drop it as a live bug
instead. Only if the
new rule must replace the old one entirely (the old one is wrong, not just
narrow), give it the old id with a version suffix (`-v2`, `-v3`) and say in the
report that the old one could be retired; until then both run.
`RulesService_ListRules` with `query: "ftr-"` gives the existing rules.

Example: after writing `ftr-scratch/2147706480-github.py`, Guardian reports
`ftr-python-ssrf-tenant-configured-url-to-http-client` at line 1944, the
issue's line, so that issue needs no rule.

## 5. Write the rules

Write as few rules as cover every located issue in the class. Write a
separate rule only where the vulnerable code differs (another API, sink or
language); don't merge different code into one broad rule to cut the count.
Each rule gets id `ftr-<bug>`, `metadata.source: findings-to-rules`, and the
URLs of the issues it covers under `metadata.references`. Guardian scans one
file at a time, so a rule must find the bug from the issue's file alone.
Describe the bug, not this code: metavariables for local names, concrete names
for the dangerous API. When the bug is untrusted data reaching a sink (most
injection issues: an injection CWE such as 78, 89 or 918, or the `ssrf-simple`
workflow), use `mode: taint`; a sink-only pattern doesn't show the data is
untrusted. A broken check, such as a URL allowlist that can be fooled, can be a
plain pattern.

Put each rule in your Guardian rules with `add_developer_semgrep_rule`
(`scope: user`, `name: <id>-candidate.yaml`, and the id suffixed `-candidate`:
Guardian drops a developer rule whose id matches an org rule), and append the
file name to `candidates.txt` in the run directory. Then call
`list_developer_semgrep_rules`: the rule must be listed without an error. Edit
the file in place to change the rule; every scan re-reads it.

Candidates count toward the developer-rule limit that
`list_developer_semgrep_rules` reports, and over it Guardian sends no rules and
blocks every write. So test only as many candidates at once as fit under the
limit, and delete each one as soon as its rule passes or fails. Keep a copy
of each passed rule in the run directory: `rules/<id>.yaml` if its scope is
`any`, `rules-repo/<id>.yaml` if `repo`.

Example: an SSRF class whose issues are in `requests` calls and in `httpx`
calls gets two rules, one per library; its twelve `requests` issues share one.
A rule looks like:

```yaml
rules:
- id: ftr-python-secret-compare-not-constant-time-candidate
  languages: [python]
  severity: WARNING
  message: Compare secrets with hmac.compare_digest, not ==, so timing does not leak them.
  metadata: {source: findings-to-rules}
  pattern: $TOKEN == os.environ[$KEY]
```

## 6. Check it

1. Test: write each issue's file, as it was at the issue's commit, to
   `ftr-scratch/` again (a new name). Guardian must report the rule meant to
   cover it on the issue's lines. That shows the rule is valid and catches the
   finding it came from. A scan that fails with a rule error means the scanner
   rejected the rule; fix it.
2. Review: a fresh subagent that did not write the rule gets the rule and the
   issues' files, tries to prove it is not ready, and rejects it for:
   `pattern-regex`; `generic` on code Semgrep parses; `paths` naming files; a
   pattern copied from the issue's file; a `metavariable-regex` that matches
   code instead of listing names; a non-taint rule where the bug is untrusted
   data reaching a sink; a rule that lumps different code together to cover
   more issues; a wrong message. It also says whether the rule fits any
   repository (`scope: any`) or only this one (`repo`).

False positives are measured after install, from Guardian's own data, not
here. Fix and repeat; after four rounds, record the rule as failed.

Example verdict: "FAIL: the pattern copies `HttpSession.request` from the
issue's file; describe any `requests.Session` subclass instead."

## 7. Install

Add passed `scope: any` rules to the organization's Guardian policy; list
`scope: repo` rules in the report instead. Show the user the new rules and ask
with `AskUserQuestion` which to create. Ask every time, even if the user said
earlier not to ask: org rules apply to everyone in the organization.

For each rule in the run directory's `rules/` that the user approved (only
`scope: any` rules are there): remove the `-candidate` suffix
from its id and create it as an org custom rule with `RulesService_CreateRule`.
Then turn the new rules on for Guardian with one
`RuleScopeService_SetRuleSurfaceScopes` call, and confirm with
`RuleScopeService_GetResolvedSurfaceRuleIds`. Only ever create rules whose id
starts with `ftr-`, after checking the id is unused; never update, turn off or
delete one.

Finally delete from `~/.semgrep/guardian-rules/` only the candidate files named
in this run's `candidates.txt` that are still there, and `ftr-scratch/`. Other
`-candidate.yaml` files there may belong to another run.

Example: `SetRuleSurfaceScopes` with `surface: SCAN_SURFACE_GUARDIAN`,
`ruleProductType: PRE_SCAN_CONFIG_TYPE_SAST`,
`rules: [{"ruleId": "6JUjvDp", "enabled": true}]`.

## 8. Report

Write `summary.md` and show it: the share of located issues `ftr-` rules
already caught; each rule's id, status, scope and issues matched; dropped
issues with reasons; live bugs no rule could catch; old rules a `-vN` rule
could retire.

Example: "260 of 372 located issues (70%) were already caught by `ftr-`
rules", then rows like `ftr-python-unescaped-value-in-html-response | passed |
any | 1 issue | created 6JUjvDp`.
