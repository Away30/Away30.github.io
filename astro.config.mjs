import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://away30.github.io',
  trailingSlash: 'always',
  build: { format: 'directory' },
});
