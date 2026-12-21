export type Effort = string

declare module 'claude-code' {
  interface PluginState {
    // toastedAt = engine mode version of the plan visit that already showed its toast
    'brewmod-plan-effort': { session: Effort; toastedAt: number }
  }
}
