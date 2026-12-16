import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// GitHub Pages serves the site under /<repo>/
// Two pages: index.html (試算工具) and learn.html (方法與資料).
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/fire-risk-vis/' : '/',
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        learn: resolve(import.meta.dirname, 'learn.html'),
      },
    },
  },
  test: { include: ['tests/**/*.test.js'] },
});
