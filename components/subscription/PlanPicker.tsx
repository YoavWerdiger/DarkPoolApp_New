import { SegmentedTabs } from '../ui/SegmentedTabs';
import { ROOT_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { appLocale } from '../../lib/i18n/locale';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { View, Text, TouchableOpacity, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import UIButton from '../ui/UIButton';
import { SUBSCRIPTION_PLANS } from '../../services/paymentService';
import { IAP_ENABLED } from '../../lib/iapProducts';
import { useStorePrices } from '../../hooks/useStorePrices';

function formatStoreMoney(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat(appLocale(), { style: 'currency', currency, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}
import { HapticFeedback } from '../../utils/hapticFeedback';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../ui/appLayout';
import {
  APP_TYPE,
  appCaptionStyle,
  appCardSubtitleStyle,
  appCardTitleStyle,
  appPhysicalRightText,
} from '../ui/appType';
import type { ScrollViewInstance } from 'react-native';

export type PlanPickerMode = 'registration' | 'upgrade';

type PlanConfig = (typeof SUBSCRIPTION_PLANS)[keyof typeof SUBSCRIPTION_PLANS];

export type DisplayPlan = {
  id: string;
  name: string;
  description: string;
  price: number;
  period: string;
  popular: boolean;
  highlights: string[];
};

/** מה כלול בכל מסלול — מוצג כשהכרטיס נפתח */
const FREE_FEATURES = [
  i18n.t('auto.components__subscription__PlanPicker.s1'),
  i18n.t('auto.components__subscription__PlanPicker.s2'),
  i18n.t('auto.components__subscription__PlanPicker.s3'),
  i18n.t('auto.components__subscription__PlanPicker.s4'),
  i18n.t('auto.components__subscription__PlanPicker.s5'),
  i18n.t('auto.components__subscription__PlanPicker.s6'),
  i18n.t('auto.components__subscription__PlanPicker.s7'),
];
const PREMIUM_FEATURES = [
  i18n.t('auto.components__subscription__PlanPicker.s8'),
  i18n.t('auto.components__subscription__PlanPicker.s9'),
  i18n.t('auto.components__subscription__PlanPicker.s10'),
  i18n.t('auto.components__subscription__PlanPicker.s11'),
  i18n.t('auto.components__subscription__PlanPicker.s12'),
  i18n.t('auto.components__subscription__PlanPicker.s13'),
];
const PLAN_HIGHLIGHTS: Record<string, string[]> = {
  free: FREE_FEATURES,
  monthly: PREMIUM_FEATURES,
  quarterly: PREMIUM_FEATURES,
  yearly: PREMIUM_FEATURES,
};

export function getSelectablePlans(mode: PlanPickerMode): DisplayPlan[] {
  const plans = (Object.values(SUBSCRIPTION_PLANS) as PlanConfig[])
    .filter((plan) => !('isAddon' in plan && plan.isAddon) && !('isOneTime' in plan && plan.isOneTime))
    .filter((plan) => (mode === 'registration' ? true : plan.id !== 'free'))
    .map((plan) => ({
      id: plan.id,
      name: plan.name,
      description: plan.description,
      price: plan.price,
      period: plan.period,
      popular: !!plan.popular,
      highlights: PLAN_HIGHLIGHTS[plan.id] ?? plan.features,
    }));

  return plans.sort((a, b) => {
    if (a.id === 'free') return -1;
    if (b.id === 'free') return 1;
    return a.price - b.price;
  });
}

const PERIOD_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
/** תווית קצרה לטאב התקופה (שמות המסלולים עצמם ארוכים יותר) */
const PERIOD_TAB_LABEL: Record<string, string> = { monthly: i18n.t('auto.components__subscription__PlanPicker.s14'), quarterly: i18n.t('auto.components__subscription__PlanPicker.s15'), yearly: i18n.t('auto.components__subscription__PlanPicker.s16') };

/** מחיר חודשי שווה-ערך (לרבעוני/שנתי) — המחיר הבולט בכרטיס */
export function monthlyEquivalent(price: number, period: string): number {
  const months = PERIOD_MONTHS[period] ?? 1;
  return Math.round(price / months);
}

/** «חסוך 40% · …» → «חיסכון 40%» */
function savingsLabel(description: string): string | null {
  const m = description.match(/(\d+)%/);
  return m ? i18n.t('auto.components__subscription__PlanPicker.s17', { v0: m[1] }) : null;
}

/** מחיר מלא אם משלמים חודש-חודש על אותה תקופה — המחיר המחוק בכרטיס */
function fullPriceForPeriod(monthlyPrice: number, period: string): number {
  return monthlyPrice * (PERIOD_MONTHS[period] ?? 1);
}

const T = (k: string, v?: Record<string, unknown>) => i18n.t(`auto.components__subscription__PlanPicker.${k}`, v);

export function formatPlanPeriod(period: string): string {
  switch (period) {
    case 'monthly':
      return i18n.t('auto.components__subscription__PlanPicker.s18');
    case 'quarterly':
      return i18n.t('auto.components__subscription__PlanPicker.s19');
    case 'yearly':
      return i18n.t('auto.components__subscription__PlanPicker.s20');
    default:
      return '';
  }
}

export function resolveContinueLabel(
  mode: PlanPickerMode,
  selectedPlanId: string | null,
  currentPlanId?: string | null,
): string {
  if (!selectedPlanId) return mode === 'upgrade' ? i18n.t('auto.components__subscription__PlanPicker.s21') : i18n.t('auto.components__subscription__PlanPicker.s22');
  if (mode === 'registration') {
    return selectedPlanId === 'free' ? i18n.t('auto.components__subscription__PlanPicker.s23') : i18n.t('auto.components__subscription__PlanPicker.s24');
  }
  if (selectedPlanId === currentPlanId) return i18n.t('auto.components__subscription__PlanPicker.s25');
  return i18n.t('auto.components__subscription__PlanPicker.s24');
}

export type PlanPickerProps = {
  mode: PlanPickerMode;
  selectedPlanId: string | null;
  currentPlanId?: string | null;
  onSelect: (planId: string) => void;
  onContinue: () => void;
  /** Store purchase sheet is opening */
  loading?: boolean;
  continueLabel?: string;
  continueDisabled?: boolean;
  /** הודעת עזרה מעל הרשימה */
  intro?: string;
  /** באנר אזהרה עדין (למשל checkout לא מוכן) */
  banner?: string | null;
  /** false when the host already shows the price (the membership card on the upgrade screen) */
  showPrice?: boolean;
};

export default function PlanPicker({
  mode,
  selectedPlanId,
  currentPlanId,
  onSelect,
  onContinue,
  loading = false,
  continueLabel,
  continueDisabled,
  intro,
  banner,
  showPrice = true,
}: PlanPickerProps) {
  const tokens = useDesignTokens();
  const plans = useMemo(() => getSelectablePlans(mode), [mode]);
  const storePrices = useStorePrices();
  // «0» in the store's currency when the store answered (otherwise ₪0)
  const storeCurrency = Object.values(storePrices).find((p) => p.currency)?.currency ?? null;
  const storeZero = storeCurrency && storeCurrency !== 'ILS' ? formatStoreMoney(0, storeCurrency) : '₪0';
  const freePlan = plans.find((p) => p.id === 'free') ?? null;
  // מסלולי פרימיום לפי תקופה — טאבים פנימיים בכרטיס אחד (כמו מחירון ChatGPT)
  const premiumPlans = useMemo(
    () =>
      plans
        .filter((p) => p.id !== 'free')
        .sort((a, b) => (PERIOD_MONTHS[a.period] ?? 1) - (PERIOD_MONTHS[b.period] ?? 1)),
    [plans],
  );

  const [premiumTab, setPremiumTab] = React.useState<string>(() => {
    if (selectedPlanId && selectedPlanId !== 'free') return selectedPlanId;
    return premiumPlans.find((p) => p.popular)?.id ?? premiumPlans[0]?.id ?? 'monthly';
  });
  React.useEffect(() => {
    if (selectedPlanId && selectedPlanId !== 'free') setPremiumTab(selectedPlanId);
  }, [selectedPlanId]);

  const activePremium = premiumPlans.find((p) => p.id === premiumTab) ?? premiumPlans[0];
  const premiumSelected = !!selectedPlanId && selectedPlanId !== 'free';
  const freeSelected = selectedPlanId === 'free';



  const selectPlan = (id: string) => {
    if (selectedPlanId !== id) void HapticFeedback.selection();
    onSelect(id);
  };

  const cardStyle = (selected: boolean) => [
    styles.card,
    {
      backgroundColor: tokens.colors.background.cardSolid,
      borderColor: selected ? tokens.colors.text.primary : 'transparent',
    },
  ];

  const features = (label: string, items: string[]) => (
    <View style={[styles.highlights, { borderTopColor: tokens.colors.border.divider }]}>
      <Text style={[styles.featuresLabel, { color: tokens.colors.text.primary }]}>{label}</Text>
      {items.map((feature) => (
        <View key={feature} style={styles.highlightRow}>
          {/* וי ירוק בעיגול רך — כמו במחירון לדוגמה */}
          <View style={[styles.checkDot, { backgroundColor: `${tokens.colors.primary.main}26` }]}>
            <Ionicons name="checkmark" size={12} color={tokens.colors.primary.main} />
          </View>
          <Text style={[styles.highlightText, { color: tokens.colors.text.secondary }]}>{feature}</Text>
        </View>
      ))}
    </View>
  );

  // הכפתור בתוך הכרטיס: לחיצה על כרטיס שלא נבחר בוחרת אותו וממשיכה מיד (אחרי שה-state מתעדכן)
  const pendingContinue = useRef<string | null>(null);
  useEffect(() => {
    if (pendingContinue.current && pendingContinue.current === selectedPlanId) {
      pendingContinue.current = null;
      onContinue();
    }
  }, [selectedPlanId, onContinue]);
  const cardCta = (planId: string) => {
    const selected = selectedPlanId === planId;
    const disabled =
      (mode === 'upgrade' && (planId === currentPlanId || planId === 'free')) ||
      (selected && (continueDisabled ?? false));
    const label =
      selected && continueLabel ? continueLabel : resolveContinueLabel(mode, planId, currentPlanId);
    return (
      // בתחתית הכרטיס (marginTop: auto) — הכרטיסים בקרוסלה באותו גובה, אז הכפתורים מיושרים
      <View style={styles.cardCtaWrap}>
      <UIButton
        title={label}
        variant="primary"
        size="lg"
        fullWidth
        disabled={disabled}
        loading={loading && selected}
        onPress={() => {
          if (disabled || loading) return;
          if (selected) onContinue();
          else {
            pendingContinue.current = planId;
            onSelect(planId);
          }
        }}
      />
      </View>
    );
  };


  const perMonth = activePremium ? monthlyEquivalent(activePremium.price, activePremium.period) : 0;
  const multiMonth = !!activePremium && activePremium.period !== 'monthly';

  // ── קרוסלה ──
  const CARD_GAP = 12;
  const [carouselW, setCarouselW] = React.useState(0);
  const carouselRef = React.useRef<ScrollViewInstance>(null);
  const didInitialScroll = React.useRef(false);
  // השכן מציץ ~16px; הכרטיס הפעיל ממורכז
  // סדר LTR: חינמי משמאל, פרימיום מימין (הראשון בקריאה מימין לשמאל) — פותחים על פרימיום
  const pages: ('free' | 'premium')[] = [
    ...(freePlan ? (['free'] as const) : []),
    ...(activePremium ? (['premium'] as const) : []),
  ];
  const cardW = Math.max(0, pages.length > 1 ? carouselW - 2 * (CARD_GAP + 16) : carouselW);
  // תמיד נפתחים על כרטיס הפרימיום
  const initialPage = Math.max(0, pages.indexOf('premium'));
  const sidePad = (carouselW - cardW) / 2;
  const [page, setPage] = React.useState(initialPage);

  const premiumCard = activePremium ? (
          <TouchableOpacity
            onPress={() => selectPlan(activePremium.id)}
            activeOpacity={0.92}
            accessibilityRole="radio"
            accessibilityState={{ checked: premiumSelected }}
            style={cardStyle(premiumSelected)}
          >
            <PeriodTabs
              plans={premiumPlans}
              activeId={activePremium.id}
              onPick={(id) => {
                setPremiumTab(id);
                onSelect(id);
              }}
            />

            {/* שם + שורת תיאור */}
            <View style={styles.planHead}>
              <Text style={[styles.planName, { color: tokens.colors.text.primary }]}>{i18n.t('auto.components__subscription__PlanPicker.s26')}</Text>
              {mode === 'upgrade' && currentPlanId === activePremium.id ? (
                <View style={[styles.savePill, { backgroundColor: tokens.colors.background.tertiary }]}>
                  <Text style={[styles.saveText, { color: tokens.colors.text.primary }]}>{i18n.t('auto.components__subscription__PlanPicker.s27')}</Text>
                </View>
              ) : null}
            </View>

            {showPrice ? (() => {
              const monthlyPlan = premiumPlans.find((pl) => pl.period === 'monthly');
              // One currency on the card: when the store prices both plans, every figure comes from the store
              // (an Israeli account → ₪; elsewhere the store's currency) — never a $ price next to a ₪ strike-through
              const storeActive = IAP_ENABLED ? storePrices[activePremium.id] : undefined;
              const storeMonthly = IAP_ENABLED && monthlyPlan ? storePrices[monthlyPlan.id] : undefined;
              const useStore = !!(storeActive?.price && storeActive.currency && storeMonthly?.price && storeMonthly.currency === storeActive.currency);
              const money = (n: number) =>
                useStore ? formatStoreMoney(n, storeActive!.currency!) : `₪${Math.round(n).toLocaleString(appLocale())}`;
              const monthlyPrice = useStore ? storeMonthly!.price! : (monthlyPlan?.price ?? activePremium.price);
              const billedNumber = useStore ? storeActive!.price! : activePremium.price;
              const full = fullPriceForPeriod(monthlyPrice, activePremium.period);
              const offPct = multiMonth && full > billedNumber ? Math.round((1 - billedNumber / full) * 100) : 0;
              // החיוב בפועל הוא המחיר הבולט (דרישת Apple 3.1.2); השווי החודשי בשורה הקטנה
              const billed = storeActive?.displayPrice && IAP_ENABLED ? storeActive.displayPrice : money(activePremium.price);
              return (
                <>
                  {offPct > 0 ? (
                    <View style={styles.strikeRow}>
                      <Text style={[styles.strikePrice, { color: tokens.colors.text.danger }]}>
                        {money(full)}
                      </Text>
                      <View style={[styles.savePill, { backgroundColor: `${tokens.colors.primary.main}22` }]}>
                        <Text style={[styles.saveText, { color: tokens.colors.primary.main }]}>{T('off', { v0: offPct })}</Text>
                      </View>
                    </View>
                  ) : null}
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceBig, { color: tokens.colors.text.primary }]}>{billed}</Text>
                    <Text style={[styles.priceUnit, { color: tokens.colors.text.secondary }]}>{formatPlanPeriod(activePremium.period)}</Text>
                  </View>
                </>
              );
            })() : null}

            {features(
              T('premiumIncludes'),
              activePremium.highlights.filter((h) => h !== i18n.t('auto.components__subscription__PlanPicker.s8')),
            )}

            {cardCta(activePremium.id)}
          </TouchableOpacity>
  ) : null;

  const freeCard = freePlan ? (
    <TouchableOpacity
      onPress={() => selectPlan(freePlan.id)}
      activeOpacity={0.92}
      accessibilityRole="radio"
      accessibilityState={{ checked: freeSelected }}
      style={cardStyle(freeSelected)}
    >
      <View style={styles.planHead}>
        <Text style={[styles.planName, { color: tokens.colors.text.primary }]}>{freePlan.name}</Text>
      </View>
      <View style={styles.priceRow}>
        <Text style={[styles.priceBig, { color: tokens.colors.text.primary }]}>{storeZero}</Text>
        <Text style={[styles.priceUnit, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.components__subscription__PlanPicker.s28')}</Text>
      </View>
      {features(T('freeIncludes'), freePlan.highlights)}
      {cardCta(freePlan.id)}
    </TouchableOpacity>
  ) : null;

  return (
    <View style={styles.root}>
      {intro ? (
        <Text style={[styles.intro, { color: tokens.colors.text.secondary }]}>{intro}</Text>
      ) : null}

      {banner ? (
        <View style={[styles.banner, { backgroundColor: tokens.colors.background.tertiary }]}>
          <Text style={[styles.bannerText, { color: tokens.colors.warning.main }]}>{banner}</Text>
        </View>
      ) : null}

      {/* קרוסלה אופקית — כרטיס לכל מסלול, השכן מציץ מהצד; הכרטיס שבמרכז נבחר */}
      <View
        // כמה מסלולים — הקרוסלה מגיעה לקצות המסך (המארח נותן ScrollView ברוחב מלא)
        style={[styles.carouselWrap, pages.length > 1 && { marginHorizontal: -APP_LAYOUT.screenPaddingHorizontal }]}
        onLayout={(e) => setCarouselW(e.nativeEvent.layout.width)}
      >
        {carouselW > 0 ? (
          <ScrollView
            ref={carouselRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={cardW + CARD_GAP}
            snapToAlignment="start"
            disableIntervalMomentum
            contentContainerStyle={{ paddingHorizontal: sidePad, gap: CARD_GAP }}
            contentOffset={{ x: initialPage * (cardW + CARD_GAP), y: 0 }}
            onContentSizeChange={() => {
              // contentOffset עובד רק ב-iOS — מוודאים שנפתחים על פרימיום גם באנדרואיד
              if (didInitialScroll.current) return;
              didInitialScroll.current = true;
              carouselRef.current?.scrollTo({ x: initialPage * (cardW + CARD_GAP), animated: false });
            }}
            onMomentumScrollEnd={(e) => {
              const page = Math.round(e.nativeEvent.contentOffset.x / (cardW + CARD_GAP));
              const key = pages[page];
              if (!key) return;
              setPage(page);
              const id = key === 'premium' ? activePremium?.id : freePlan?.id;
              if (id && id !== selectedPlanId) selectPlan(id);
            }}
            style={{ direction: ROOT_DIR }}
          >
            {pages.map((key) => (
              // כל הכרטיסים באותו גובה (של הגבוה) — הכרטיס נוכח ומלא
              <View key={key} style={{ width: cardW, alignSelf: 'stretch' }}>
                {key === 'premium' ? premiumCard : freeCard}
              </View>
            ))}
          </ScrollView>
        ) : null}
        {pages.length > 1 ? (
          <View style={styles.dots}>
            {pages.map((key, i) => (
              <View
                key={key}
                style={[
                  styles.dot,
                  { backgroundColor: i === page ? tokens.colors.text.primary : tokens.colors.border.divider },
                ]}
              />
            ))}
          </View>
        ) : null}
      </View>

      {premiumSelected ? (
        <View style={styles.trustRow}>
          <Ionicons name="lock-closed" size={13} color={tokens.colors.text.tertiary} />
          <Text style={[styles.trustText, { color: tokens.colors.text.tertiary }]}>
            {/* חובה לפני רכישת מנוי (Apple 3.1.2): שהמנוי מתחדש אוטומטית — פעם אחת, מתחת לכרטיסים */}
            {IAP_ENABLED ? T('autoRenewLine') : i18n.t('auto.components__subscription__PlanPicker.s32')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** טאבי תקופה — סרגל הטאבים האחיד של האפליקציה */
function PeriodTabs({
  plans,
  activeId,
  onPick,
}: {
  plans: Array<{ id: string; period: string; name: string }>;
  activeId: string;
  onPick: (id: string) => void;
}) {
  return (
    <SegmentedTabs
      options={plans.map((p) => ({ id: p.id, label: PERIOD_TAB_LABEL[p.period] ?? p.name }))}
      value={activeId}
      onChange={onPick}
      style={styles.tabs}
    />
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1 },
  intro: {
    ...appPhysicalRightText,
    ...APP_TYPE.sectionSubtitle,
    marginBottom: 14,
  },
  banner: {
    borderRadius: UI_CARD_RADIUS,
    paddingHorizontal: APP_LAYOUT.cardPadding,
    paddingVertical: 10,
    marginBottom: 14,
  },
  bannerText: {
    ...appCaptionStyle,
    fontWeight: '700',
  },
  carouselWrap: {
    // ההורה חותך מעבר לריפוד הדף — הקרוסלה בתוך רוחב התוכן, והשכן מציץ בתוכו
    marginBottom: APP_LAYOUT.componentGap + 4,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: APP_LAYOUT.componentGap,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  // Sized by its content (no tall empty band under the perks); cards in the pager stretch to the tallest
  card: {
    flex: 1,
    borderRadius: UI_CARD_RADIUS,
    borderWidth: 2,
    padding: APP_LAYOUT.cardPadding + 4,
    overflow: 'hidden',
  },
  ribbon: {
    alignSelf: 'flex-end',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: APP_LAYOUT.stackGapSmall,
  },
  ribbonText: {
    ...appCaptionStyle,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
  },
  headerRow: {
    // row-reverse: רדיו בקצה הימני, שם המסלול, מחיר בקצה השמאלי
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: APP_LAYOUT.stackGapTight,
  },
  titleBlock: {
    flex: 1,
    alignItems: 'flex-end',
  },
  nameRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  // שם המסלול — הכותרת של הכרטיס (סקאלת sectionTitle)
  planName: {
    ...appCardTitleStyle,
    ...APP_TYPE.sectionTitle,
    width: undefined,
  },
  savePill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  saveText: {
    ...appCaptionStyle,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
  },
  priceCol: {
    alignItems: 'flex-start',
    minWidth: 72,
  },
  price: {
    ...APP_TYPE.cardMetricValueSecondary,
    writingDirection: 'ltr',
  },
  period: {
    ...appCaptionStyle,
  },
  desc: {
    ...appCardSubtitleStyle,
    width: undefined,
    marginTop: APP_LAYOUT.titleSubtitleGap,
  },
  testHint: {
    ...appCaptionStyle,
    marginTop: APP_LAYOUT.titleSubtitleGap,
    textAlign: 'right',
  },
  // צמוד לשם המסלול — מרווח כותרת → שורה מתחתיה מהסקאלה (לא מרווח בין רכיבים)
  strikeRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    marginTop: APP_LAYOUT.titleSubtitleGap,
  },
  strikePrice: {
    fontSize: APP_TYPE.cardTitle.fontSize,
    lineHeight: APP_TYPE.cardTitle.lineHeight,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  cardCtaWrap: {
    marginTop: 'auto',
    paddingTop: APP_LAYOUT.componentGap + 6,
  },
  featuresLabel: {
    ...appCardTitleStyle,
    width: undefined,
    fontSize: APP_TYPE.cardBody.fontSize,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
  },
  checkDot: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  highlights: {
    marginTop: APP_LAYOUT.componentGap + 2,
    gap: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: APP_LAYOUT.componentGap + 2,
  },
  highlightRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  highlightText: {
    ...appCardSubtitleStyle,
    fontSize: APP_TYPE.cardBody.fontSize,
    lineHeight: APP_TYPE.cardBody.lineHeight,
    width: undefined,
    marginTop: 0,
    flex: 1,
  },
  trustRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: APP_LAYOUT.stackGapTight,
  },
  trustText: {
    ...appCaptionStyle,
    writingDirection: TEXT_DIR,
  },
  cta: {
    marginTop: 4,
  },
  tabs: {
    marginBottom: APP_LAYOUT.componentGap + 2,
  },
  planHead: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  priceRow: {
    // מחיר גדול + «/ לחודש» — המחיר הוא הדבר הבולט בכרטיס
    flexDirection: 'row-reverse',
    alignItems: 'baseline',
    gap: 6,
    marginTop: APP_LAYOUT.stackGapSmall,
  },
  // הסקאלה הגדולה ביותר של הטופו (pageTitle) — בלי fontSize מקומי
  priceBig: {
    ...APP_TYPE.pageTitle,
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  priceUnit: {
    fontSize: APP_TYPE.cardBody.fontSize,
    fontWeight: APP_TYPE.cardBody.fontWeight,
    writingDirection: TEXT_DIR,
  },
  priceNote: {
    ...appCardSubtitleStyle,
    width: undefined,
    marginTop: 2,
  },
  tabHighlightLayer: {
    ...StyleSheet.absoluteFill,
    direction: ROOT_DIR,
  },
  tabHighlight: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    borderRadius: 999,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  tabText: {
    fontSize: APP_TYPE.cardBody.fontSize,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
    writingDirection: TEXT_DIR,
  },
  tabSave: {
    ...appCaptionStyle,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
    writingDirection: 'ltr',
  },
});
