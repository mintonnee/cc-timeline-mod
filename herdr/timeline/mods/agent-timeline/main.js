// The focused agent's session timeline: prompts, tool calls and turn ends, as
// the Claude Code agent-timeline mod records them under ~/.claude/agent-timeline.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { agents, focused, home, hc, props, exec, run, notify, readTextFile, watchFolder, theme, settings, nextCommand } from "herdr";
import { parseTimeline, parsePointer, toRows, formatDuration, formatClock, describeEnd, noticeLabel, expansion, jumpTarget, isOnFocusButton, TAIL, HEIGHT, parseHead, sortHeads, folderName, formatAgo, resumeCommand } from "./model.js";

const SPINNER = "mods/workspace-chrome/spinner.svg", FOCUS = "mods/agent-timeline/focus.svg";
// The session list reads this many heads, the most recently written.
const MAX_SESSIONS = 60;

// The agent the person is on; null when focus is somewhere else.
function focusedAgent() {
  const list = agents(), f = focused();
  return list.find((a) => a.address === f?.terminal) ?? list.find((a) => a.address === f?.agent) ?? list.find((a) => a.focused) ?? null;
}

export default class AgentTimeline extends View {
  init(_props, cx) {
    this.root = `${home()}/.claude/agent-timeline`;
    this.address = null; this.rows = []; this.timeline = null; this.missing = null;
    this.follow = true; this.expanded = new Set(); this.scroll = VirtualListScrollHandle.new();
    // `pinned`: the session picked from the list (its head), shown in place of the focused agent's.
    // `live`: session id -> the terminal running it now.
    this.listing = false; this.pinned = null; this.heads = []; this.live = new Map();
    this.pick();
    this.load(cx);
    cx.timer.every(10000, (cx) => this.load(cx));
    // Key-bindable: "agent-timeline.expand" opens every row, "agent-timeline.collapse" closes them.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // Opened rows push the newest out of view, so following stops until "↓ Latest".
        if (command === "sessions") { this.listing = !this.listing; if (this.listing) this.loadSessions(cx); }
        else if (command === "expand") {
          // Twice: the first pass opens the runs of tool calls, the second the calls themselves.
          for (let pass = 0; pass < 2; pass++) { this.expanded = new Set(this.rows.map((row) => row.key)); this.rows = toRows(this.timeline, this.expanded); }
          this.follow = false;
        } else if (command === "collapse") { this.expanded = new Set(); this.rows = toRows(this.timeline, this.expanded); }
        else continue;
        cx.notify();
      }
    });
    cx.spawn(async (cx) => {
      // The folder appears with the first recorded session; the timer covers until then.
      for (;;) {
        try { await watchFolder(this.root); }
        catch { return; }
        this.load(cx);
        if (this.listing || this.pinned) this.loadSessions(cx);
      }
    });
  }

  close() { this.scroll.release(); }

  // Follows focus onto an agent and stays on the last one when focus leaves.
  pick() {
    if (this.pinned) return false;
    const list = agents();
    const next = focusedAgent()?.address
      ?? (list.some((a) => a.address === this.address) ? this.address : null)
      ?? [...list].sort((a, b) => b.seq - a.seq)[0]?.address ?? null;
    if (next === this.address) return false;
    this.address = next; this.clear();
    return true;
  }

  clear() { this.rows = []; this.timeline = null; this.missing = null; this.follow = true; this.expanded = new Set(); }

  // What `load` reads: the pinned session, else the focused agent's.
  key() { return this.pinned ? `session:${this.pinned.sessionId}` : this.address ? `terminal:${this.address}` : null; }

  // Shows a session from the list (null: back to following the focused agent).
  pin(head, cx) {
    this.pinned = head; this.listing = false; this.address = null; this.clear();
    this.pick();
    this.load(cx);
    cx.notify();
  }

  // The sessions with a head, newest first, and which terminals run which.
  loadSessions(cx) {
    if (this.loadingSessions) return;
    this.loadingSessions = true;
    cx.spawn(async (cx) => {
      try {
        const folder = `${this.root}/heads`;
        const listed = await exec("/bin/ls", ["-t", folder]).catch(() => null);
        const names = (listed?.code === 0 ? listed.stdout.split("\n") : []).filter((name) => name.endsWith(".json")).slice(0, MAX_SESSIONS);
        const heads = await Promise.all(names.map((name) => readTextFile(`${folder}/${name}`).then(parseHead, () => null)));
        const live = new Map();
        await Promise.all(agents().filter((a) => !a.address.includes("/")).map(async (a) => {
          const pointer = parsePointer(await readTextFile(`${this.root}/terminals/${a.address}.json`).catch(() => null));
          if (pointer) live.set(pointer.sessionId, a.address);
        }));
        this.heads = sortHeads(heads); this.live = live;
      } catch (e) {
        console.log(`agent-timeline: ${String(e)}`);
      } finally {
        this.loadingSessions = false;
        cx.notify();
      }
    });
  }

  // Takes a session up again: its own terminal when one still runs it, else a
  // new tab running `claude --resume` in the folder it ran in.
  resume(head, cx) {
    const address = this.live.get(head.sessionId);
    if (address) run("agent.focus", { terminal: address });
    else run("tab.new", resumeCommand(head));
    this.pin(null, cx);
  }

  load(cx) {
    const key = this.key(), address = this.address;
    let sessionId = this.pinned?.sessionId;
    if (!key || this.loading) { this.again = Boolean(key); return; }
    this.loading = true; this.again = false;
    cx.spawn(async (cx) => {
      try {
        if (!sessionId) {
          // A terminal on another machine keeps its files there; not read yet.
          if (address.includes("/")) { this.missing = "remote"; return; }
          const pointer = parsePointer(await readTextFile(`${this.root}/terminals/${address}.json`));
          if (this.key() !== key) return;
          if (!pointer) { this.missing = "none"; return; }
          sessionId = pointer.sessionId;
        }
        const timeline = parseTimeline(await readTextFile(`${this.root}/sessions/${sessionId}.json`));
        if (this.key() !== key) return;
        // A read in the middle of a write parses as nothing: keep what is shown.
        if (!timeline) { if (!this.timeline) this.missing = "none"; return; }
        if (timeline.sessionId === this.timeline?.sessionId && timeline.updatedAt === this.timeline.updatedAt) return;
        const grew = timeline.events.length !== this.timeline?.events.length || timeline.sessionId !== this.timeline?.sessionId;
        this.timeline = timeline; this.rows = toRows(timeline, this.expanded); this.missing = null;
        if (grew && this.follow) this.scroll.scroll_to_bottom();
      } catch (e) {
        if (this.key() === key && !this.timeline) this.missing = "none";
        console.log(`agent-timeline: ${String(e)}`);
      } finally {
        this.loading = false;
        cx.notify();
        if (this.again || this.key() !== key) this.load(cx);
      }
    });
  }

  // Scrolls the agent's own transcript to a row: the Claude Code mod answers
  // /timeline-jump, which has to be typed into the agent's terminal to count as
  // the person's own input (the only time a transcript may be scrolled).
  jump(row, cx) {
    const address = this.jumpAddress(), target = jumpTarget(row);
    if (!address || !target) return;
    cx.spawn(async () => {
      const sent = await hc(["send", address, `/timeline-jump ${target}`]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (sent.code !== 0) notify({ title: "Timeline", body: `Could not reach the agent: ${(sent.stderr || "hc send failed").trim().slice(0, 160)}`, level: "warning" });
    });
  }

  // The terminal whose transcript the focus buttons scroll; none for a session nothing runs.
  jumpAddress() { return this.pinned ? this.live.get(this.pinned.sessionId) ?? null : this.address; }

  button(id, label, t, onClick) {
    return div().id(id).h(24).px(8).flex().flex_none().items_center().rounded(6).border_1().border_color(t.border)
      .text_size(11).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(onClick).child(label);
  }

  // A session in the list: its first prompt, then where it ran and its newest prompt.
  session(head, t, w, now) {
    const address = this.live.get(head.sessionId);
    const where = `${folderName(head.cwd)} · ${address ?? "ended"}`;
    return v_flex().w(w).h(HEIGHT.session).flex_none().justify_center().gap(2).px(14).cursor_pointer()
      .child(h_flex().w_full().gap(8).items_center()
        .child(div().w(7).h(7).flex_none().rounded(4).when(Boolean(address), (el) => el.bg(head.isWorking ? t.working : t.done)))
        .child(div().flex_1().min_w(0).truncate().text_color(head.sessionId === this.shown ? t.accent : t.foreground).child(head.title || "No prompt yet"))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(formatAgo(head.updatedAt, now))))
      .child(div().w_full().pl(15).truncate().text_size(11).text_color(t.dim).child(head.last && head.last !== head.title ? `${where} · ${head.last}` : where));
  }

  sessions(t, width) {
    const now = Date.now(), heads = this.heads;
    if (!heads.length) return div().p(14).text_size(12).text_color(t.dim).whitespace_normal().child("No sessions recorded yet. A session is listed once a turn starts in it with the agent-timeline mod for Claude Code loaded.");
    return div().id("sessions-body").flex_1().min_h(0).relative()
      .child(v_virtual_list("session-rows", heads.length, heads.map(() => HEIGHT.session), (i) => heads[i].sessionId,
        (range) => heads.slice(range.start, range.end).map((head) => this.session(head, t, width, now)))
        .on_item_click((key, cx) => { const head = this.heads.find((h) => h.sessionId === key); if (head) this.pin(head, cx); })
        .size_full())
      .child(Scrollbar.vertical("session-rows").viewport_from_layout().absolute().inset_0());
  }

  // The right end of a row: the focus button where the row has a place in the
  // transcript, then its time or duration in a column of one width, so the
  // button sits at the same x on every row (see `isOnFocusButton`).
  tail(row, t, text) {
    return h_flex().flex_none().gap(TAIL.gap).items_center()
      .child(this.canJump && jumpTarget(row) ? svg(FOCUS).size(TAIL.icon).flex_none().text_color(t.muted) : div().w(TAIL.icon).flex_none())
      .child(div().w(TAIL.time).flex_none().text_right().text_size(11).text_color(t.dim).child(text));
  }

  // A virtual list measures rows by their content, so each is given the panel's width.
  // `open` is the row's expansion when the person clicked it open, else null.
  row(row, t, mono, w, open) {
    if (row.kind === "prompt") {
      return v_flex().w(w).h(open?.height ?? row.height).flex_none().justify_end().px(10).pb(4).cursor_pointer()
        .child(h_flex().w_full().h(open ? open.height - 16 : 30).px(8).gap(8).rounded(7).bg(t.raised).overflow_hidden()
          .when(Boolean(open), (el) => el.items_start().py(6)).when(!open, (el) => el.items_center())
          .child(div().flex_none().text_color(t.accent).font_semibold().child("›"))
          .child(open ? div().flex_1().min_w(0).whitespace_normal().text_color(t.foreground).child(open.text)
            : div().flex_1().min_w(0).truncate().text_color(t.foreground).child(row.text || "Continued"))
          .child(this.tail(row, t, formatClock(row.at))));
    }
    // The one-line form; opened, its text moves below, whole.
    const cut = (el, text) => open ? div().flex_1() : el.flex_1().min_w(0).truncate().child(text);
    let line, detail = (el) => el.text_size(12).text_color(t.muted);
    if (row.kind === "notice") {
      line = h_flex().w(w).h(row.height).flex_none().items_end().pl(20).pr(18).pb(4).gap(8)
        .child(div().w(12).flex_none().text_color(t.dim).child("◦"))
        .child(div().flex_none().text_size(12).text_color(t.muted).child(noticeLabel(row.origin)))
        .child(cut(div().text_size(12).text_color(t.dim), row.text))
        .child(this.tail(row, t, formatClock(row.at)));
    } else if (row.kind === "end") {
      const end = describeEnd(row);
      line = h_flex().w(w).h(row.height).flex_none().pl(20).pr(18).gap(8).items_center()
        .child(div().w(12).flex_none().text_color(end.failed ? t.ansi1 : t.done).child(end.mark))
        .child(open ? div().flex_1().text_size(12).text_color(t.dim).child("Answer") : cut(div().text_color(t.muted), end.text))
        .child(this.tail(row, t, formatDuration(row.ms)));
    } else if (row.kind === "tools") {
      // A run of tool calls as one line: what is running now, else what ran.
      const now = row.running;
      return h_flex().w(w).h(row.height).flex_none().pl(20).pr(18).gap(8).items_center().cursor_pointer()
        .child(now ? svg(SPINNER).size(12).flex_none().text_color(t.working).spin(900)
          : div().w(12).flex_none().text_color(row.failed ? t.ansi1 : t.dim).child(row.isOpen ? "⌄" : "›"))
        .child(div().flex_none().text_size(12).text_color(now ? t.foreground : t.dim).child(now ? now.tool : row.count === 1 ? "1 tool call" : `${row.count} tool calls`))
        .child(now ? div().flex_1().min_w(0).truncate().font_family(mono).text_size(11).text_color(t.dim).child(now.summary)
          : div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(row.failed ? `${row.names} · ${row.failed} failed` : row.names))
        .child(this.tail(row, t, now ? (row.count > 1 ? `${row.count} calls` : "") : formatDuration(row.ms)));
    } else {
      const mark = row.state === "running" ? svg(SPINNER).size(12).flex_none().text_color(t.working).spin(900)
        : div().w(12).flex_none().text_color(row.state === "error" ? t.ansi1 : row.state === "denied" ? t.blocked : t.dim)
          .child(row.state === "error" ? "✕" : row.state === "denied" ? "⊘" : "•");
      line = h_flex().w(w).h(row.height).flex_none().pl(row.isSubagent ? 48 : 34).pr(18).gap(8).items_center()
        .child(mark)
        .child(div().flex_none().text_color(row.state === "running" ? t.foreground : t.muted).child(row.tool))
        .child(cut(div().font_family(mono).text_size(11).text_color(t.dim), row.summary))
        .child(this.tail(row, t, row.state === "running" ? "" : formatDuration(row.ms)));
      detail = (el) => el.font_family(mono).text_size(11).text_color(t.muted);
    }
    if (!open) return line.cursor_pointer();
    return v_flex().w(w).h(open.height).flex_none().overflow_hidden().cursor_pointer()
      .child(line)
      .child(detail(div().w(w).pl(open.indent).pr(18).whitespace_normal()).child(open.text));
  }

  render(cx) {
    if (this.pick()) this.load(cx);
    const t = theme(), mono = settings().font_family ?? "JetBrains Mono", width = Math.max(120, (this.width ?? 340) - 2);
    const opened = this.rows.map((row) => this.expanded.has(row.key) ? expansion(row, width) : null);
    const agent = agents().find((a) => a.address === this.address);
    const pinned = this.pinned, live = pinned ? this.live.get(pinned.sessionId) : null;
    this.canJump = Boolean(this.jumpAddress());
    // Named in the list: the session the panel would show without it.
    this.shown = pinned?.sessionId ?? this.timeline?.sessionId ?? null;
    const empty = pinned ? (this.rows.length ? null : this.missing ? "This session's timeline is no longer on disk." : "")
      : !this.address ? "No agent is running"
      : this.missing === "remote" ? "Timelines of agents on other machines are not read yet"
      : this.missing === "none" || !this.rows.length ? (agent?.app === "claude-code" || !agent?.app
        ? "Nothing recorded yet. Timelines come from the agent-timeline mod for Claude Code."
        : `No timeline for ${agent.program?.name ?? agent.app}. Only Claude Code sessions are recorded.`)
      : null;
    // Bare in the sheet's panel, like Herdr's Files and Changes: no card, a 32px header.
    const bare = props()?.bare === true;
    const head = (px) => h_flex().h(bare ? 32 : 42).flex_none().px(px).gap(8).items_center()
      .when(bare, (el) => el.text_size(12.5)).when(!bare, (el) => el.border_b(1).border_color(t.border));
    const title = (text) => (bare ? div().font_medium() : div().font_semibold()).child(text);
    return v_flex().id("agent-timeline").on_size_change((size, cx) => { if (size.width !== this.width) { this.width = size.width; cx.notify(); } }).size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, (el) => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .child(this.listing
        // The list: a click shows a session; closing it goes back to the focused agent.
        ? head(14)
          .child(title("Sessions").flex_1())
          .child(this.button("sessions-close", "Follow focus", t, (_e, cx) => this.pin(null, cx)))
        : pinned
        ? head(10)
          .child(this.button("sessions-back", "‹ Sessions", t, (_e, cx) => { this.listing = true; this.loadSessions(cx); cx.notify(); }))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(pinned.title || folderName(pinned.cwd)))
          .child(this.button("sessions-resume", live ? `Go to ${live}` : "Resume", t, (_e, cx) => this.resume(pinned, cx)))
        : head(14)
          .child(title("Timeline"))
          .child(div().flex_1().min_w(0).truncate().text_right().text_size(bare ? 12.5 : 12).text_color(t.dim).child(agent ? `${agent.space_name} · ${agent.title || agent.program?.name || agent.address}` : ""))
          .when(Boolean(agent), (el) => el.child(div().w(8).h(8).flex_none().rounded(4).bg(t[agent.status] ?? t.unknown)))
          .child(this.button("sessions-open", "Sessions", t, (_e, cx) => { this.listing = true; this.loadSessions(cx); cx.notify(); })))
      .when(this.listing, (el) => el.child(this.sessions(t, width)))
      .when(!this.listing && Boolean(empty), (el) => el.child(div().p(14).text_size(12).text_color(t.dim).whitespace_normal().child(empty)))
      .when(!this.listing && !empty, (el) => el.child(div().id("timeline-body").flex_1().min_h(0).relative()
        .on_scroll_wheel((_e, cx) => { if (this.follow) { this.follow = false; cx.notify(); } })
        // A list reports which row was clicked, not where: the press is noted here first.
        .on_mouse_down("left", (e) => { this.pressX = e.local_position?.x; })
        .child(v_virtual_list("timeline-rows", this.rows.length, this.rows.map((r, i) => opened[i]?.height ?? r.height), (i) => this.rows[i].key,
          (range) => this.rows.slice(range.start, range.end).map((row, i) => this.row(row, t, mono, width, opened[range.start + i])))
          // A click opens a row to its whole text, and closes it again.
          // on the focus button it scrolls the agent's transcript there instead.
          .on_item_click((key, cx) => {
            const row = this.rows.find((r) => r.key === key), x = this.pressX;
            this.pressX = undefined;
            if (row && this.canJump && jumpTarget(row) && isOnFocusButton(x, width)) { this.jump(row, cx); return; }
            if (!this.expanded.delete(key)) this.expanded.add(key);
            if (row?.kind === "tools") this.rows = toRows(this.timeline, this.expanded);
            cx.notify();
          })
          .track_scroll(this.scroll).size_full())
        .child(Scrollbar.vertical("timeline-rows").viewport_from_layout().absolute().inset_0())
        .when(!this.follow, (el) => el.child(div().id("timeline-latest").absolute().bottom(10).right(18).h(24).px(10).flex().items_center().rounded(12)
          .bg(t.raised).border_1().border_color(t.border).text_size(11).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.follow = true; this.scroll.scroll_to_bottom(); cx.notify(); })
          .child("↓ Latest")))));
  }
}
