// Webflow import settings for www.fuse.io. See scripts/webflow-import/index.mjs.
export default {
  origin: 'https://www.fuse.io',

  // Static pages, by their Webflow path (the live sitemap, plus the 404 page).
  pages: [
    '/', '/ecosystem', '/landing-operators', '/mobile', '/network', '/sdk', '/glossary',
    '/whitepaper', '/wallet-suite', '/fuseturnsfour', '/brand-kit', '/account-abstraction',
    '/thank-you', '/web3-business-grant-program', '/web3-business-grant-program/thank-you',
    '/get-fuse', '/iframe/footer', '/fusebox', '/manifesto', '/404',
    // Case studies are static Webflow pages in a folder, each with its own design.
    '/casestudies/bitazza', '/casestudies/chromepay', '/casestudies/peepl', '/casestudies/artrific',
    '/casestudies/sanduk', '/casestudies/mystic-valley', '/casestudies/freedom', '/casestudies/zneakrz',
  ],
  notFound: '/404',

  // CMS collections. Item pages are found in the sitemap and in links on the pages above.
  collections: [
    {
      name: 'ecosystem-projects',
      path: '/ecosystem-project',
      // Inferred field name → name used in src/content/ecosystem-projects/*.json.
      fields: {
        divText: 'name',
        ogImage: 'logo',
        linkHref: 'canonical',
        body: 'jsonLd',
        pText: 'summary',
        body2: 'about',
        ecosystemButtonHref: 'website',
        pText4: 'createdOn',
        epHeaderHeroImageSizes: 'logoSizes',
        epHeaderHeroImageSrcset: 'logoSrcset',
        divHtml: 'heroTagsHtml',
        divHtml2: 'tagsHtml',
        body3: 'tagsScript',
        body4: 'featuredBadgeScript',
        body5: 'badgeScript',
        epCtaSocialHref: 'mediumUrl',
        epCtaSocialClass: 'mediumClass',
        epCtaSocialTarget: 'mediumTarget',
        epCtaSocialHref2: 'githubUrl',
        epCtaSocialClass2: 'githubClass',
        epCtaSocialTarget2: 'githubTarget',
        epCtaSocialHref3: 'twitterUrl',
        epCtaSocialClass3: 'twitterClass',
        epCtaSocialTarget3: 'twitterTarget',
        epCtaSocialHref4: 'telegramUrl',
        epCtaSocialClass4: 'telegramClass',
        epCtaSocialTarget4: 'telegramTarget',
        epCtaSocialHref5: 'discordUrl',
        epCtaSocialClass5: 'discordClass',
        epCtaSocialTarget5: 'discordTarget',
        epCtaSocialHref6: 'linkedinUrl',
        epCtaSocialClass6: 'linkedinClass',
        epCtaSocialTarget6: 'linkedinTarget',
        epCtaSocialHref7: 'facebookUrl',
        epCtaSocialClass7: 'facebookClass',
        epCtaSocialTarget7: 'facebookTarget',
        epCtaSocialHref8: 'youtubeUrl',
        epCtaSocialClass8: 'youtubeClass',
        epCtaSocialTarget8: 'youtubeTarget',
        epHeaderHeroOffersCtaHref: 'offerUrl',
        epHeaderHeroOffersCtaClass: 'offerLinkClass',
        epHeaderHeroOffersCtaTarget: 'offerTarget',
        h3Text: 'offerTitle',
        epHeaderHeroOfferClass: 'offerClass',
        pText2: 'offer1',
        pText3: 'offer2',
        ecosystemFeaturedWrapperStyle: 'featuredStyle',
        imgSrc: 'featuredLogo',
        ecosystemCarouselSwiperImageSrc: 'carouselImage',
        ecosystemCarouselSwiperImageSrcset: 'carouselImageSrcset',
      },
    },
    { name: 'ecosystem-tags', path: '/ecosystem-tag', fields: { spanText: 'name', linkHref: 'canonical' } },
    // Collections shown only in lists (no pages of their own).
    { name: 'operator-faqs', path: null, template: false, fields: { h3Text: 'question', body: 'answer' } },
    { name: 'exchanges', path: null, template: false, fields: { exchangeLinkHref: 'url', exchangeLogoAlt: 'name', exchangeLogoSrc: 'logo' } },
  ],

  // Lists of collections that have no pages of their own, by the list's class.
  listCollections: {
    faqs_list: 'operator-faqs',
    component_exchanges: 'exchanges',
  },

  replace: [
    {
      // Webflow serves Google Analytics through its "Google tag gateway", from
      // a path on the site itself that only exists on Webflow hosting
      // (/<random>NjNhNmQw…/<random>, the middle part being the site id). The
      // page already configures the tag (gtag('config', 'G-2KYCVWJ2JK')).
      match: /<script async="" src="\/[A-Za-z0-9]{12}NjNhNmQwODIwYmQxZjQ3MmI0MTUwMDY3\/[^"]*"><\/script>/,
      html: '<script async src="https://www.googletagmanager.com/gtag/js?id=G-2KYCVWJ2JK"></script>',
    },
  ],

  // The custom code these pages load from fuse-webflow.fuse.io is built into
  // this site (bin/build.js writes it to public/).
  prefixes: {
    'https://fuse-webflow.fuse.io/': '/',
  },

  // The home page loads home.js and home.css from a preview deployment of the
  // unmerged musab/feat/animate-hero-content branch. Those exact files are
  // kept as static copies until that branch is merged (then drop this and
  // point the home page at /scripts/home.js and /styles/home.css).
  mirror: {
    'fuse-webflow-git-musab-featanimate-hero-content-fuse-labs.vercel.app': '/vendor/hero',
  },
};
