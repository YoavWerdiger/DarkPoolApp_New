import i18n from '../lib/i18n';
/** Intake questionnaire options — DB values are English snake_case; labels are Hebrew UI. */

export type AgeRange =
  | 'under_18'
  | '18_24'
  | '25_34'
  | '35_44'
  | '45_54'
  | '55_plus';

export type ExperienceLevel =
  | 'first_steps'
  | 'beginner'
  | 'intermediate'
  | 'advanced';

export type TradingFocus = 'day_trading' | 'swing' | 'long_term' | 'options' | 'all_styles';

export type TradingPlatform =
  | 'no_account'
  | 'bank'
  | 'interactive_brokers'
  | 'tradestation'
  | 'colmex'
  | 'blink'
  | 'excellence'
  | 'altshuler'
  | 'meitav'
  | 'ibi'
  | 'schwab'
  | 'webull'
  | 'etoro'
  | 'other';

export type PortfolioSize =
  | 'not_started'
  | 'under_10k'
  | '10k_50k'
  | '50k_100k'
  | '100k_500k'
  | 'over_500k'
  /** legacy (before the 100K–500K / 500K+ split) */
  | 'over_100k';

export type Market = 'us_stocks' | 'options' | 'tase' | 'crypto' | 'europe' | 'commodities' | 'forex';
export type Goal = 'learn' | 'ideas' | 'smart_money' | 'community' | 'improve' | 'income' | 'options';
export type ReferralSource = 'instagram' | 'tiktok' | 'youtube' | 'friend' | 'conference' | 'colmex' | 'other';

export type OnboardingIntroData = {
  /** גיל מספרי (נגזר מתאריך הלידה) */
  age?: number | null;
  /** YYYY-MM-DD — מאפשר ברכת יום הולדת */
  birth_date?: string;
  /** @deprecated - טווח גיל מרשימה, נשאר לתמיכה לאחור */
  age_range?: AgeRange | '';
  experience_level: ExperienceLevel | '';
  /** legacy single value — the first of trading_styles */
  trading_focus: TradingFocus | '';
  /** Multi-select trading styles */
  trading_styles?: TradingFocus[];
  markets?: Market[];
  goals?: Goal[];
  /** Multi-select — legacy rows may still hold a single string */
  trading_platform: TradingPlatform[];
  /** free text when «Other» is picked */
  trading_platform_other?: string;
  /** Optional — may be empty string when skipped */
  portfolio_size: PortfolioSize | '';
  /** one or more sources (older rows: a single string) */
  referral_source?: ReferralSource[] | ReferralSource | '';
};

export const AGE_RANGE_OPTIONS: { label: string; value: AgeRange }[] = [
  { label: 'מתחת ל-18', value: 'under_18' },
  { label: '18–24', value: '18_24' },
  { label: '25–34', value: '25_34' },
  { label: '35–44', value: '35_44' },
  { label: '45–54', value: '45_54' },
  { label: '55+', value: '55_plus' },
];

export const EXPERIENCE_LEVEL_OPTIONS: { label: string; value: ExperienceLevel }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.exp_first_steps'), value: 'first_steps' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.exp_beginner'), value: 'beginner' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.exp_intermediate'), value: 'intermediate' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.exp_advanced'), value: 'advanced' },
];

/** Multi-select trading styles (cards) — «all styles» is gone: pick several instead */
export const TRADING_FOCUS_OPTIONS: { label: string; value: TradingFocus }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.style_day_trading'), value: 'day_trading' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.style_swing'), value: 'swing' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.style_long_term'), value: 'long_term' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.style_options'), value: 'options' },
];

/** «No account yet» first — the warmest lead for Colmex Pro */
export const TRADING_PLATFORM_OPTIONS: { label: string; value: TradingPlatform }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_no_account'), value: 'no_account' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_colmex'), value: 'colmex' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_interactive_brokers'), value: 'interactive_brokers' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_schwab'), value: 'schwab' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_webull'), value: 'webull' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_etoro'), value: 'etoro' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_blink'), value: 'blink' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_excellence'), value: 'excellence' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_ibi'), value: 'ibi' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_meitav'), value: 'meitav' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_altshuler'), value: 'altshuler' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_bank'), value: 'bank' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_other'), value: 'other' },
];

/** תוויות לערכים ישנים שכבר לא מוצגים בשאלה (משתמשים קיימים) */
const LEGACY_TRADING_PLATFORM_LABELS: { label: string; value: TradingPlatform }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.pf_tradestation'), value: 'tradestation' },
];

export const PORTFOLIO_SIZE_OPTIONS: { label: string; value: PortfolioSize }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ps_not_started'), value: 'not_started' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ps_under_10k'), value: 'under_10k' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ps_10k_50k'), value: '10k_50k' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ps_50k_100k'), value: '50k_100k' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ps_100k_500k'), value: '100k_500k' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ps_over_500k'), value: 'over_500k' },
];

const LEGACY_LABELS: { label: string; value: string }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ps_over_100k'), value: 'over_100k' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.style_all_styles'), value: 'all_styles' },
];

export const MARKET_OPTIONS: { label: string; value: Market }[] = [
  // stocks by exchange (the registration shows them inside one «stocks» tile), then the other asset classes
  { label: i18n.t('auto.constants__onboardingQuestionnaire.mk_us_stocks'), value: 'us_stocks' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.mk_tase'), value: 'tase' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.mk_europe'), value: 'europe' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.mk_options'), value: 'options' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.mk_crypto'), value: 'crypto' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.mk_commodities'), value: 'commodities' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.mk_forex'), value: 'forex' },
];

export const GOAL_OPTIONS: { label: string; value: Goal }[] = [
  // a journey (the path in registration) — each one tells the team what the user is after
  { label: i18n.t('auto.constants__onboardingQuestionnaire.goal_learn'), value: 'learn' }, // beginner → courses
  { label: i18n.t('auto.constants__onboardingQuestionnaire.goal_ideas'), value: 'ideas' }, // alerts / premium
  { label: i18n.t('auto.constants__onboardingQuestionnaire.goal_smart_money'), value: 'smart_money' }, // insiders / whales → premium
  { label: i18n.t('auto.constants__onboardingQuestionnaire.goal_community'), value: 'community' }, // chat / groups
  { label: i18n.t('auto.constants__onboardingQuestionnaire.goal_improve'), value: 'improve' }, // active trader → journal
  { label: i18n.t('auto.constants__onboardingQuestionnaire.goal_income'), value: 'income' }, // serious → course / subscription
];
/** earlier answers may hold «options» — kept for the admin / profile labels */
const LEGACY_GOAL_LABELS: { label: string; value: Goal }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.goal_options'), value: 'options' },
];

export const REFERRAL_OPTIONS: { label: string; value: ReferralSource }[] = [
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ref_instagram'), value: 'instagram' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ref_tiktok'), value: 'tiktok' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ref_youtube'), value: 'youtube' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ref_friend'), value: 'friend' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ref_conference'), value: 'conference' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ref_colmex'), value: 'colmex' },
  { label: i18n.t('auto.constants__onboardingQuestionnaire.ref_other'), value: 'other' },
];

function labelFor<T extends string>(
  options: { label: string; value: T }[],
  value: string | null | undefined
): string | null {
  if (!value) return null;
  return options.find((o) => o.value === value)?.label ?? value;
}

export function getAgeRangeLabel(value?: string | null) {
  return labelFor(AGE_RANGE_OPTIONS, value);
}

export function getExperienceLevelLabel(value?: string | null) {
  return labelFor(EXPERIENCE_LEVEL_OPTIONS, value);
}

export function getTradingFocusLabel(value?: string | null) {
  return labelFor([...TRADING_FOCUS_OPTIONS, ...LEGACY_LABELS] as { label: string; value: string }[], value);
}

export function getTradingPlatformLabel(value?: string | null) {
  return labelFor([...TRADING_PLATFORM_OPTIONS, ...LEGACY_TRADING_PLATFORM_LABELS], value);
}

/**
 * Normalize a trading_platform value to an array.
 * Accepts the current array shape plus legacy single-string / CSV rows.
 */
export function toTradingPlatformArray(value: unknown): TradingPlatform[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is TradingPlatform => typeof v === 'string' && v !== '');
  }
  if (typeof value === 'string' && value !== '') {
    return value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean) as TradingPlatform[];
  }
  return [];
}

/** Joined Hebrew labels for one or more platforms (null when nothing selected). */
export function getTradingPlatformLabels(value: unknown): string | null {
  const labels = toTradingPlatformArray(value)
    .map((v) => getTradingPlatformLabel(v))
    .filter((l): l is string => !!l);
  return labels.length ? labels.join(', ') : null;
}

export function getPortfolioSizeLabel(value?: string | null) {
  return labelFor([...PORTFOLIO_SIZE_OPTIONS, ...LEGACY_LABELS] as { label: string; value: string }[], value);
}

function listLabels(options: { label: string; value: string }[], value: unknown): string | null {
  const vals = Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];
  const labels = vals.map((v) => labelFor(options, String(v))).filter((l): l is string => !!l);
  return labels.length ? labels.join(', ') : null;
}

/** Field labels (Hebrew) for admin / profile display of intro_data keys. */
export const INTRO_DATA_FIELD_LABELS: Partial<Record<keyof OnboardingIntroData, string>> = {
  age: 'גיל',
  age_range: 'טווח גיל',
  experience_level: 'רמת ניסיון',
  trading_focus: 'סגנון מסחר',
  trading_platform: 'פלטפורמת מסחר',
  trading_platform_other: 'פלטפורמה אחרת',
  portfolio_size: 'גודל תיק',
  birth_date: 'תאריך לידה',
  trading_styles: 'סגנונות מסחר',
  markets: 'שווקים',
  goals: 'מטרות',
  referral_source: 'איך שמע עלינו',
};

export type IntroDataDisplayRow = {
  key: keyof OnboardingIntroData;
  fieldLabel: string;
  valueLabel: string;
};

/** Normalize raw JSONB into Hebrew label rows (skips empty / unknown empty values). */
export function formatIntroDataRows(
  raw: unknown
): IntroDataDisplayRow[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const data = raw as Record<string, unknown>;

  const rows: IntroDataDisplayRow[] = [];

  // טיפול בגיל - מעדיף age מספרי על פני age_range
  if (typeof data.age === 'number' && data.age > 0) {
    const fieldLabel = INTRO_DATA_FIELD_LABELS.age;
    if (fieldLabel) {
      rows.push({
        key: 'age',
        fieldLabel,
        valueLabel: String(data.age),
      });
    }
  } else if (data.age_range && data.age_range !== '') {
    const valueLabel = getAgeRangeLabel(String(data.age_range));
    const fieldLabel = INTRO_DATA_FIELD_LABELS.age_range;
    if (valueLabel && fieldLabel) {
      rows.push({
        key: 'age_range',
        fieldLabel,
        valueLabel,
      });
    }
  }

  // שאר השדות
  const resolvers: {
    key: keyof OnboardingIntroData;
    getLabel: (v: unknown) => string | null;
  }[] = [
    { key: 'experience_level', getLabel: (v) => getExperienceLevelLabel(String(v)) },
    { key: 'birth_date', getLabel: (v) => (v ? String(v) : null) },
    { key: 'trading_styles', getLabel: (v) => listLabels(TRADING_FOCUS_OPTIONS, v) },
    { key: 'trading_focus', getLabel: (v) => getTradingFocusLabel(String(v)) },
    { key: 'markets', getLabel: (v) => listLabels(MARKET_OPTIONS, v) },
    { key: 'goals', getLabel: (v) => listLabels([...GOAL_OPTIONS, ...LEGACY_GOAL_LABELS], v) },
    { key: 'trading_platform', getLabel: getTradingPlatformLabels },
    { key: 'trading_platform_other', getLabel: (v) => (v ? String(v) : null) },
    { key: 'portfolio_size', getLabel: (v) => getPortfolioSizeLabel(String(v)) },
    { key: 'referral_source', getLabel: (v) => listLabels(REFERRAL_OPTIONS, v) },
  ];

  for (const { key, getLabel } of resolvers) {
    const rawVal = data[key];
    if (rawVal == null || rawVal === '') continue;
    if (Array.isArray(rawVal) && rawVal.length === 0) continue;
    const valueLabel = getLabel(rawVal);
    const fieldLabel = INTRO_DATA_FIELD_LABELS[key];
    if (!valueLabel || !fieldLabel) continue;
    rows.push({
      key,
      fieldLabel,
      valueLabel,
    });
  }
  return rows;
}

export function hasIntroDataAnswers(raw: unknown): boolean {
  return formatIntroDataRows(raw).length > 0;
}

export function buildOnboardingIntroData(input: {
  age?: number | null;
  birthDate?: string | null;
  ageRange?: string | null;
  experienceLevel?: string | null;
  tradingFocus?: string | null;
  tradingStyles?: string[] | null;
  markets?: string[] | null;
  goals?: string[] | null;
  tradingPlatform?: string[] | string | null;
  platformOther?: string | null;
  portfolioSize?: string | null;
  referralSource?: string[] | string | null;
}): OnboardingIntroData {
  const styles = (input.tradingStyles ?? []).filter(Boolean) as TradingFocus[];
  const result: OnboardingIntroData = {
    experience_level: (input.experienceLevel || '') as OnboardingIntroData['experience_level'],
    // legacy readers keep a single style — the first picked
    trading_focus: (styles[0] || input.tradingFocus || '') as OnboardingIntroData['trading_focus'],
    trading_platform: toTradingPlatformArray(input.tradingPlatform),
    portfolio_size: (input.portfolioSize || '') as OnboardingIntroData['portfolio_size'],
  };
  if (styles.length) result.trading_styles = styles;
  if (input.markets?.length) result.markets = input.markets as Market[];
  if (input.goals?.length) result.goals = input.goals as Goal[];
  const other = input.platformOther?.trim();
  if (other && result.trading_platform.includes('other')) result.trading_platform_other = other.slice(0, 80);
  const refs = (Array.isArray(input.referralSource) ? input.referralSource : input.referralSource ? [input.referralSource] : []).filter(Boolean);
  if (refs.length) result.referral_source = refs as ReferralSource[];
  if (input.birthDate) result.birth_date = input.birthDate;

  // מעדיף age מספרי על age_range
  if (typeof input.age === 'number' && input.age > 0) {
    result.age = input.age;
  } else if (input.ageRange) {
    result.age_range = input.ageRange as OnboardingIntroData['age_range'];
  }

  return result;
}

export function isOnboardingQuestionnaireComplete(data: {
  age?: number | null;
  ageRange?: string | null;
  experienceLevel?: string | null;
  tradingFocus?: string | null;
  tradingPlatform?: string[] | string | null;
}): boolean {
  const hasAge = (typeof data.age === 'number' && data.age > 0) || !!data.ageRange;
  return !!(
    hasAge &&
    data.experienceLevel &&
    data.tradingFocus &&
    toTradingPlatformArray(data.tradingPlatform).length > 0
  );
}
