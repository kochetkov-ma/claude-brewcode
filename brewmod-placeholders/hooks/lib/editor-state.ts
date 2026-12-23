// Module state shared by the editor hooks and the registry: names for highlight and typeahead.
import { compileMatchers, type Matchers } from './match'
import type { EditorEntry } from './editor'

export const DEFAULT_ENTRIES: readonly EditorEntry[] = [
  { name: 'm', description: 'Manager mode: orchestrate and delegate, never code in the main context' },
  { name: 'a', description: 'Architecture-first: delegate the design to expert agents before implementing' },
  { name: 'r', description: 'Two-phase review: review every significant change, then double-check each finding' },
  { name: 'rr', description: 'Anti-regression review: regression, project standard and functional correctness axes' },
  { name: 'go', description: "Autonomous work: no questions, own decisions, delivered to production by the project's flow" },
  { name: '+', description: 'Anti-drift cron for the current task; plan mode plans it as a step' },
  { name: 'c', description: 'Clean up: remove what this work left behind and prove that it is merged and closed' },
  { name: 'end', description: 'End the session: start nothing new, write a hand-over and the prompt for the next session' },
  { name: 'take', description: 'Take over: find another Claude Code session, restore its task graph and finish its work' },
  { name: 'fast', description: 'Work faster: an agent finds needless tasks, tests and reviews, then only the rest is done' },
]

let entries: readonly EditorEntry[] = DEFAULT_ENTRIES
let compiled: { entries: readonly EditorEntry[]; prefix: string; ms: Matchers } | null = null

// Registry hook (session.start): replace the names the editor knows; pass a NEW array each time.
export function setEditorEntries(next: readonly EditorEntry[]): void {
  entries = next
}

export function getEditorEntries(): readonly EditorEntry[] {
  return entries
}

// Matchers for the current entries; rebuilt only when the entries array or the prefix changes.
export function editorMatchers(prefix: string): Matchers {
  if (compiled === null || compiled.entries !== entries || compiled.prefix !== prefix) {
    compiled = { entries, prefix, ms: compileMatchers(prefix, entries.map((e) => e.name), new Set(entries.filter((e) => e.isInline === true).map((e) => e.name.toLowerCase()))) }
  }
  return compiled.ms
}
