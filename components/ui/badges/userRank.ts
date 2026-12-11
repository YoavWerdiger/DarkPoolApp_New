import i18n from '../../../lib/i18n';
/**
 * דרגות ותק מנוי — סמל השור־ודוב של הלוגו, הצבע עולה עם הוותק (מתכות → צבעי המותג) — לפי ימי מנוי בתשלום מצטברים (paid_days מ-get_user_badges).
 * paid_days = null → מעולם לא שילם → אין דרגה.
 */

export type RankMetal = 'gray' | 'silver' | 'gold' | 'platinum' | 'sapphire' | 'diamond' | 'brand';

export type UserRank = {
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  metal: RankMetal;
  /** ימים מינימליים לדרגה */
  minDays: number;
  /** תיאור טווח קצר לרשימת הסולם */
  rangeLabel: string;
};

export const USER_RANK_LADDER: readonly UserRank[] = [
  // הקהילה קיימת ~שנה וחצי — הדרגה העליונה רק למי שאיתנו מההתחלה
  { level: 1, metal: 'gray', minDays: 0, rangeLabel: 'חודש ראשון' },
  { level: 2, metal: 'silver', minDays: 30, rangeLabel: '1–3 חודשים' },
  { level: 3, metal: 'gold', minDays: 90, rangeLabel: '3–5 חודשים' },
  { level: 4, metal: 'platinum', minDays: 150, rangeLabel: '5–8 חודשים' },
  { level: 5, metal: 'sapphire', minDays: 240, rangeLabel: '8–12 חודשים' },
  { level: 6, metal: 'diamond', minDays: 365, rangeLabel: 'שנה עד שנה וחצי' },
  // הדרגה העליונה — הירוק של האפליקציה
  { level: 7, metal: 'brand', minDays: 545, rangeLabel: 'שנה וחצי ומעלה' },
] as const;

export function rankForPaidDays(days: number | null | undefined): UserRank | null {
  if (days == null || !Number.isFinite(days) || days < 0) return null;
  let current: UserRank = USER_RANK_LADDER[0];
  for (const r of USER_RANK_LADDER) {
    if (days >= r.minDays) current = r;
  }
  return current;
}

export function nextRank(rank: UserRank): UserRank | null {
  return USER_RANK_LADDER.find((r) => r.level === rank.level + 1) ?? null;
}

/** התקדמות לדרגה הבאה: 0..1 + ימים שנותרו (null בדרגה האחרונה) */
export function rankProgress(days: number): {
  rank: UserRank;
  next: UserRank | null;
  progress: number;
  daysToNext: number | null;
} | null {
  const rank = rankForPaidDays(days);
  if (!rank) return null;
  const next = nextRank(rank);
  if (!next) return { rank, next: null, progress: 1, daysToNext: null };
  const span = next.minDays - rank.minDays;
  const progress = Math.min(1, Math.max(0, (days - rank.minDays) / span));
  return { rank, next, progress, daysToNext: Math.max(0, next.minDays - days) };
}

/** «חבר בקהילה כבר 134 ימים» — תמיד בימים (לא חודשים / שנים) */
export function formatPaidTenure(days: number): string {
  const d = Math.max(0, Math.floor(days));
  if (d < 1) return i18n.t('auto.components__ui__badges__userRank.s1');
  if (d === 1) return i18n.t('auto.components__ui__badges__userRank.s2');
  return i18n.t('auto.components__ui__badges__userRank.s3', { v0: d.toLocaleString('en-US') });
}

export function formatDaysCount(days: number): string {
  return days === 1 ? i18n.t('auto.components__ui__badges__userRank.s4') : i18n.t('auto.components__ui__badges__userRank.s5', { v0: days });
}

/** וי כחול — כחול «מאומת» סטנדרטי, קריא בבהיר ובכהה */
export const VERIFIED_BLUE = '#1D9BF0';

/** צבעי מתכת לדרגות — גוון בהיר לרקע כהה, גוון עמוק לרקע בהיר */
export const RANK_METAL_COLORS: Record<
  'silver' | 'gold' | 'platinum' | 'sapphire' | 'diamond',
  { dark: string; light: string }
> = {
  // the original metallic palette (back by request): silver → gold → platinum (ice blue) → sapphire → diamond → brand green
  silver: { dark: '#C9CED6', light: '#7D8692' },
  gold: { dark: '#F2C14E', light: '#B8860B' },
  platinum: { dark: '#9FD3E8', light: '#4F8FAD' },
  sapphire: { dark: '#5B8DEF', light: '#2457C5' },
  diamond: { dark: '#9370E8', light: '#5A3BB8' },
};

/** הצבע הראשי של הדרגה (פס התקדמות וכו׳) */
export function rankColor(
  metal: RankMetal,
  isDarkMode: boolean,
  tokens: { grayToken: string; brandGreen: string }
): string {
  if (metal === 'gray') return tokens.grayToken;
  if (metal === 'brand') return tokens.brandGreen;
  return isDarkMode ? RANK_METAL_COLORS[metal].dark : RANK_METAL_COLORS[metal].light;
}
