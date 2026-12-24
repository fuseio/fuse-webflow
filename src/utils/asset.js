// Images from Webflow are in public/wf, served by the same deployment as these
// scripts. While the pages are still hosted by Webflow, www.fuse.io loads its
// scripts from fuse-webflow.fuse.io, so a bare /wf/… path would point at
// Webflow: resolve it against the script's own origin instead. Once the site is
// served from this repo, that origin is the page's own.
// document.currentScript is only set while a script first runs: read it now.
const script = document.currentScript;
const origin = script && script.src ? new URL(script.src).origin : '';

export const asset = (path) => origin + path;
