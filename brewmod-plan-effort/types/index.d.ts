export type Effort = string

declare module 'claude-code' {
  interface PluginState {
    // toastedAt = engine mode version of the plan visit that showed its toast; raised = `<version> <level>` of its last raised message
    'brewmod-plan-effort': { session: Effort; toastedAt: number; raised: string }
  }
}
