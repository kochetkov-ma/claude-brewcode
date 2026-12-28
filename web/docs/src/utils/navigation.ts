export interface NavItem {
  title: string;
  slug: string;
  children?: NavItem[];
  hidden?: boolean;
}

export interface NavSection {
  title: string;
  items: NavItem[];
  kind?: 'start' | 'mod' | 'plugin' | 'meta';
  slug?: string;
  eyebrow?: string;
  collapsible?: boolean;
}

export const navigation: NavSection[] = [
  {
    title: 'Getting Started',
    kind: 'start',
    items: [
      { title: 'Introduction', slug: 'getting-started' },
      { title: 'Installation', slug: 'installation' },
      { title: 'Quick Start', slug: 'quickstart' },
      { title: 'Recommended flow', slug: 'recommended-flow' },
      { title: 'Full Setup', slug: 'full-setup' },
      { title: 'FAQ', slug: 'faq' },
    ],
  },
  {
    title: 'Mods',
    kind: 'mod',
    items: [
      { title: 'All mods', slug: 'mods/overview' },
      { title: 'Prompt placeholders', slug: 'mods/placeholders' },
      { title: 'Write your own placeholder', slug: 'mods/placeholders-own' },
      { title: 'Placeholders in detail', slug: 'mods/placeholders-details' },
      { title: 'Plan-mode effort', slug: 'mods/plan-effort' },
      { title: 'Reminders', slug: 'mods/reminders' },
    ],
  },
  {
    title: 'Brewcode',
    kind: 'plugin',
    slug: 'brewcode/overview',
    collapsible: true,
    eyebrow: 'Plugins',
    items: [
      {
        title: 'Skills',
        slug: 'brewcode/skills',
        children: [
          { title: 'setup-status', slug: 'brewcode/skills/setup-status' },
          { title: 'semble-setup', slug: 'brewcode/skills/semble-setup' },
          { title: 'convention-setup', slug: 'brewcode/skills/convention-setup' },
          { title: 'teams-setup', slug: 'brewcode/skills/teams-setup' },
          { title: 'superreview-setup', slug: 'brewcode/skills/superreview-setup' },
          { title: '/superreview', slug: 'brewcode/skills/review' },
          { title: 'freshness-setup', slug: 'brewcode/skills/freshness-setup' },
          { title: 'e2e', slug: 'brewcode/skills/e2e' },
          { title: 'ci-tests', slug: 'brewcode/skills/ci-tests' },
        ],
      },
      {
        title: 'Agents',
        slug: 'brewcode/agents',
        children: [
          { title: 'skill-creator', slug: 'brewcode/agents/skill-creator' },
          { title: 'agent-creator', slug: 'brewcode/agents/agent-creator' },
          { title: 'hook-creator', slug: 'brewcode/agents/hook-creator' },
          { title: 'mod-creator', slug: 'brewcode/agents/mod-creator' },
          { title: 'bash-expert', slug: 'brewcode/agents/bash-expert' },
        ],
      },
      { title: 'Hooks', slug: 'brewcode/hooks' },
    ],
  },
  {
    title: 'Brewtools',
    kind: 'plugin',
    slug: 'brewtools/overview',
    collapsible: true,
    items: [
      {
        title: 'Skills',
        slug: 'brewtools/skills',
        children: [
          { title: 'agent-deadline-setup', slug: 'brewtools/skills/agent-deadline-setup' },
          { title: 'plugin-update', slug: 'brewtools/skills/plugin-update' },
          { title: 'task-board-setup', slug: 'brewtools/skills/task-board-setup' },
          { title: 'text-human', slug: 'brewtools/skills/text-human' },
          { title: 'text-optimize', slug: 'brewtools/skills/text-optimize' },
        ],
      },
      {
        title: 'Agents',
        slug: 'brewtools/agents',
        children: [
          { title: 'deploy-admin', slug: 'brewtools/agents/deploy-admin' },
        ],
      },
    ],
  },
  {
    title: 'Brewdoc',
    kind: 'plugin',
    slug: 'brewdoc/overview',
    collapsible: true,
    items: [
      {
        title: 'Skills',
        slug: 'brewdoc/skills',
        children: [
          { title: 'memory-sync-setup', slug: 'brewdoc/skills/memory-sync-setup' },
          { title: 'publish', slug: 'brewdoc/skills/publish' },
        ],
      },
    ],
  },
  {
    title: 'Legal',
    kind: 'meta',
    items: [
      { title: 'License', slug: 'license' },
    ],
  },
];
