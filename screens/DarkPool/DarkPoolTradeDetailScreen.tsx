import { UI_DIR, dirIcon } from '../../lib/i18n/direction';
import { SkeletonBox, SkeletonLine } from '../../components/ui/SkeletonLoader';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
/**
 * פרטי עסקה — קונגרס (STOCK Act) או בכיר חברה (Form 4).
 *
 * שני המקורות **לא** מכילים את אותם שדות, ולכן המסך מתפצל לפי `kind`:
 *
 *   קונגרס  — נכס, שני תאריכים, **טווח** סכום. אין כמות, אין מחיר.
 *   בכיר    — שני תאריכים, כמות ומחיר אמיתיים (בלי שורת אות Form 4).
 *             אין דגל 10b5-1 ואין `security_title`.
 *             מחיר 0 בהענקה / מתנה / המרה = «אין מחיר» — לא "$0".
 *
 * גיבור = כרטיס אחד (כמו פיד): דיוקן + שם + משפט באותה עמודה,
 * קן טיקר/מחיר-חי/מאז-העסקה בפנים. התאריך במשפט כ«בתאריך», לא כצ'יפ.
 * כנות ארוכה מאחורי `?` בכותרת, לא כפסקה.
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  Banknote,
  CalendarCheck,
  CandlestickChart,
  CircleDollarSign,
  Eye,
  Hash,
  Wallet,
  type LucideIcon,
} from '../../components/ui/icons';
import { useQuery } from '@tanstack/react-query';
import { ScreenChrome } from '../../components/ui/ScreenChrome';
import UICard from '../../components/ui/UICard';
import { DayNavBlurButton, HEADER_BACK_BTN_SIZE } from '../../components/ui/DayNavBlurButton';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { HelpSheet } from '../../components/ui/HelpSheet';
import { useMainTabsHeight } from '../../hooks/useMainTabsHeight';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { listCongressTradesForPersonTicker } from '../../services/darkpool/darkPoolDbCacheService';
import { listInsiderTradesForPersonTicker } from '../../services/darkpool/darkPoolService';
import { prefetchPersonPortfolio } from '../../services/darkpool/prefetchPersonPortfolio';
import type { CongressFeedTrade } from '../../services/darkpool/uwCongressFeedService';
import type { InsiderBuyRow } from '../../types/darkpool.types';
import { getQuotes } from '../../services/portfolios/portfolioPriceFeed';
import { fetchOpenOnTransactionDate } from './utils/congressTradeOpens';
import { resolveCongressSinceTradePct } from './utils/congressSinceTrade';
import type { DarkPoolStackParamList } from '../../navigation/DarkPoolStack';
import { InsiderAvatar } from './components/InsiderAvatar';
import { DarkPoolNestedQuoteCard } from './components/DarkPoolNestedQuoteCard';
import { DarkPoolSectionHeader } from './components/DarkPoolSectionHeader';
import { QuiverAttribution } from './components/QuiverAttribution';
import {
  createTradeHeroCardStyles,
  FEED_AVATAR_SIZE,
  FEED_CARD_TYPE,
  TRADE_HERO_UICARD,
  FEED_RHYTHM,
  tradeHeroGlassFrameStyle,
  tradeHeroInnerCardStyle,
} from './components/darkPoolFeedCardStyles';
import { ltrNameText, toDataIsland, tradeActivitySubtitleParts } from './utils/bidi';
import {
  DARK_POOL_TYPE,
  darkPoolPhysicalRightText,
  darkPoolRtlContent,
  darkPoolSectionTitleStyle,
  darkPoolTransparentFill,
} from './darkPoolLayout';
import {
  DARK_POOL_UNAVAILABLE,
  formatDisclosedAmountRange,
  formatReturnPct,
  formatTradeDate,
  orUnavailable,
  returnTone,
} from './utils/congressTradeDisplay';
import {
  formatFeedTickerDisplay,
  getFeedTradeSide,
  getFeedTradeVerb,
} from './utils/feedTradeDisplay';
import { calcSinceTradePct } from './utils/insiderFeedCalc';
import {
  congressPositionTotalReturnPct,
  insiderPositionTotalReturnPct,
} from './utils/positionTotalReturn';
import {
  describeInsiderCode,
  formatInsiderPrice,
  formatInsiderRole,
  formatInsiderShares,
  formatInsiderValue,
  insiderValueFieldLabel,
} from './utils/insiderTradeDisplay';
import { formatInsiderDisplayName } from './utils/investorPlaceholder';
import {
  CONGRESS_TRADE_HONESTY_BODY,
  CONGRESS_TRADE_HONESTY_TITLE,
  INSIDER_TRADE_HONESTY_BODY,
  INSIDER_TRADE_HONESTY_TITLE,
  TRADE_DETAIL_HONESTY_A11Y,
  TRADE_DETAIL_HONESTY_GOT_IT,
} from './utils/tradeDetailHonestyCopy';
import { hasTradeDetailPayload } from './utils/tradeDetailParams';
import {
  buildCongressTradeDetailSummary,
  buildInsiderTradeDetailSummary,
  buildTradeDetailFieldRows,
  type TradeDetailFieldIcon,
} from './utils/tradeDetailSummary';
import InvestmentDisclaimer from '../../components/legal/InvestmentDisclaimer';
import ErrorState from '../../components/ui/ErrorState';

type Nav = NativeStackNavigationProp<DarkPoolStackParamList, 'DarkPoolTradeDetail'>;
type RP = RouteProp<DarkPoolStackParamList, 'DarkPoolTradeDetail'>;

export default function DarkPoolTradeDetailScreen() {
  const tokens = useDesignTokens();
  const [helpOpen, setHelpOpen] = useState(false);
  const navigation = useNavigation<Nav>();
  const route = useRoute<RP>();
  const bottomPad = useMainTabsHeight();
  const styles = useMemo(() => createStyles(tokens, bottomPad), [tokens, bottomPad]);
  const heroStyles = useMemo(() => createTradeHeroCardStyles(tokens), [tokens]);

  const params = route.params;
  const isCongress = params?.kind === 'congress';
  const congressTrade = params?.kind === 'congress' ? params.trade : null;
  const insiderTrade = params?.kind === 'insider' ? params.trade : null;
  const trade = params?.trade;
  const ticker = (trade?.ticker ?? '').toUpperCase();
  const tickerSym = formatFeedTickerDisplay(ticker);

  const summary = isCongress
    ? buildCongressTradeDetailSummary({
        transactionType: congressTrade?.transaction_type ?? 'buy',
        ticker,
        amountLabel: congressTrade?.amount_label,
        transactionDate: trade?.transaction_date,
      })
    : buildInsiderTradeDetailSummary({
        transactionType: insiderTrade?.transaction_type,
        ticker,
        shares: insiderTrade?.shares,
        price: insiderTrade?.price,
        transactionDate: trade?.transaction_date,
      });
  const tone = summary.tone;
  const toneColor =
    tone === 'buy'
      ? tokens.colors.primary.main
      : tone === 'sell'
        ? tokens.colors.text.danger
        : tokens.colors.text.primary;

  const insiderNameRaw = insiderTrade?.insider_name?.trim() || i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s1');
  const personName = isCongress
    ? (congressTrade?.politician_name ?? '')
    : formatInsiderDisplayName(insiderNameRaw);
  const personImage = isCongress
    ? (congressTrade?.politician_image_url ?? null)
    : (insiderTrade?.insider_logo_url ?? null);
  const personRole = formatInsiderRole(insiderTrade?.insider_role);
  const personHint = isCongress ? i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s2') : personRole;

  const quoteQuery = useQuery({
    queryKey: ['darkpool', 'trade-detail-quote', ticker],
    queryFn: async () => (await getQuotes([ticker])).get(ticker) ?? null,
    enabled: ticker.length > 0,
    staleTime: 60_000,
  });

  const congressTxDay = (congressTrade?.transaction_date ?? '').slice(0, 10);
  const congressOpenQuery = useQuery({
    queryKey: appQueryKeys.congressTradeOpen(ticker, congressTxDay),
    queryFn: () => fetchOpenOnTransactionDate(ticker, congressTxDay),
    enabled:
      isCongress &&
      ticker.length > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(congressTxDay),
    staleTime: 60 * 60_000,
  });

  const congressHistoryQuery = useQuery({
    queryKey: appQueryKeys.congressPersonTickerTrades(
      congressTrade?.politician_id ?? '',
      ticker
    ),
    queryFn: () =>
      listCongressTradesForPersonTicker(congressTrade!.politician_id, ticker),
    enabled: Boolean(congressTrade?.politician_id) && ticker.length > 0,
    staleTime: 5 * 60_000,
  });

  const insiderHistoryQuery = useQuery({
    queryKey: appQueryKeys.insiderPersonTickerTrades(insiderNameRaw, ticker),
    queryFn: () => listInsiderTradesForPersonTicker(insiderNameRaw, ticker),
    enabled: !isCongress && Boolean(insiderTrade?.insider_name) && ticker.length > 0,
    staleTime: 5 * 60_000,
  });

  const openPerson = useCallback(() => {
    void HapticFeedback.impactLight();
    if (congressTrade?.politician_id) {
      prefetchPersonPortfolio({
        id: congressTrade.politician_id,
        kind: 'politician',
        nameHint: congressTrade.politician_name,
      });
      navigation.navigate('DarkPoolInvestor', {
        id: congressTrade.politician_id,
        kind: 'politician',
        nameHint: congressTrade.politician_name,
        imageHint: congressTrade.politician_image_url,
      });
      return;
    }
    if (insiderTrade) {
      const name = insiderTrade.insider_name?.trim() || i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s1');
      prefetchPersonPortfolio({
        id: `${insiderTrade.ticker}:${name}`,
        kind: 'insider',
        ticker: insiderTrade.ticker,
        nameHint: name,
      });
      navigation.navigate('DarkPoolInvestor', {
        id: `${insiderTrade.ticker}:${name}`,
        kind: 'insider',
        ticker: insiderTrade.ticker,
        nameHint: name,
      });
    }
  }, [navigation, congressTrade, insiderTrade]);

  const openTicker = useCallback(() => {
    if (!ticker) return;
    void HapticFeedback.impactLight();
    navigation.navigate('DarkPoolTicker', { ticker });
  }, [navigation, ticker]);

  const openHonesty = useCallback(() => {
    void HapticFeedback.selection();
    setHelpOpen(true);
  }, []);

  // hooks לפני ה-return המוקדם (rules-of-hooks)
  const currentPrice = quoteQuery.data?.price ?? null;
  const priceText =
    currentPrice != null && Number.isFinite(currentPrice) && currentPrice > 0
      ? `$${currentPrice.toFixed(2)}`
      : null;

  /**
   * «מאז העסקה» = התשואה הכוללת על האחזקה (כל העסקאות של האדם בטיקר, מחיר ממוצע) — כמו בדף פרטי אחזקה.
   * גיבוי כשאין מספיק נתונים: השינוי מיום העסקה הזו בלבד
   * (קונגרס: Quiver PriceChange / פתיחת יום הביצוע; בכיר: מחיר Form 4 מול חי).
   */
  const positionTotalPct = useMemo(() => {
    if (congressTrade) {
      const all = congressHistoryQuery.data ?? [];
      const list = all.some((t) => t.id === congressTrade.id) ? all : [congressTrade, ...all];
      return congressPositionTotalReturnPct(list, currentPrice);
    }
    if (insiderTrade) {
      const all = insiderHistoryQuery.data ?? [];
      const list = all.some((t) => t.id === insiderTrade.id) ? all : [insiderTrade, ...all];
      return insiderPositionTotalReturnPct(list, currentPrice);
    }
    return null;
  }, [congressTrade, insiderTrade, congressHistoryQuery.data, insiderHistoryQuery.data, currentPrice]);

  if (!hasTradeDetailPayload(params) || !trade) {
    return (
      <ScreenChrome rtl>
        <SafeAreaView style={[darkPoolTransparentFill, darkPoolRtlContent]} edges={['top']}>
          <View style={styles.topBar}>
            <DayNavBlurButton
              onPress={() => navigation.goBack()}
              glassIntensity="subtle"
              size={HEADER_BACK_BTN_SIZE}
              accessibilityLabel={i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s3')}
            >
              <Ionicons
                name={dirIcon('chevron-forward')}
                size={22}
                color={tokens.colors.text.primary}
              />
            </DayNavBlurButton>
          </View>
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>{i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s4')}</Text>
            <Text style={styles.emptyBody}>{i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s5')}</Text>
          </View>
        </SafeAreaView>
      </ScreenChrome>
    );
  }


  const singleTradePct = congressTrade
    ? resolveCongressSinceTradePct({
        vendorPriceChangePct: congressTrade.price_change_pct,
        openOnTransactionDate: congressOpenQuery.data ?? null,
        currentPrice,
      })
    : (() => {
        const pct = calcSinceTradePct(insiderTrade?.price, currentPrice);
        return pct == null ? null : pct * 100;
      })();
  const sinceTradePct = positionTotalPct ?? singleTradePct;
  const sinceTradeText = formatReturnPct(sinceTradePct);
  const sinceTradeTone = returnTone(sinceTradePct);
  const sinceTradeColor =
    sinceTradeTone === 'positive'
      ? tokens.colors.primary.main
      : sinceTradeTone === 'negative'
        ? tokens.colors.text.danger
        : tokens.colors.text.secondary;

  const amountRange = congressTrade
    ? formatDisclosedAmountRange(congressTrade.amount_label)
    : null;
  const insiderValueInput = {
    shares: insiderTrade?.shares,
    price: insiderTrade?.price,
    value: insiderTrade?.value,
  };

  const otherCongressTrades = (congressHistoryQuery.data ?? []).filter(
    (t) => t.id !== trade.id
  );
  const otherInsiderTrades = (insiderHistoryQuery.data ?? []).filter(
    (t) => t.id !== trade.id
  );
  const historyLoading = isCongress
    ? congressHistoryQuery.isLoading
    : insiderHistoryQuery.isLoading;
  const historyQuery = isCongress ? congressHistoryQuery : insiderHistoryQuery;
  const historyCount = isCongress
    ? otherCongressTrades.length
    : otherInsiderTrades.length;
  const activitySubtitle = tradeActivitySubtitleParts(personName, ticker);

  return (
    <ScreenChrome rtl>
      <SafeAreaView style={[darkPoolTransparentFill, darkPoolRtlContent]} edges={['top']}>
        <View style={styles.topBar}>
          <DayNavBlurButton
            onPress={() => navigation.goBack()}
            glassIntensity="subtle"
            size={HEADER_BACK_BTN_SIZE}
            accessibilityLabel={i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s3')}
          >
            <Ionicons
              name={dirIcon('chevron-forward')}
              size={22}
              color={tokens.colors.text.primary}
            />
          </DayNavBlurButton>
          <Text style={styles.topBarTitle} numberOfLines={1} accessibilityRole="header">{i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s6')}</Text>
          <DayNavBlurButton
            onPress={openHonesty}
            glassIntensity="subtle"
            size={HEADER_BACK_BTN_SIZE}
            accessibilityLabel={TRADE_DETAIL_HONESTY_A11Y}
          >
            <Ionicons
              name="help-circle-outline"
              size={18}
              color={tokens.colors.text.secondary}
            />
          </DayNavBlurButton>
        </View>

        <ScrollView
          style={darkPoolTransparentFill}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.card, tradeHeroGlassFrameStyle(tokens)]}>
            <UICard {...TRADE_HERO_UICARD} style={tradeHeroInnerCardStyle(tokens)} contentContainerStyle={styles.heroPad}>
            <View style={heroStyles.heroBody}>
              <View style={heroStyles.headerRow}>
                <Pressable
                  onPress={openPerson}
                  style={heroStyles.avatarHit}
                  accessibilityRole="button"
                  accessibilityLabel={i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s7', { v0: personName })}
                >
                  <InsiderAvatar
                    name={personName}
                    logoUrl={personImage}
                    size={FEED_AVATAR_SIZE}
                  />
                </Pressable>
                <View style={heroStyles.textCol}>
                  <Pressable
                    onPress={openPerson}
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s7', { v0: personName })}
                  >
                    <Text
                      style={heroStyles.personName}
                      numberOfLines={2}
                      ellipsizeMode="tail"
                    >
                      {personName}
                    </Text>
                    {personHint ? (
                      <Text
                        style={[
                          heroStyles.personHint,
                          !isCongress ? heroStyles.personHintLtr : null,
                        ]}
                        numberOfLines={1}
                      >
                        {personHint}
                      </Text>
                    ) : null}
                  </Pressable>
                  <Text
                    style={[
                      heroStyles.action,
                      personHint ? null : heroStyles.actionAfterName,
                    ]}
                    accessibilityLabel={summary.sentence}
                  >
                    <Text style={[heroStyles.actionVerb, { color: toneColor }]}>
                      {summary.verb}
                    </Text>
                    {summary.primaryRender ? (
                      <Text style={heroStyles.actionRest}> {summary.primaryRender}</Text>
                    ) : null}
                  </Text>
                  {summary.metaRender ? (
                    <Text style={heroStyles.actionMeta}>{summary.metaRender}</Text>
                  ) : null}
                </View>
              </View>

              <Pressable
                onPress={openTicker}
                accessibilityRole="button"
                accessibilityLabel={i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s8', { v0: ticker })}
              >
                <DarkPoolNestedQuoteCard
                  ticker={ticker}
                  priceText={priceText}
                  changeText={sinceTradeText}
                  changeColor={sinceTradeColor}
                  changeTone={sinceTradeText ? sinceTradeTone : undefined}
                  loading={
                    (quoteQuery.isLoading && !priceText) ||
                    (isCongress && congressOpenQuery.isLoading && !sinceTradeText)
                  }
                  missingText={
                    !quoteQuery.isLoading && !priceText ? DARK_POOL_UNAVAILABLE : null
                  }
                />
              </Pressable>
            </View>
          </UICard>
          </View>

          <View style={styles.section}>
            <DarkPoolSectionHeader variant="group" title={i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s9')} />
            <UICard
                variant="soft"
                glassIntensity="light"
                padding="none"
                contentContainerStyle={styles.rowsCard}
              >
              {buildTradeDetailFieldRows({
                isCongress,
                tickerSym,
                amountRange,
                shares: formatInsiderShares(insiderTrade?.shares),
                price: formatInsiderPrice(insiderTrade?.price),
                value: formatInsiderValue(insiderValueInput),
                valueLabel: insiderValueFieldLabel(insiderValueInput),
                traded: formatTradeDate(trade.transaction_date),
                filed: formatTradeDate(trade.filed_at),
              }).map((row, i, all) => (
                <DetailRow
                  key={row.label}
                  label={row.label}
                  value={row.value}
                  icon={row.icon}
                  ltr={row.ltr}
                  last={i === all.length - 1}
                />
              ))}
            </UICard>
          </View>

          {historyQuery.isError ? (
            <ErrorState compact onRetry={() => void historyQuery.refetch()} />
          ) : null}
          {historyLoading || historyCount > 0 ? (
            <View style={styles.historySection}>
              <DarkPoolSectionHeader
                variant="group"
                title={i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s10')}
                subtitleA11y={activitySubtitle.sentence}
                subtitle={
                  <>
                    {activitySubtitle.lead}
                    <Text style={styles.subtitleName}>{activitySubtitle.name}</Text>
                    {activitySubtitle.mid}
                    {activitySubtitle.tickerIsolated}
                  </>
                }
              />
              {historyLoading ? (
                // אותו כרטיס שורות — 3 שורות שלד (נקודה · פעולה · תאריך | סכום)
                <UICard variant="soft" glassIntensity="light" padding="none" contentContainerStyle={styles.rowsCard}>
                  {[0, 1, 2].map((i) => (
                    <HistoryRowSkeleton key={i} last={i === 2} />
                  ))}
                </UICard>
              ) : (
                <UICard
                variant="soft"
                glassIntensity="light"
                padding="none"
                contentContainerStyle={styles.rowsCard}
              >
                  {otherCongressTrades.map((t, i) => (
                    <CongressHistoryRow
                      key={t.id}
                      trade={t}
                      last={i === otherCongressTrades.length - 1}
                    />
                  ))}
                  {otherInsiderTrades.map((t, i) => (
                    <InsiderHistoryRow
                      key={t.id}
                      trade={t}
                      last={i === otherInsiderTrades.length - 1}
                    />
                  ))}
                </UICard>
              )}
            </View>
          ) : null}

          <QuiverAttribution />
          <InvestmentDisclaimer />
        </ScrollView>
      </SafeAreaView>
      <HelpSheet
        visible={helpOpen}
        onClose={() => setHelpOpen(false)}
        title={isCongress ? CONGRESS_TRADE_HONESTY_TITLE : INSIDER_TRADE_HONESTY_TITLE}
        body={isCongress ? CONGRESS_TRADE_HONESTY_BODY : INSIDER_TRADE_HONESTY_BODY}
        gotItLabel={TRADE_DETAIL_HONESTY_GOT_IT}
      />
    </ScreenChrome>
  );
}

/* -------------------------------------------------------------------------- */

const DETAIL_FIELD_ICONS: Record<TradeDetailFieldIcon, LucideIcon> = {
  ticker: CandlestickChart,
  amount: Banknote,
  shares: Hash,
  price: CircleDollarSign,
  value: Wallet,
  traded: CalendarCheck,
  filed: Eye,
};

function DetailRow({
  label,
  value,
  icon,
  ltr = false,
  last = false,
}: {
  label: string;
  value: string | null | undefined;
  icon: TradeDetailFieldIcon;
  ltr?: boolean;
  last?: boolean;
}) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => rowStyles(tokens), [tokens]);
  const text = orUnavailable(value);
  const missing = text === DARK_POOL_UNAVAILABLE;
  const Icon = DETAIL_FIELD_ICONS[icon];

  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.labelCluster}>
        <Icon size={20} color={tokens.colors.text.primary} strokeWidth={2} />
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text
        style={[styles.value, ltr && !missing ? styles.valueLtr : null]}
        numberOfLines={2}
        ellipsizeMode="tail"
      >
        {ltr && !missing ? toDataIsland(text) : text}
      </Text>
    </View>
  );
}

function CongressHistoryRow({
  trade,
  last,
}: {
  trade: CongressFeedTrade;
  last: boolean;
}) {
  const tokens = useDesignTokens();
  const side = getFeedTradeSide(trade.transaction_type);
  return (
    <HistoryRow
      last={last}
      verb={getFeedTradeVerb(side)}
      color={side === 'buy' ? tokens.colors.primary.main : tokens.colors.text.danger}
      date={formatTradeDate(trade.transaction_date)}
      amount={formatDisclosedAmountRange(trade.amount_label)}
    />
  );
}

function InsiderHistoryRow({ trade, last }: { trade: InsiderBuyRow; last: boolean }) {
  const tokens = useDesignTokens();
  const meaning = describeInsiderCode(trade.transaction_type);
  const color =
    meaning.tone === 'buy'
      ? tokens.colors.primary.main
      : meaning.tone === 'sell'
        ? tokens.colors.text.danger
        : tokens.colors.text.secondary;
  const shares = formatInsiderShares(trade.shares);
  const value = formatInsiderValue({
    shares: trade.shares,
    price: trade.price,
    value: trade.value,
  });

  return (
    <HistoryRow
      last={last}
      verb={
        meaning.code === 'P' || (meaning.tone === 'buy' && !meaning.code)
          ? i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s11')
          : meaning.code === 'S'
            ? i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s12')
            : meaning.label
      }
      color={color}
      date={formatTradeDate(trade.transaction_date)}
      amount={value ?? (shares ? i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s13', { v0: shares }) : null)}
      amountIsData={Boolean(value)}
    />
  );
}

/** שורת היסטוריה בטעינה — אותם מידות כמו HistoryRow */
function HistoryRowSkeleton({ last }: { last: boolean }) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => rowStyles(tokens), [tokens]);
  return (
    <View style={[styles.row, last && styles.rowLast]} pointerEvents="none">
      <View style={styles.historyStart}>
        <SkeletonBox width={8} height={8} borderRadius={4} />
        <SkeletonLine lineHeight={DARK_POOL_TYPE.cardBody.lineHeight} width={44} box={14} />
        <SkeletonLine lineHeight={DARK_POOL_TYPE.cardBody.lineHeight} width={64} box={12} />
      </View>
      <SkeletonLine lineHeight={DARK_POOL_TYPE.cardBody.lineHeight} width={88} box={13} />
    </View>
  );
}

function HistoryRow({
  last,
  verb,
  color,
  date,
  amount,
  amountIsData = true,
}: {
  last: boolean;
  verb: string;
  color: string;
  date: string | null;
  amount: string | null;
  amountIsData?: boolean;
}) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => rowStyles(tokens), [tokens]);

  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.historyStart}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={[styles.historyVerb, { color }]} numberOfLines={1}>
          {verb}
        </Text>
        <Text style={styles.historyDate} numberOfLines={1}>
          {date ? toDataIsland(date) : DARK_POOL_UNAVAILABLE}
        </Text>
      </View>
      <Text
        style={[styles.historyAmount, amountIsData ? styles.historyAmountData : null]}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {amount
          ? amountIsData
            ? toDataIsland(amount)
            : amount
          : DARK_POOL_UNAVAILABLE}
      </Text>
    </View>
  );
}

/* -------------------------------------------------------------------------- */

function rowStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    row: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_LAYOUT.cardTitleToBodyGap,
      paddingVertical: APP_LAYOUT.cardTitleToBodyGap,
      borderBottomWidth: 1,
      borderBottomColor: tokens.colors.border.divider,
    },
    rowLast: { borderBottomWidth: 0 },
    labelCluster: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flexShrink: 1,
      minWidth: 0,
    },
    label: {
      ...darkPoolPhysicalRightText,
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.cardBody.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
      color: tokens.colors.text.primary,
      flexShrink: 0,
    },
    value: {
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.cardBody.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardBody.fontWeight,
      color: tokens.colors.text.secondary,
      flexShrink: 1,
      minWidth: 0,
      textAlign: 'left',
    },
    valueLtr: {
      writingDirection: 'ltr',
      fontVariant: ['tabular-nums'],
    },
    historyStart: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_LAYOUT.stackGapSmall,
      flexShrink: 1,
      minWidth: 0,
    },
    dot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
    historyVerb: {
      ...darkPoolPhysicalRightText,
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.cardBody.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
      flexShrink: 1,
      minWidth: 0,
    },
    historyDate: {
      fontSize: DARK_POOL_TYPE.cardSubtitle.fontSize,
      lineHeight: DARK_POOL_TYPE.cardSubtitle.lineHeight,
      fontWeight: DARK_POOL_TYPE.caption.fontWeight,
      color: tokens.colors.text.secondary,
      fontVariant: ['tabular-nums'],
      writingDirection: 'ltr',
      flexShrink: 0,
    },
    historyAmount: {
      ...darkPoolPhysicalRightText,
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.cardBody.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
      color: tokens.colors.text.primary,
      flexShrink: 0,
    },
    historyAmountData: {
      fontVariant: ['tabular-nums'],
      writingDirection: 'ltr',
    },
  });
}

function createStyles(
  tokens: ReturnType<typeof useDesignTokens>,
  bottomPadding: number
) {
  return StyleSheet.create({
    topBar: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: tokens.layout.screenPadding,
      paddingTop: 4,
    },
    topBarTitle: {
      flex: 1,
      fontSize: DARK_POOL_TYPE.screenTitle.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.screenTitle.lineHeight,
      fontWeight: DARK_POOL_TYPE.screenTitle.fontWeight,
      letterSpacing: DARK_POOL_TYPE.screenTitle.letterSpacing,
      color: tokens.colors.text.primary,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
    },
    scrollContent: {
      direction: UI_DIR,
      paddingHorizontal: tokens.layout.screenPadding,
      paddingTop: APP_LAYOUT.componentGap + 12,
      paddingBottom: bottomPadding + 32,
    },
    center: {
      direction: UI_DIR,
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    card: {
      marginBottom: APP_LAYOUT.sectionGap,
    },
    heroPad: {
      paddingHorizontal: FEED_RHYTHM.cardPadH,
      paddingVertical: FEED_RHYTHM.cardPadV,
    },
    rowsCard: {
      paddingHorizontal: APP_LAYOUT.cardPadding,
      paddingVertical: 4,
    },
    section: {
      marginBottom: APP_LAYOUT.sectionGap,
    },
    historySection: {
      marginTop: 0,
      marginBottom: APP_LAYOUT.sectionGap,
    },
    subtitleName: {
      ...ltrNameText,
      fontSize: DARK_POOL_TYPE.sectionSubtitle.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.sectionSubtitle.lineHeight,
      fontWeight: DARK_POOL_TYPE.sectionSubtitle.fontWeight,
    },
    priceRow: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: APP_LAYOUT.cardTitleToBodyGap,
    },
    priceStart: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
      flexBasis: 0,
      minWidth: 0,
    },
    priceTexts: { gap: APP_LAYOUT.cardTitleToSubtitleGap, minWidth: 0, flexShrink: 1 },
    priceTicker: {
      fontSize: DARK_POOL_TYPE.cardTitle.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.cardTitle.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
      color: tokens.colors.text.primary,
      writingDirection: 'ltr',
      letterSpacing: 0.2,
    },
    priceCaption: {
      ...darkPoolPhysicalRightText,
      fontSize: DARK_POOL_TYPE.caption.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.caption.lineHeight,
      fontWeight: DARK_POOL_TYPE.caption.fontWeight,
      color: tokens.colors.text.secondary,
    },
    priceEnd: {
      alignItems: 'stretch',
      justifyContent: 'center',
      minWidth: 104,
      flexGrow: 0,
      flexShrink: 0,
    },
    priceValue: {
      ...darkPoolPhysicalRightText,
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      lineHeight: DARK_POOL_TYPE.cardBody.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
      color: tokens.colors.text.primary,
      fontVariant: ['tabular-nums'],
    },
    priceMissing: {
      ...darkPoolPhysicalRightText,
      fontSize: DARK_POOL_TYPE.caption.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.caption.lineHeight,
      fontWeight: DARK_POOL_TYPE.caption.fontWeight,
      color: tokens.colors.text.secondary,
    },
    historyLoading: {
      paddingVertical: 12,
      alignItems: 'center',
    },
    emptyTitle: {
      ...darkPoolSectionTitleStyle,
      color: tokens.colors.text.primary,
    },
    emptyBody: {
      ...darkPoolPhysicalRightText,
      marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
      fontSize: DARK_POOL_TYPE.cardSubtitle.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.cardSubtitle.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardSubtitle.fontWeight,
      color: tokens.colors.text.secondary,
    },
  });
}
