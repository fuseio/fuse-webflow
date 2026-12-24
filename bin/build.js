import * as esbuild from 'esbuild';
import { readdirSync } from 'fs';
import { join, sep } from 'path';

// Config output
// Written into public/, so the site serves them at /scripts/*.js and /styles/*.css.
const BUILD_DIRECTORY = 'public';
const PRODUCTION = process.env.NODE_ENV === 'production';

// Config entrypoint files
const ENTRY_POINTS = [
  'src/scripts/ecosystem.js',
  'src/scripts/glossary.js',
  'src/scripts/home.js',
  'src/scripts/main.js',
  'src/scripts/operator-grant-program.js',
  'src/scripts/web3-business-grant-program.js',
  'src/scripts/network.js',
  'src/scripts/manifesto.js',
  'src/scripts/feature-flags.js',
  'src/scripts/case-studies/bitazza.js',
  'src/scripts/case-studies/zneakrz.js',
  'src/scripts/case-studies/freedom.js',
  'src/scripts/case-studies/mystic-valley.js',
  'src/scripts/case-studies/sanduk.js',
  'src/styles/main.css',
  'src/styles/home.css',
  'src/styles/glossary.css',
  'src/styles/ecosystem.css',
  'src/styles/node-sale.css',
  'src/styles/manifesto.css',
];

// Config dev serving
const LIVE_RELOAD = !PRODUCTION;
const SERVE_PORT = 3000;
const SERVE_ORIGIN = `http://localhost:${SERVE_PORT}`;

// Create context
const context = await esbuild.context({
  bundle: true,
  entryPoints: ENTRY_POINTS,
  outdir: BUILD_DIRECTORY,
  minify: PRODUCTION,
  sourcemap: !PRODUCTION,
  target: PRODUCTION ? 'es2020' : 'esnext',
  inject: LIVE_RELOAD ? ['./bin/live-reload.js'] : undefined,
  // Images in public/wf/ are served by the site: leave url(/wf/…) as it is.
  external: ['/wf/*'],
  define: {
    SERVE_ORIGIN: JSON.stringify(SERVE_ORIGIN),
  },
});

// Build files in prod
if (PRODUCTION) {
  await context.rebuild();
  context.dispose();
}

// Watch and serve files in dev
else {
  await context.watch();
  await context
    .serve({
      servedir: BUILD_DIRECTORY,
      port: SERVE_PORT,
    })
    .then(logServedFiles);
}

/**
 * Logs information about the files that are being served during local development.
 */
function logServedFiles() {
  /**
   * Recursively gets all files in a directory.
   * @param {string} dirPath
   * @returns {string[]} An array of file paths.
   */
  const getFiles = (dirPath) => {
    const files = readdirSync(dirPath, { withFileTypes: true }).map((dirent) => {
      const path = join(dirPath, dirent.name);
      return dirent.isDirectory() ? getFiles(path) : path;
    });

    return files.flat();
  };

  const files = getFiles(BUILD_DIRECTORY);

  const filesInfo = files
    .map((file) => {
      if (file.endsWith('.map')) return;

      // Normalize path and create file location
      const paths = file.split(sep);
      paths[0] = SERVE_ORIGIN;

      const location = paths.join('/');

      // Create import suggestion
      const tag = location.endsWith('.css')
        ? `<link href="${location}" rel="stylesheet" type="text/css"/>`
        : `<script defer src="${location}"></script>`;

      return {
        'File Location': location,
        'Import Suggestion': tag,
      };
    })
    .filter(Boolean);

  // eslint-disable-next-line no-console
  console.table(filesInfo);
}