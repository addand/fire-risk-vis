import { defineConfig } from 'vite';

// GitHub Pages serves the site under /<repo>/
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/fire-risk-vis/' : '/',
  test: { include: ['tests/**/*.test.js'] },
});
