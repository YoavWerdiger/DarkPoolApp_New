/**
 * תמונות ציבוריות ידועות — fallback כש-DB לא מחזיר logo.
 * Wikimedia / congress (יציב יחסית לגילוי).
 */

import { Image } from 'react-native';
import { CURATED_CEO_PORTRAIT_BY_PERSON_ID } from './executivePortraitUrls';

const WIKI = 'https://upload.wikimedia.org/wikipedia/commons';
const CONGRESS = 'https://unitedstates.github.io/images/congress/225x275';

const PORTRAIT_MODULES = {
  ackman: require('../../../assets/portraits/bill-ackman.jpg'),
  // Warren Buffett passed away — Berkshire is shown as the fund itself (official wordmark tile)
  berkshire: require('../../../assets/portraits/berkshire-hathaway.jpg'),
  qiu: require('../../../assets/portraits/qiu-wenbin.jpg'),
  // Saudi sovereign fund — official seal on a cream tile
  pif: require('../../../assets/portraits/saudi-pif.jpg'),
  // no free photo exists — an initials tile
  druckenmiller: require('../../../assets/portraits/stanley-druckenmiller.jpg'),
  pelosi: require('../../../assets/portraits/nancy-pelosi.jpg'),
  musk: require('../../../assets/portraits/elon-musk.jpg'),
  huang: require('../../../assets/portraits/jensen-huang.jpg'),
} as const;

type LocalPortraitKey = keyof typeof PORTRAIT_MODULES;

/** Funds shown under the fund's own name (not a person's) — overrides manager_name from the DB */
export const FUND_DISPLAY_NAME_BY_CIK: Record<string, string> = {
  '1067983': 'Berkshire Hathaway',
  '1767640': 'Saudi Public Investment Fund',
};

export function fundDisplayName(cik: string | null | undefined, fallback: string): string {
  const id = cik?.trim();
  return (id && FUND_DISPLAY_NAME_BY_CIK[id]) || fallback;
}

const resolvedLocalUris = new Map<LocalPortraitKey, string | null>();

function localUri(key: LocalPortraitKey): string | null {
  if (resolvedLocalUris.has(key)) return resolvedLocalUris.get(key) ?? null;
  const uri = Image.resolveAssetSource?.(PORTRAIT_MODULES[key])?.uri ?? null;
  resolvedLocalUris.set(key, uri);
  return uri;
}

/** דיוקנאות מקומיים — גוברים על DB / Wikimedia / congress בכל המסכים. */
const LOCAL_PORTRAIT_BY_ID: Record<string, LocalPortraitKey> = {
  '1336528': 'ackman',
  '1067983': 'berkshire',
  '1767640': 'pif',
  '1536411': 'druckenmiller',
  'BZUN:Qiu Wenbin': 'qiu',
  'BZUN:Wenbin Qiu': 'qiu',
  P000197: 'pelosi',
  'TSLA:Elon Musk': 'musk',
  'NVDA:Jensen Huang': 'huang',
};

const LOCAL_PORTRAIT_BY_NAME: Record<string, LocalPortraitKey> = {
  'bill ackman': 'ackman',
  'william ackman': 'ackman',
  'william a. ackman': 'ackman',
  'ackman william': 'ackman',
  'warren buffett': 'berkshire',
  'warren e. buffett': 'berkshire',
  'buffett warren e': 'berkshire',
  'berkshire hathaway': 'berkshire',
  'berkshire hathaway inc': 'berkshire',
  'berkshire hathaway inc.': 'berkshire',
  'public investment fund': 'pif',
  'saudi public investment fund': 'pif',
  'stanley druckenmiller': 'druckenmiller',
  // Baozun founder & CEO (Vincent Wenbin Qiu) — official photo from Baozun
  'qiu wenbin': 'qiu',
  'wenbin qiu': 'qiu',
  'vincent qiu': 'qiu',
  'vincent wenbin qiu': 'qiu',
  'nancy pelosi': 'pelosi',
  'elon musk': 'musk',
  'musk elon': 'musk',
  'jensen huang': 'huang',
  'jen-hsun huang': 'huang',
  'huang jen hsun': 'huang',
};

export function localPortraitForInvestor(opts: {
  personId?: string | null;
  name?: string | null;
}): string | null {
  const id = opts.personId?.trim();
  if (id && LOCAL_PORTRAIT_BY_ID[id]) return localUri(LOCAL_PORTRAIT_BY_ID[id]);
  const nameKey = opts.name?.trim().toLowerCase().replace(/\s+/g, ' ');
  if (nameKey && LOCAL_PORTRAIT_BY_NAME[nameKey]) {
    return localUri(LOCAL_PORTRAIT_BY_NAME[nameKey]);
  }
  return null;
}

export const KNOWN_INVESTOR_PORTRAIT_BY_ID: Record<string, string> = {
  ...CURATED_CEO_PORTRAIT_BY_PERSON_ID,
  P000197: `${CONGRESS}/P000197.jpg`,
  C001114: `${CONGRESS}/C001114.jpg`,
  M000355: `${CONGRESS}/M000355.jpg`,
  G000583: `${CONGRESS}/G000583.jpg`,
  C001098: `${CONGRESS}/C001098.jpg`,
  M001218: `${CONGRESS}/M001218.jpg`,
  B001236: `${CONGRESS}/B001236.jpg`,
  M001217: `${CONGRESS}/M001217.jpg`,
  S000168: `${CONGRESS}/S000168.jpg`,
  T000278: `${CONGRESS}/T000278.jpg`,
  G000596: `${CONGRESS}/G000596.jpg`,
  K000389: `${CONGRESS}/K000389.jpg`,
  M001157: `${CONGRESS}/M001157.jpg`,
  W000802: `${CONGRESS}/W000802.jpg`,
  D000032: `${CONGRESS}/D000032.jpg`,
  M001190: `${CONGRESS}/M001190.jpg`,
  M001243: `${CONGRESS}/M001243.jpg`,
  '888dc73f-f1eb-485a-a241-80657aaaaff9': `${WIKI}/5/56/Donald_Trump_official_portrait.jpg`,
  '1697748': `${WIKI}/4/44/Cathie_Wood_ARK_Invest_Photo.jpg`,
  '1336528': `${WIKI}/d/d8/Bill_Ackman_%2826410186110%29_%28cropped%29.jpg`,
};

export const KNOWN_INVESTOR_PORTRAIT_BY_NAME: Record<string, string> = {
  'cathie wood': KNOWN_INVESTOR_PORTRAIT_BY_ID['1697748'],
  'bill ackman': KNOWN_INVESTOR_PORTRAIT_BY_ID['1336528'],
  'nancy pelosi': KNOWN_INVESTOR_PORTRAIT_BY_ID.P000197,
  'john curtis': KNOWN_INVESTOR_PORTRAIT_BY_ID.C001114,
  'mitch mcconnell': KNOWN_INVESTOR_PORTRAIT_BY_ID.M000355,
  'josh gottheimer': KNOWN_INVESTOR_PORTRAIT_BY_ID.G000583,
  'ted cruz': KNOWN_INVESTOR_PORTRAIT_BY_ID.C001098,
  'rich mccormick': KNOWN_INVESTOR_PORTRAIT_BY_ID.M001218,
  'john boozman': KNOWN_INVESTOR_PORTRAIT_BY_ID.B001236,
  'jared moskowitz': KNOWN_INVESTOR_PORTRAIT_BY_ID.M001217,
  'maria elvira salazar': KNOWN_INVESTOR_PORTRAIT_BY_ID.S000168,
  'tommy tuberville': KNOWN_INVESTOR_PORTRAIT_BY_ID.T000278,
  'marjorie taylor greene': KNOWN_INVESTOR_PORTRAIT_BY_ID.G000596,
  'ro khanna': KNOWN_INVESTOR_PORTRAIT_BY_ID.K000389,
  'michael mccaul': KNOWN_INVESTOR_PORTRAIT_BY_ID.M001157,
  'michael t. mccaul': KNOWN_INVESTOR_PORTRAIT_BY_ID.M001157,
  'sheldon whitehouse': KNOWN_INVESTOR_PORTRAIT_BY_ID.W000802,
  'byron donalds': KNOWN_INVESTOR_PORTRAIT_BY_ID.D000032,
  'markwayne mullin': KNOWN_INVESTOR_PORTRAIT_BY_ID.M001190,
  'donald trump': KNOWN_INVESTOR_PORTRAIT_BY_ID['888dc73f-f1eb-485a-a241-80657aaaaff9'],
  'donald j trump': KNOWN_INVESTOR_PORTRAIT_BY_ID['888dc73f-f1eb-485a-a241-80657aaaaff9'],
  'jensen huang': KNOWN_INVESTOR_PORTRAIT_BY_ID['NVDA:Jensen Huang'],
  'tim cook': KNOWN_INVESTOR_PORTRAIT_BY_ID['AAPL:Tim Cook'],
  'mark zuckerberg': KNOWN_INVESTOR_PORTRAIT_BY_ID['META:Mark Zuckerberg'],
  'satya nadella': KNOWN_INVESTOR_PORTRAIT_BY_ID['MSFT:Satya Nadella'],
  'sundar pichai': KNOWN_INVESTOR_PORTRAIT_BY_ID['GOOGL:Sundar Pichai'],
  'elon musk': KNOWN_INVESTOR_PORTRAIT_BY_ID['TSLA:Elon Musk'],
  'jamie dimon': KNOWN_INVESTOR_PORTRAIT_BY_ID['JPM:Jamie Dimon'],
  'lisa su': KNOWN_INVESTOR_PORTRAIT_BY_ID['AMD:Lisa Su'],
  'andy jassy': KNOWN_INVESTOR_PORTRAIT_BY_ID['AMZN:Andy Jassy'],
  'alex karp': KNOWN_INVESTOR_PORTRAIT_BY_ID['PLTR:Alex Karp'],
  'jeff bezos': KNOWN_INVESTOR_PORTRAIT_BY_ID['AMZN:Jeff Bezos'],
  'peter thiel': KNOWN_INVESTOR_PORTRAIT_BY_ID['PLTR:Peter Thiel'],
  'david mccormick': KNOWN_INVESTOR_PORTRAIT_BY_ID.M001243,
  'david h. mccormick': KNOWN_INVESTOR_PORTRAIT_BY_ID.M001243,
};

/** person_id → URL */
export function knownPortraitForInvestor(opts: {
  personId?: string | null;
  name?: string | null;
}): string | null {
  const local = localPortraitForInvestor(opts);
  if (local) return local;

  const id = opts.personId?.trim();
  if (id && KNOWN_INVESTOR_PORTRAIT_BY_ID[id]) {
    return KNOWN_INVESTOR_PORTRAIT_BY_ID[id];
  }

  const nameKey = opts.name?.trim().toLowerCase();
  if (nameKey && KNOWN_INVESTOR_PORTRAIT_BY_NAME[nameKey]) {
    return KNOWN_INVESTOR_PORTRAIT_BY_NAME[nameKey];
  }

  if (id && nameKey) {
    if (nameKey.includes('ackman') || id === '1336528') {
      return KNOWN_INVESTOR_PORTRAIT_BY_NAME['bill ackman'];
    }
  }

  return null;
}

/** כל ה-URLs הסטטיים — ל-prefetch מקבילי ב-warm / first paint */
export function allKnownPortraitUrls(): string[] {
  return Array.from(new Set(Object.values(KNOWN_INVESTOR_PORTRAIT_BY_ID)));
}
