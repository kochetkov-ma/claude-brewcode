export type Effort = string

declare module 'claude-code' {
  interface PluginState {
    // toastedAt = plan visit that showed its toast (engine mode version, or turn id); raised = `<visit> <level>` of its last raised message
    // planTurn = id of the running turn that writes a plan for the sidebar, '' = none
    'brewmod-plan-effort': { session: Effort; toastedAt: string; raised: string; planTurn: string }
  }
}
