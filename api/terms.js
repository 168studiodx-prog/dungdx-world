import { ARTIST_CONFIG } from "../config/artist.js";
import { sendJson } from "../server/lib/api-utils.js";

const TERMS_DOCUMENTS = {
  cookie: {
    slug: "cookie",
    title: "Cookie Policy",
    updatedAt: ARTIST_CONFIG.legal.updatedAt,
    sections: [
      {
        heading: "1. Essential Cookies",
        body: "Strictly necessary cookies keep navigation, session security, and cookie consent preferences working properly on Dũng D.x's official website.",
      },
      {
        heading: "2. Analytics & Performance",
        body: "Optional analytics cookies help measure page load performance and feature reliability when enabled in Cookie Settings.",
      },
      {
        heading: "3. Personalization",
        body: "Optional personalization cookies remember display and media playback preferences across visits.",
      },
      {
        heading: "4. Managing Your Preferences",
        body: "You can update or withdraw your consent at any time from Cookie Settings in the footer or consent banner.",
      },
    ],
  },
  terms: {
    slug: "terms",
    title: "Terms and Conditions",
    updatedAt: ARTIST_CONFIG.legal.updatedAt,
    sections: [
      {
        heading: "Official Platform",
        body: `${ARTIST_CONFIG.artist.tagline} is the official online platform for artist ${ARTIST_CONFIG.artist.name}, managed by ${ARTIST_CONFIG.artist.company}.`,
      },
      {
        heading: "Intellectual Property",
        body: `All music, visuals, branding, trademarks, and audiovisual content on this site belong to ${ARTIST_CONFIG.artist.name} / ${ARTIST_CONFIG.artist.company}. Unauthorized commercial use or redistribution is prohibited.`,
      },
    ],
  },
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    updatedAt: ARTIST_CONFIG.legal.updatedAt,
    sections: [
      {
        heading: "Contact & Data Controller",
        body: `${ARTIST_CONFIG.artist.company} — ${ARTIST_CONFIG.legal.location}. Contact: ${ARTIST_CONFIG.legal.contactEmail}.`,
      },
      {
        heading: "How Information Is Used",
        body: "Email addresses and signed session cookies are used solely for account sign-in, cookie preference storage, and tour or merchandise notifications you opt into.",
      },
    ],
  },
};

const GENERAL_NOTICE = {
  title: "Official Artist & Legal Notice",
  updatedAt: ARTIST_CONFIG.legal.updatedAt,
  sections: [
    {
      heading: "Copyright & Ownership",
      body: `${ARTIST_CONFIG.legal.copyright} UNAUTHORIZED COMMERCIAL USE OR PUBLICATION IS PROHIBITED.`,
    },
    {
      heading: "Artist Management & Contact",
      body: `Artist: ${ARTIST_CONFIG.artist.name} · ${ARTIST_CONFIG.artist.company} · ${ARTIST_CONFIG.legal.location} · Email: ${ARTIST_CONFIG.legal.contactEmail}`,
    },
  ],
};

export default function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  const slug = String(req.query?.slug || "cookie").trim();
  const doc = TERMS_DOCUMENTS[slug] || { slug, ...GENERAL_NOTICE };
  return sendJson(res, 200, { ok: true, document: doc });
}
