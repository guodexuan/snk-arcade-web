import type { ArcadeGame } from './types';

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

const PLATFORM_LABELS: Record<ArcadeGame['platform'], string> = {
  neogeo: 'NEO·GEO MVS',
  cps1: 'CAPCOM CPS-1',
  cps2: 'CAPCOM CPS-2',
  pgm: 'IGS PGM',
};

/**
 * Generates a crisp 16:9 Japanese Neo Geo MVS mini-marquee SVG artwork
 * so every cabinet slot looks authentic even before custom cover art is uploaded to R2.
 */
export function buildMarqueeSvg(game: ArcadeGame): string {
  const [bgDark, midTone, accent] = game.palette;
  const safeId = `m-${game.slug.replace(/[^a-z0-9]/gi, '')}`;
  const platformLabel = PLATFORM_LABELS[game.platform];
  const title = escapeXml(game.title);
  const subtitle = escapeXml(game.subtitle);
  const year = String(game.year);
  const slotNo = String(game.id).slice(-2);

  return `
<svg viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${title}" class="marquee-svg">
  <defs>
    <linearGradient id="${safeId}-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bgDark}" />
      <stop offset="62%" stop-color="${midTone}" />
      <stop offset="100%" stop-color="${bgDark}" />
    </linearGradient>
    <linearGradient id="${safeId}-stripe" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.95" />
      <stop offset="100%" stop-color="${accent}" stop-opacity="0.15" />
    </linearGradient>
    <pattern id="${safeId}-grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1" />
    </pattern>
  </defs>

  <rect width="640" height="360" fill="url(#${safeId}-bg)" />
  <rect width="640" height="360" fill="url(#${safeId}-grid)" />

  <!-- Bold diagonal Japanese arcade graphic slash -->
  <polygon points="390,0 640,0 640,360 285,360" fill="rgba(0,0,0,0.34)" />
  <polygon points="428,0 448,0 343,360 323,360" fill="${accent}" opacity="0.88" />
  <polygon points="462,0 470,0 365,360 357,360" fill="#F8FAFC" opacity="0.28" />

  <!-- Oversized ghost cabinet number -->
  <text x="598" y="318" text-anchor="end" font-family="'Chakra Petch', sans-serif" font-weight="700" font-size="168" fill="rgba(255,255,255,0.09)" letter-spacing="-6">${slotNo}</text>

  <!-- Top arcade bezel header strip -->
  <rect x="0" y="0" width="640" height="44" fill="rgba(7,10,16,0.72)" />
  <rect x="0" y="42" width="640" height="2" fill="url(#${safeId}-stripe)" />
  <text x="28" y="28" font-family="'Chakra Petch', sans-serif" font-weight="700" font-size="15" fill="#F4F6FA" letter-spacing="1.6">${platformLabel}</text>
  <text x="612" y="28" text-anchor="end" font-family="'Chakra Petch', sans-serif" font-weight="600" font-size="15" fill="${accent}">${year} · ${game.players}P</text>

  <!-- Title lockup -->
  <text x="28" y="218" font-family="'Noto Sans SC', sans-serif" font-weight="900" font-size="42" fill="#FFFFFF" letter-spacing="-0.5">${title}</text>
  <text x="28" y="254" font-family="'Chakra Petch', sans-serif" font-weight="600" font-size="18" fill="rgba(244,246,250,0.82)" letter-spacing="0.4">${subtitle}</text>

  <!-- Bottom cabinet stripe -->
  <rect x="28" y="294" width="76" height="5" fill="${accent}" />
  <text x="28" y="330" font-family="'Chakra Petch', sans-serif" font-weight="600" font-size="14" fill="rgba(244,246,250,0.7)">${escapeXml(game.rom)}</text>
</svg>`.trim();
}
