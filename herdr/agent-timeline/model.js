// Turns a timeline file (written by the Claude Code agent-timeline mod) into
// the rows the panel draws. No Herdr imports, so it runs under `node --test`.

export const VERSION = 1
export const HEIGHT = { prompt: 46, notice: 34, tools: 26, tool: 24, end: 26, session: 50 };

/** The parsed file, or null when it is absent, half-written or another version. */
export function parseTimeline(text) {
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    return value?.version === VERSION && Array.isArray(value.events) ? value : null;
  } catch {
    return null;
  }
}

/** { sessionId } from a terminals/<address>.json pointer, or null. */
export function parsePointer(text) {
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    return typeof value?.sessionId === "string" && /^[\w-]+$/.test(value.sessionId) ? value : null;
  } catch {
    return null;
  }
}

const SESSION_ID = /^[\w-]{1,128}$/;

/** A heads/<sessionId>.json entry of the session list, or null. */
export function parseHead(text) {
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    const isUsable = value?.version === VERSION && typeof value.sessionId === "string" && SESSION_ID.test(value.sessionId)
      && typeof value.cwd === "string" && Number.isFinite(value.updatedAt);
    return isUsable ? value : null;
  } catch {
    return null;
  }
}

/** Sessions newest first, one entry per session. */
export function sortHeads(heads) {
  const byId = new Map();
  for (const head of heads) if (head && !(byId.get(head.sessionId)?.updatedAt >= head.updatedAt)) byId.set(head.sessionId, head);
  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** The last part of a path: the folder a session ran in. */
export function folderName(path) {
  return String(path ?? "").split("/").filter(Boolean).at(-1) ?? "/";
}

/** "now", "5m", "3h", "2d", then the date as "M/D". */
export function formatAgo(at, now) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)}d`;
  const date = new Date(at);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** The program that takes a session up again, started in the folder it ran in. */
export function resumeCommand(head) {
  return { argv: ["claude", "--resume", head.sessionId], folder: head.cwd };
}

/** What a run of tool calls did, for the one row that stands for them. */
function summarizeTools(tools) {
  const counts = new Map();
  for (const tool of tools) counts.set(tool.tool, (counts.get(tool.tool) ?? 0) + 1);
  const names = [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => (count > 1 ? `${name} ${count}` : name));
  return {
    count: tools.length,
    names: names.join(" · "),
    running: tools.findLast((tool) => tool.state === "running") ?? null,
    failed: tools.filter((tool) => tool.state === "error" || tool.state === "denied").length,
    ms: tools.reduce((sum, tool) => sum + (tool.ms ?? 0), 0),
  };
}

/**
 * The rows the panel draws, each with a stable key and the height it is drawn
 * at. Prompts, notices and turn ends are a row each. A run of tool calls is one
 * `tools` row, followed by a row per call only while its key is in `opened`.
 */
export function toRows(timeline, opened = new Set()) {
  const seen = new Map(), rows = [];
  const keyed = (event, kind = event.kind) => {
    const base = `${kind}-${event.id}`, count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { ...event, kind, key: count ? `${base}-${count}` : base, height: HEIGHT[kind] ?? HEIGHT.tool };
  };
  const events = timeline?.events ?? [];
  for (let i = 0; i < events.length; i++) {
    if (events[i].kind !== "tool") { rows.push(keyed(events[i])); continue; }
    let end = i;
    while (end + 1 < events.length && events[end + 1].kind === "tool") end++;
    const tools = events.slice(i, end + 1);
    const group = { ...keyed({ id: tools[0].id, at: tools[0].at }, "tools"), ...summarizeTools(tools) };
    group.isOpen = opened.has(group.key);
    rows.push(group);
    if (group.isOpen) for (const tool of tools) rows.push(keyed(tool));
    i = end;
  }
  return rows;
}

/** "850ms", "12s", "3m 05s", "1h 02m". */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60), pad = (n) => String(n).padStart(2, "0");
  if (minutes < 60) return `${minutes}m ${pad(seconds % 60)}s`;
  return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
}

/** Local "HH:MM". */
export function formatClock(at) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** How a turn's end reads: its mark, its words, and whether it went wrong. */
export function describeEnd(event) {
  if (event.reason === "answer") return { mark: "✓", text: event.answer || "Done", failed: false };
  if (event.reason === "aborted") return { mark: "■", text: "Interrupted", failed: true };
  if (event.reason === "refusal") return { mark: "✕", text: "Refused", failed: true };
  return { mark: "✕", text: "Ended on an error", failed: true };
}

const NOTICE_LABELS = {
  "task-notification": "Background task",
  "scheduled-trigger": "Scheduled",
  "peer": "Agent message",
  "peer-send-message": "Agent message",
  "channel": "Channel",
};

/** What a turn nobody typed is called, by the origin the engine gave it. */
export function noticeLabel(origin) {
  return NOTICE_LABELS[origin] ?? "Notification";
}

// An expanded row shows its whole text wrapped: inside the chip for a prompt,
// under the line for the rest. A virtual list is told each row's height, so the
// lines are estimated from character widths and the default line height (px at
// the size the text is drawn),
// a little generously: a spare line reads better than a cut one.
const DETAIL = {
  prompt: { narrow: 7.2, wide: 13.5, line: 21, inset: 130 },
  notice: { narrow: 6.8, wide: 12.5, line: 20, inset: 58 },
  end: { narrow: 6.8, wide: 12.5, line: 20, inset: 58 },
  tool: { narrow: 6.8, wide: 11.5, line: 18, inset: 58 },
};
export const MAX_LINES = 30;

/** The text a row cuts with an ellipsis when it is too long for one line. */
export function detailText(row) {
  if (row.kind === "tools") return "";
  if (row.kind === "tool") return row.summary ?? "";
  if (row.kind === "end") return describeEnd(row).text;
  return row.text ?? "";
}

/** How many lines `text` wraps to in `width` px, between 1 and MAX_LINES. */
export function countLines(text, width, narrow, wide) {
  let px = 0;
  for (const char of text) px += char.codePointAt(0) >= 0x1100 ? wide : narrow;
  return Math.min(MAX_LINES, Math.max(1, Math.ceil((px * 1.1) / Math.max(40, width))));
}

/** An expanded row's text, line height, text indent and whole height in a panel `width` px wide; null with no text. */
export function expansion(row, width) {
  const text = detailText(row), d = DETAIL[row.kind] ?? DETAIL.tool;
  if (!text) return null;
  // A call sits one step in from the `tools` row it belongs to, a subagent's one more.
  const indent = row.kind !== "tool" ? 40 : row.isSubagent ? 68 : 54;
  const inset = d.inset + (indent - 40);
  const lines = countLines(text, width - inset, d.narrow, d.wide);
  const height = row.kind === "prompt" ? 16 + Math.max(30, lines * d.line + 12) : row.height + lines * d.line + 6;
  return { text, lines, line: d.line, indent, height };
}

// The right end of every row: the focus button, a gap, then the time or duration.
export const TAIL = { pad: 18, time: 46, gap: 8, icon: 14 };

/** The transcript row a timeline row scrolls to, or null when it has none. */
export function jumpTarget(row) {
  if (row.kind === "tools") return null;
  if (row.kind === "tool") return row.isSubagent ? null : row.id;
  return row.target ?? null;
}

/** Whether a press `x` px from the left of a panel `width` px wide lands on the focus button. */
export function isOnFocusButton(x, width) {
  const right = width - TAIL.pad - TAIL.time - TAIL.gap;
  return Number.isFinite(x) && x >= right - TAIL.icon - 7 && x <= right + 5;
}
