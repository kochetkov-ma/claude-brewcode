import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import pagefind from 'astro-pagefind';
import rehypeExternalLinks from 'rehype-external-links';
import {
  transformerNotationDiff,
  transformerNotationHighlight,
} from '@shikijs/transformers';

export default defineConfig({
  output: 'static',
  site: 'https://doc-claude.brewcode.app',
  integrations: [
    mdx(),
    // `/` is a 301 to /getting-started/ (Caddy): keep redirects out of the sitemap.
    sitemap({ filter: (page) => new URL(page).pathname !== '/' }),
    pagefind(),
  ],
  // 0 = never inline assets or scripts, so the CSP needs no script 'unsafe-inline' or data: for scripts.
  // cssTarget: the first browsers with oklch(); without it Lightning CSS writes media ranges Safari < 16.4 cannot read.
  vite: { build: { assetsInlineLimit: 0, cssTarget: ['chrome111', 'firefox113', 'safari15.4', 'ios15.4'] } },
  // Astro 7 default 'jsx' drops line-break spaces between inline elements.
  compressHTML: true,
  markdown: {
    shikiConfig: {
      theme: 'catppuccin-mocha',
      wrap: true,
      transformers: [transformerNotationDiff(), transformerNotationHighlight()],
    },
    processor: unified({
      rehypePlugins: [
        [
          rehypeExternalLinks,
          {
            target: '_blank',
            rel: ['noopener', 'noreferrer'],
            test: (node) => /^https?:\/\//.test(node.properties?.href ?? ''),
          },
        ],
      ],
    }),
  },
});
