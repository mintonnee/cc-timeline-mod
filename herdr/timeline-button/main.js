// The Timeline button: a block beside Herdr's own tab bar that opens or closes
// the timeline page of the right panel, drawn like the tab bar's Files and
// Changes buttons. Herdr's tab bar is left as it ships.
//
// Remembering the page per space is the tab bar's: it saves whichever child of
// `panel-body` each space had open, but restores only children listed in
// shared("workspace.panels"). So this adds "timeline" there while the layout
// has a timeline page. The tab bar draws buttons for "files" and "changes"
// alone, so the entry adds no second button.
import { View, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, theme, layout, shared, setShared } from "herdr";

const PAGE = "timeline";
// What Herdr's tab bar uses while the setting is unset.
const DEFAULT_PANELS = ["files", "changes"];
const stop = (_e, cx) => cx.stop_propagation();

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

function rememberPage(root) {
  if (!find(root, "panel-body")?.children?.some((child) => child.id === PAGE)) return;
  const panels = shared("workspace.panels");
  const list = Array.isArray(panels) ? panels : DEFAULT_PANELS;
  if (!list.includes(PAGE)) setShared("workspace.panels", [...list, PAGE]);
}

export default class TimelineButton extends View {
  render() {
    const root = layout();
    rememberPage(root);
    const t = theme();
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const on = Boolean(body) && body.active === PAGE && !panel?.hidden;
    return h_flex().size_full().pl(3).pr(10).items_center().bg(t.chrome).border_b(1).border_color(t.border).child(
      h_flex().id("timeline-open").h(26).px(8).gap(5).flex_none().items_center().rounded(6).text_size(12)
        .bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop)
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else {
            run("layout.select", { stack: "panel-body", child: PAGE });
            run("layout.show", { id: "panel" });
          }
        })
        .child(svg("mods/timeline-button/timeline.svg").size(14))
        .child("Timeline"));
  }
}
