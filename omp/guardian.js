// Semgrep Guardian for oh-my-pi (omp): an omp extension.
//
// omp runs extensions inside its own process rather than running hook commands. This extension
// hands each event to Guardian's binary, through scripts/hook, as the "omp" actor, in Claude Code's dialect
// of hook JSON, and acts on the answer in omp's terms:
//
//   session_start    -> SessionStatus, awaited; its systemMessage is shown to the user. Then
//                       SessionStart --async, not awaited, which starts a browser login if needed.
//   tool_call        -> PreToolUse, awaited, for write, edit and bash; a deny blocks the tool call
//                       and its reason goes to the model.
//   tool_result      -> PostToolUse --async, not awaited, as Claude Code runs async hooks. The scan
//                       runs in the background and its findings are kept for Stop.
//   session_stop     -> Stop, awaited; a block's reason or additionalContext goes back to omp, whose
//                       session_stop takes both and continues the session with it. And
//                       StopRewake --async, not awaited: when it exits 2 (Claude Code's asyncRewake
//                       contract), its stderr is sent as a message that starts a new turn, for scans
//                       that finish after the session went idle.
//   session_shutdown -> SessionEnd, awaited.
//
// omp's hashline edit can change several files in one call. Guardian's edit hook takes one path, so
// such a call is sent as one hook per file, each with its own tool_use_id.
//
// Guardian's MCP server is declared in .mcp.json beside this file. Nothing here throws: a hook that
// cannot run or answers nonsense lets the tool call through, as Guardian does on every harness.
//
// Written against omp 19.1.1.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ACTOR = "omp";
const ROOT = dirname(fileURLToPath(import.meta.url));
// scripts/hook is what the hooks run, as in the Claude Code and Codex plugin: in a release, the launcher, which
// runs the Guardian binary it downloads (hook.exe on Windows, a dispatcher script elsewhere); in a build from
// guardian-dev (scripts/build-omp.sh), that checkout's Guardian binary itself. SEMGREP_GUARDIAN_OMP_BINARY points
// at another build, for development.
const BINARY =
	process.env.SEMGREP_GUARDIAN_OMP_BINARY || join(ROOT, "scripts", process.platform === "win32" ? "hook.exe" : "hook");

// The tools Guardian scans, as omp names them: harness.ompTools. Any other tool runs without a hook.
const SCANNED = new Set(["write", "edit", "bash"]);

// Upper bounds of the extension's own; Guardian bounds each hook itself, well inside these.
const TIMEOUTS = {
	PreToolUse: 60_000,
	SessionStatus: 10_000,
	Stop: 40_000,
	SessionEnd: 5_000,
	async: 11 * 60_000,
};

// REGISTER_MS is how long a PostToolUse process is given to record its scan as pending before Stop and
// StopRewake look for pending scans. Without the wait, a session that stops right after a tool call could
// have Stop see nothing pending, and a finding that lands later would reach no one.
const REGISTER_MS = 1500;

// exec starts the binary with args, writes payload to its stdin, and resolves to its parsed answer, exit code
// and stderr. It never rejects: a binary that fails to start or times out resolves with a null answer.
function exec(args, payload, cwd, timeout) {
	return new Promise(resolve => {
		let child;
		try {
			child = spawn(BINARY, [ACTOR, ...args], { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
		} catch {
			return resolve({ answer: null, code: null, stderr: "" });
		}
		let out = "";
		let err = "";
		const timer = setTimeout(() => {
			try {
				child.kill("SIGKILL");
			} catch {}
		}, timeout);
		child.stdout.on("data", d => (out += d));
		child.stderr.on("data", d => (err += d));
		child.on("error", () => {
			clearTimeout(timer);
			resolve({ answer: null, code: null, stderr: "" });
		});
		child.on("close", code => {
			clearTimeout(timer);
			resolve({ answer: parse(out), code, stderr: err });
		});
		child.stdin.on("error", () => {});
		child.stdin.end(JSON.stringify(payload));
	});
}

async function run(args, payload, cwd, timeout) {
	return (await exec(args, payload, cwd, timeout)).answer;
}

// parse reads the last line of the binary's output, the response object.
function parse(out) {
	const lines = out.split("\n").filter(l => l.trim() !== "");
	if (lines.length === 0) return null;
	try {
		const answer = JSON.parse(lines[lines.length - 1]);
		return answer && typeof answer === "object" ? answer : null;
	} catch {
		return null;
	}
}

function denyReason(answer) {
	const out = answer?.hookSpecificOutput;
	if (!out || out.permissionDecision !== "deny") return null;
	return out.permissionDecisionReason || "Blocked by Semgrep Guardian.";
}

const nonBlank = text => typeof text === "string" && text.trim() !== "";

// Guardian keys a tool call's files by tool_use_id and rejects some characters in it; omp's IDs for nested
// calls contain slashes. A hash keeps it safe and the same between PreToolUse and PostToolUse.
const toolUseId = (id, index) =>
	createHash("sha256")
		.update(`${id}#${index}`)
		.digest("hex")
		.slice(0, 32);

// calls turns one omp tool call into the tool calls Guardian sees: one per file for an edit that names
// several. omp derives path and paths from a hashline edit's headers before extensions see it.
function calls(toolName, input, toolCallId) {
	if (toolName === "edit" && Array.isArray(input?.paths) && input.paths.filter(nonBlank).length > 1) {
		return input.paths
			.filter(nonBlank)
			.map((path, i) => ({ tool_name: "edit", tool_use_id: toolUseId(toolCallId, i), tool_input: { ...input, path } }));
	}
	return [{ tool_name: toolName, tool_use_id: toolUseId(toolCallId, 0), tool_input: input ?? {} }];
}

export default function guardian(pi) {
	const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
	const sessionId = ctx => ctx.sessionManager?.getSessionId?.() ?? "";
	const envelope = (event, ctx, extra) => ({ hook_event_name: event, session_id: sessionId(ctx), cwd: ctx.cwd, ...extra });

	// notify shows Guardian's one-line message to the user and records it in the session as a "semgrep-guardian"
	// custom entry, which the model never sees. omp's notification is gone once the next turn starts, so the entry
	// is the only lasting copy, for the user's history and for the e2e cases.
	const notify = (ctx, answer) => {
		const text = answer?.systemMessage;
		if (!nonBlank(text)) return;
		if (ctx.hasUI) ctx.ui.notify(text, "info");
		else process.stderr.write(`${text}\n`);
		try {
			pi.appendEntry("semgrep-guardian", { systemMessage: text });
		} catch {}
	};

	// launches holds, per session, the PostToolUse processes started recently, so session_stop can wait for
	// each to register its scan before Stop and StopRewake count pending scans.
	const launches = new Map();
	const settle = async id => {
		const pending = launches.get(id) ?? [];
		launches.delete(id);
		await Promise.all(pending.map(({ at, exited }) => Promise.race([exited, sleep(at + REGISTER_MS - Date.now())])));
	};

	// started holds each session SessionEnd is owed to, with the directory it ran in.
	const started = new Map();

	pi.on("session_start", async (_event, ctx) => {
		const id = sessionId(ctx);
		if (started.has(id)) return;
		started.set(id, ctx.cwd);
		const payload = envelope("SessionStart", ctx, { source: "startup" });
		const status = await run(["SessionStatus"], payload, ctx.cwd, TIMEOUTS.SessionStatus);
		notify(ctx, status);
		// What Claude Code adds to the model's context at session start, such as how to log in. It waits for the
		// first prompt rather than starting a turn.
		const context = status?.hookSpecificOutput?.additionalContext;
		if (nonBlank(context)) {
			try {
				pi.sendMessage({ customType: "semgrep-guardian", content: context, display: false }, { triggerTurn: false });
			} catch {}
		}
		// As on Claude Code, an async hook's message reaches the user when it finishes: SessionStart's login outcome.
		run(["SessionStart", "--async"], payload, ctx.cwd, TIMEOUTS.async).then(answer => notify(ctx, answer));
	});

	pi.on("tool_call", async (event, ctx) => {
		if (!SCANNED.has(event.toolName)) return;
		for (const call of calls(event.toolName, event.input, event.toolCallId)) {
			const answer = await run(["PreToolUse"], envelope("PreToolUse", ctx, call), ctx.cwd, TIMEOUTS.PreToolUse);
			notify(ctx, answer);
			const reason = denyReason(answer);
			if (reason) return { block: true, reason };
		}
	});

	pi.on("tool_result", (event, ctx) => {
		// A bash command that exits non-zero, or an edit that fails partway, is an error but may still have changed
		// files, so only a failed write, which writes nothing, is skipped.
		if (!SCANNED.has(event.toolName) || (event.isError && event.toolName === "write")) return;
		const id = sessionId(ctx);
		const list = launches.get(id) ?? [];
		const output = (event.content ?? [])
			.filter(c => c.type === "text")
			.map(c => c.text)
			.join("\n");
		for (const call of calls(event.toolName, event.input, event.toolCallId)) {
			const exited = run(
				["PostToolUse", "--async"],
				envelope("PostToolUse", ctx, { ...call, tool_response: { output } }),
				ctx.cwd,
				TIMEOUTS.async,
			);
			list.push({ at: Date.now(), exited });
		}
		launches.set(id, list);
	});

	pi.on("session_stop", async (event, ctx) => {
		const active = Boolean(event.stop_hook_active);
		await settle(sessionId(ctx));
		const payload = envelope("Stop", ctx, { stop_hook_active: active });
		exec(["StopRewake", "--async"], payload, ctx.cwd, TIMEOUTS.async).then(({ answer, code, stderr }) => {
			notify(ctx, answer);
			if (code !== 2 || !nonBlank(stderr)) return;
			try {
				pi.sendMessage({ customType: "semgrep-guardian", content: stderr.trim(), display: true }, { triggerTurn: true });
			} catch {}
		});
		const answer = await run(["Stop"], payload, ctx.cwd, TIMEOUTS.Stop);
		notify(ctx, answer);
		// Findings from scans that finished before this Stop arrive as additionalContext, the way Claude Code takes
		// them; a block's reason is the other way Stop asks the model to go on. omp continues the session on either.
		const reason = answer?.decision === "block" && nonBlank(answer.reason) ? answer.reason : undefined;
		const context = answer?.hookSpecificOutput?.additionalContext;
		if (reason) return { decision: "block", reason, ...(nonBlank(context) ? { additionalContext: context } : {}) };
		if (nonBlank(context)) return { continue: true, additionalContext: context };
	});

	pi.on("session_shutdown", async (_event, ctx) => {
		const ended = [...started];
		started.clear();
		await Promise.all(
			ended.map(([id, cwd]) =>
				run(["SessionEnd"], { hook_event_name: "SessionEnd", session_id: id, cwd, reason: "other" }, cwd, TIMEOUTS.SessionEnd),
			),
		);
	});
}
