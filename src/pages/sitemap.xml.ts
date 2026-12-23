// The sitemap: every page below, then every ecosystem project, as on the
// Webflow site (ecosystem tag pages are left out there too). Hand-written
// (the Webflow importer leaves this file alone).
import type { APIRoute } from 'astro';

import { collection } from '../lib/webflow';

const PAGES = [
  '/casestudies/bitazza',
  '/casestudies/chromepay',
  '/casestudies/peepl',
  '/casestudies/artrific',
  '/casestudies/sanduk',
  '/casestudies/mystic-valley',
  '/casestudies/freedom',
  '/casestudies/zneakrz',
  '/ecosystem',
  '/landing-operators',
  '/mobile',
  '/network',
  '/sdk',
  '/glossary',
  '/whitepaper',
  '/wallet-suite',
  '/fuseturnsfour',
  '/brand-kit',
  '/account-abstraction',
  '/thank-you',
  '/web3-business-grant-program',
  '/web3-business-grant-program/thank-you',
  '/get-fuse',
  '/iframe/footer',
  '/fusebox',
  '/manifesto',
  '/',
];

export const GET: APIRoute = ({ site }) => {
  const base = String(site).replace(/\/$/, '');
  const urls = [
    ...PAGES.map((path) => base + (path === '/' ? '' : path)),
    ...collection('ecosystem-projects').map(
      (project) => `${base}/ecosystem-project/${project.slug}`
    ),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((loc) => `  <url><loc>${loc}</loc></url>`).join('\n')}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
};
