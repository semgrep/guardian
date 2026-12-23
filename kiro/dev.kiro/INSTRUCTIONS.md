# Semgrep Guardian

Semgrep Guardian scans the code you write with Semgrep Code, Supply Chain and Secrets. After a tool
call writes or edits files, Guardian scans the changed files in the background and hands you what it
finds in a hook message from Semgrep Guardian. Follow that message: fix the findings that are real,
and drop false positives without mentioning them.

## Logging in

Guardian scans nothing until the user is logged in to Semgrep.

- If the user asks to set up or try Guardian, call the `status` tool, and call `login` if it says
  to log in. `login` opens a browser tab where the user signs in to Semgrep.
- If a Guardian message says the user is not signed in, offer to log them in with `login`.
- Instead of logging in, the user can set the `SEMGREP_APP_TOKEN` environment variable to a Semgrep
  token before starting Kiro.

## Tools

- `status` checks the login now and says whether files will be scanned, with the next step if not.
  Use it when the user asks whether Guardian works, or a Guardian message says it timed out or could
  not reach Semgrep.
- `version` reports which Guardian is installed and running.
- Other tools, when the user's organization allows them, work with the organization's Semgrep data,
  such as findings from earlier scans.
