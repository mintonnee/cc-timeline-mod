/** Pane row ids opened to their whole text. */
export type ExpandedRows = string[]

declare module 'claude-code' {
  interface PluginState {
    'agent-timeline': {
      /** Bumped on every recorded change, so the pane redraws. */
      revision: number
      /** The pane rows opened to their whole text, by row id. */
      expanded: Shaped<ExpandedRows>
    }
  }
}
