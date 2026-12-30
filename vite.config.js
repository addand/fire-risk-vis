import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

// GitHub Pages serves the site under /<repo>/
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/fire-risk-vis/' : '/',
  build: {
    // Multi-page: the original dashboard (index.html) and the retirement life game (game/index.html → dist/game/index.html).
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        game: resolve(root, 'game/index.html'),
      },
    },
  },
  test: { include: ['tests/**/*.test.js'] },
});
