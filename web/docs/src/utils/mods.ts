// Single source for mod promo copy; ModPromo and mods/overview.mdx read it. Edit text here, never in MDX.
export interface ModInfo {
  name: string;
  slug: string;
  pitch: string;
  try: string;
  icon: string;
}

export const mods: ModInfo[] = [
  {
    name: 'Prompt placeholders',
    slug: 'placeholders',
    pitch: 'Type ++r, get a whole instruction block.',
    try: '++r',
    icon: 'puzzle',
  },
  {
    name: 'Plan-mode effort',
    slug: 'plan-effort',
    pitch: 'xhigh while Claude plans, your session effort everywhere else.',
    try: '/plan add CSV export to the invoice list',
    icon: 'brain',
  },
  {
    name: 'Reminders',
    slug: 'reminders',
    pitch: 'Say it once: a file in your repo, shown above the prompt when due, run with **1.',
    try: 'remind me tomorrow at 9 to check prod',
    icon: 'clock',
  },
];

// Build-time guard: every mod slug must have a docs page.
export function assertModPages(ids: string[]): void {
  const known = new Set(ids);
  for (const m of mods) {
    if (!known.has(`mods/${m.slug}`)) {
      throw new Error(`[mods.ts] no docs page for mod slug "${m.slug}" (expected mods/${m.slug}.mdx)`);
    }
  }
}
