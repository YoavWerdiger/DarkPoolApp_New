import i18n from '../../lib/i18n';
import React from 'react';
import RegistrationIntroQuestionScreen, {
  type IntroQuestionConfig,
} from './RegistrationIntroQuestionScreen';
import RegistrationAgeInputScreen from './RegistrationAgeInputScreen';
import { BRANDFETCH_CLIENT_ID } from '../../config/publicEnv';
import {
  EXPERIENCE_LEVEL_OPTIONS,
  TRADING_FOCUS_OPTIONS,
  TRADING_PLATFORM_OPTIONS,
  PORTFOLIO_SIZE_OPTIONS,
  MARKET_OPTIONS,
  GOAL_OPTIONS,
  REFERRAL_OPTIONS,
} from '../../constants/onboardingQuestionnaire';

const Q = (k: string) => i18n.t(`auto.constants__onboardingQuestionnaire.${k}`);

type IconName = React.ComponentProps<typeof import('@expo/vector-icons').Ionicons>['name'];

/** אייקון קו לכל אופציה (במקום אימוג'י — נראה מקצועי ואחיד) */
function withIcons<T extends string>(
  options: { label: string; value: T }[],
  icons: Record<string, IconName>,
) {
  return options.map((o) => ({ ...o, icon: icons[o.value] }));
}

/** לוגואים של ברוקרים — IB דרך Brandfetch; TradeStation וקולמקס מה-assets */
const brandLogo = (domain: string) =>
  BRANDFETCH_CLIENT_ID
    ? `https://cdn.brandfetch.io/domain/${domain}/icon?c=${BRANDFETCH_CLIENT_ID}&theme=light`
    : undefined;
const PLATFORM_LOGOS: Record<string, string | number | undefined> = {
  interactive_brokers: brandLogo('interactivebrokers.com'),
  tradestation: require('../../assets/branding/tradestation-logo.png'),
  colmex: require('../../assets/colmex-logo.png'),
  blink: require('../../assets/branding/blink-logo.png'),
  excellence: require('../../assets/branding/excellence-logo.png'),
  altshuler: brandLogo('as-invest.co.il'),
  meitav: brandLogo('meitav.co.il'),
  ibi: brandLogo('ibi.co.il'),
  schwab: brandLogo('schwab.com'),
  webull: brandLogo('webull.com'),
  etoro: brandLogo('etoro.com'),
};

/** «How did you hear» — the networks' own logos */
const REFERRAL_LOGOS: Record<string, string | number | undefined> = {
  instagram: brandLogo('instagram.com'),
  tiktok: brandLogo('tiktok.com'),
  youtube: brandLogo('youtube.com'),
  colmex: require('../../assets/colmex-logo.png'),
};

/** אפשרויות בלי לוגו מותג */
const PLATFORM_ICONS: Record<string, IconName> = {
  no_account: 'add-circle-outline',
  bank: 'business-outline',
  other: 'ellipsis-horizontal',
};

/** טווח החזקה לכל סגנון מסחר */
const FOCUS_HORIZON: Record<string, string> = {
  day_trading: i18n.t('auto.screens__Auth__registrationIntroSteps.s1'),
  swing: i18n.t('auto.screens__Auth__registrationIntroSteps.s2'),
  long_term: i18n.t('auto.screens__Auth__registrationIntroSteps.s3'),
  options: Q('style_options_desc'),
};

/** רמת ניסיון — מד 1–4 + הסבר קצר */
const EXPERIENCE_DETAILS: Record<string, { level: number; description: string; shortLabel: string }> = {
  first_steps: { level: 1, description: i18n.t('auto.screens__Auth__registrationIntroSteps.s5'), shortLabel: i18n.t('auto.screens__Auth__registrationIntroSteps.s6') },
  beginner: { level: 2, description: i18n.t('auto.screens__Auth__registrationIntroSteps.s7'), shortLabel: i18n.t('auto.screens__Auth__registrationIntroSteps.s8') },
  intermediate: { level: 3, description: i18n.t('auto.screens__Auth__registrationIntroSteps.s9'), shortLabel: i18n.t('auto.screens__Auth__registrationIntroSteps.s10') },
  advanced: { level: 4, description: i18n.t('auto.screens__Auth__registrationIntroSteps.s11'), shortLabel: i18n.t('auto.screens__Auth__registrationIntroSteps.s12') },
};
const EXPERIENCE_LEVEL_OPTIONS_DETAILED = EXPERIENCE_LEVEL_OPTIONS.map((o) => ({
  ...o,
  ...EXPERIENCE_DETAILS[o.value],
}));

const experienceConfig: IntroQuestionConfig = {
  field: 'experienceLevel',
  stepKey: 'experience',
  title: i18n.t('auto.screens__Auth__registrationIntroSteps.s13'),
  subtitle: i18n.t('auto.screens__Auth__registrationIntroSteps.s14'),
  options: EXPERIENCE_LEVEL_OPTIONS_DETAILED,
  nextRoute: 'RegistrationTradingFocus',
  displayMode: 'stairs',
  // Apple 5.1.1: לא חובה למסור מידע שלא נדרש לתפקוד האפליקציה — «דלג»
  optional: true,
};

// Multi-select cards (a slider read «active in every way» as a point on a time axis)
const focusConfig: IntroQuestionConfig = {
  field: 'tradingStyles',
  stepKey: 'tradingFocus',
  title: Q('q_style_title'),
  subtitle: Q('q_multi_sub'),
  options: withIcons(TRADING_FOCUS_OPTIONS, {
    day_trading: 'flash-outline',
    swing: 'pulse-outline',
    long_term: 'trending-up-outline',
    options: 'git-branch-outline',
  }).map((o) => ({ ...o, description: FOCUS_HORIZON[o.value] || undefined })),
  nextRoute: 'RegistrationMarkets',
  multiple: true,
  // a market scenario — each answer is a style
  displayMode: 'styleCards',
  // Apple 5.1.1: לא חובה למסור מידע שלא נדרש לתפקוד האפליקציה — «דלג»
  optional: true,
};

const marketsConfig: IntroQuestionConfig = {
  field: 'markets',
  stepKey: 'markets',
  title: Q('q_markets_title'),
  subtitle: Q('q_multi_sub'),
  options: withIcons(MARKET_OPTIONS, {
    us_stocks: 'stats-chart-outline',
    options: 'git-branch-outline',
    tase: 'business-outline',
    crypto: 'logo-bitcoin',
    europe: 'globe-outline',
    commodities: 'cube-outline',
    forex: 'swap-horizontal-outline',
  }),
  nextRoute: 'RegistrationGoals',
  multiple: true,
  // a live market heatmap — tile size = market size
  displayMode: 'marketCards',
  optional: true,
};

const goalsConfig: IntroQuestionConfig = {
  field: 'goals',
  stepKey: 'goals',
  title: Q('q_goals_title'),
  subtitle: Q('q_multi_sub'),
  options: withIcons(GOAL_OPTIONS, {
    learn: 'school-outline',
    ideas: 'bulb-outline',
    smart_money: 'eye-outline',
    community: 'people-outline',
    improve: 'analytics-outline',
    income: 'cash-outline',
  }),
  nextRoute: 'RegistrationPlatform',
  multiple: true,
  // a progress path — each goal a station toward «independent trader»
  displayMode: 'goalCards',
  optional: true,
};

const referralConfig: IntroQuestionConfig = {
  field: 'referralSource',
  stepKey: 'referral',
  title: Q('q_referral_title'),
  subtitle: Q('q_referral_sub'),
  options: withIcons(REFERRAL_OPTIONS, {
    instagram: 'logo-instagram',
    tiktok: 'logo-tiktok',
    youtube: 'logo-youtube',
    friend: 'person-outline',
    conference: 'mic-outline',
    colmex: 'briefcase-outline',
    other: 'ellipsis-horizontal',
  }).map((o) => ({ ...o, logo: REFERRAL_LOGOS[o.value] })),
  nextRoute: 'RegistrationTrack',
  // an orbit of sources (real logos) turning around the DarkPool logo — more than one is fine
  displayMode: 'sourceCards',
  multiple: true,
  optional: true,
};

const platformConfig: IntroQuestionConfig = {
  field: 'tradingPlatform',
  stepKey: 'platform',
  title: i18n.t('auto.screens__Auth__registrationIntroSteps.s17'),
  subtitle: i18n.t('auto.screens__Auth__registrationIntroSteps.s18'),
  options: TRADING_PLATFORM_OPTIONS.map((o) => ({
    ...o,
    ...(PLATFORM_LOGOS[o.value]
      ? { logo: PLATFORM_LOGOS[o.value] }
      : { icon: (PLATFORM_ICONS[o.value] ?? 'ellipsis-horizontal') as IconName }),
  })),
  nextRoute: 'RegistrationPortfolio',
  multiple: true,
  // «Other» opens a text field — which platform
  otherText: { value: 'other', field: 'platformOther', placeholder: Q('other_placeholder') },
  // Apple 5.1.1: לא חובה למסור מידע שלא נדרש לתפקוד האפליקציה — «דלג»
  optional: true,
};

const portfolioConfig: IntroQuestionConfig = {
  field: 'portfolioSize',
  stepKey: 'portfolio',
  title: i18n.t('auto.screens__Auth__registrationIntroSteps.s19'),
  subtitle: i18n.t('auto.screens__Auth__registrationIntroSteps.s20'),
  options: PORTFOLIO_SIZE_OPTIONS.map((o, i) => ({ ...o, level: i + 1 })),
  nextRoute: 'RegistrationReferral',
  // An equity curve you scrub, not another slider
  displayMode: 'curve',
  optional: true,
  allowDeselect: true,
};

export const RegistrationAgeScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationAgeInputScreen navigation={navigation} />
);

export const RegistrationExperienceScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationIntroQuestionScreen navigation={navigation} config={experienceConfig} />
);

export const RegistrationTradingFocusScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationIntroQuestionScreen navigation={navigation} config={focusConfig} />
);

export const RegistrationPlatformScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationIntroQuestionScreen navigation={navigation} config={platformConfig} />
);

export const RegistrationPortfolioScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationIntroQuestionScreen navigation={navigation} config={portfolioConfig} />
);

export const RegistrationMarketsScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationIntroQuestionScreen navigation={navigation} config={marketsConfig} />
);

export const RegistrationGoalsScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationIntroQuestionScreen navigation={navigation} config={goalsConfig} />
);

export const RegistrationReferralScreen = ({ navigation }: { navigation: any }) => (
  <RegistrationIntroQuestionScreen navigation={navigation} config={referralConfig} />
);
