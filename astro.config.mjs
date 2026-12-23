import { defineConfig } from 'astro/config';

// Static site. URLs match the Webflow site exactly: /ecosystem,
// /ecosystem-project/<slug>, with no trailing slash (vercel.json serves
// /ecosystem from ecosystem.html).
export default defineConfig({
  site: 'https://www.fuse.io',
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  // Keep the imported markup byte-for-byte; inline scripts depend on it.
  compressHTML: false,
  devToolbar: { enabled: false },
});
