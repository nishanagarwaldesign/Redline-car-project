import { defineConfig } from 'astro/config';

// Static output: Cloudflare Workers serves dist/ through the static-assets
// binding, with a thin Worker in front (see worker/index.ts).
export default defineConfig({
  output: 'static',
  build: { assets: '_assets' },
  devToolbar: { enabled: false },
});
