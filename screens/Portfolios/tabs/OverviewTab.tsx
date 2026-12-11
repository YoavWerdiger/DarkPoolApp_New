import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { formatChartPointDate } from '../../../utils/format/date';
import { getJournalSnapshot, saveJournalSnapshot } from '../../../services/portfolios/journalSnapshotCache';
import { ROOT_DIR, UI_DIR } from '../../../lib/i18n/direction';
import { DarkPoolWatermark } from '../../../components/ui/DarkPoolWatermark';
import i18n from '../../../lib/i18n';
import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import type {
  Portfolio,
  PortfolioSummary,
  PortfolioHolding,
  DistributionGroupBy,
  PerformancePeriod,
  Trade,
} from '../portfolioTypes';
import { buildDistribution } from '../../../services/portfolios/portfolioAggregator';
import { toLocalDateKey } from '../../../utils/dateKeys';
import { DistributionDonut } from '../components/DistributionDonut';
import { DISTRIBUTION_GROUP_BY_OPTIONS } from '../portfolioConstants';
import {
  JournalDashboardSkeleton,
  JournalDistributionBodySkeleton,
  JournalHeroChartSkeleton,
  JournalHeroDeltaSkeleton,
  JournalHeroValueSkeleton,
} from '../components/JournalSkeleton';
import { PortfolioValueChart } from '../components/PortfolioValueChart';
import { formatCurrency, formatPercent, gainColor } from '../utils/format';
import {
  getValueHistory,
  buildHistoricalPortfolioSeries,
  buildHistoricalPortfolioSeriesFromSnapshots,
  buildJournalSeriesFromTrades,
  computePortfolioAnalytics,
  expandingSharpeSeries,
  clearHistoricalSeriesCache,
  getQuotes,
} from '../../../services/portfolios';
import type { PortfolioAnalyticsResult } from '../../../services/portfolios';
import { loadTrades } from '../../../services/portfolios/portfolioTradeDerive';
import UICard from '../../../components/ui/UICard';
import { amberAlpha } from '../../../components/ui/designTokensStatic';
import { DayDividerPill, SlidingPillGroup } from '../../../components/ui/DayDividerPill';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import {
  JOURNAL_LAYOUT,
  JOURNAL_TYPE,
  journalCardMetricLabelStyle,
  journalCardMetricValueSecondaryStyle,
  journalCardTitleStyle,
  journalPhysicalRightText,
  journalSectionTitleStyle,
} from '../../Journal/journalLayout';
import {
  computeChartPeriodReturn,
  filterChartSeriesByPeriod,
} from '../../DarkPool/utils/profileChartSeries';
import {
  CHANGE_DOT_SIZE,
  changeToneColor,
  changeToneFromSigned,
  formatSignedChangePct,
} from '../../../components/ui/ChangeDot';
import { formatCongressDeltaUsd } from '../../DarkPool/utils/investorHoldings';
import { toDataIsland } from '../../DarkPool/utils/bidi';
import { AnimatedNumber } from '../../../components/ui/AnimatedNumber';
import { APP_LAYOUT } from '../../../components/ui/appLayout';
import { appendOpenPositionSession, appendWeightedIntraday, buildJournalIntraday } from '../../DarkPool/utils/sessionSnapshots';
import { fetchIntradayCloses, intradaySpecForPeriod } from '../../DarkPool/utils/congressBasketPrices';
import { MotionNumber } from '../../../components/ui/MotionNumber';
import {
  JournalOpenPositionsCard,
  JournalRecentTradesCard,
  JournalStatsCard,
} from '../components/JournalDashboard';
import Animated, { FadeIn, useSharedValue } from 'react-native-reanimated';
import { useScreenActiveRef } from '../../../hooks/useScreenActiveRef';

/** גובה הגרף — כמו בתיק האינסיידרים */
const HERO_CHART_HEIGHT = 220;

interface Props {
  portfolio: Portfolio;
  summary: PortfolioSummary | null;
  holdings: PortfolioHolding[];
  avatarUrl?: string | null;
  userInitial?: string;
  /** מפתח שמשתנה בכל פעם שנסגרת פוזיציה — מאלץ רענון גרף */
  chartRefreshKey?: number;
  /** עדכון header חי: שווי + שינוי יומי מפוזיציות פתוחות */
  onLiveSummaryUpdate?: (patch: Partial<PortfolioSummary>) => void;
  /** לחיצה על פוזיציה פתוחה → טאב הפוזיציות */
  onOpenPosition?: (symbol: string) => void;
}

const GROUP_BY_OPTIONS = DISTRIBUTION_GROUP_BY_OPTIONS;
/** תוכן שמחליף שלד — נכנס בדהייה קצרה במקום להופיע בבת אחת */
const CONTENT_FADE = FadeIn.duration(220);

interface TradeStats {
  totalPnl: number;
  winRate: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  count: number;
  /** סכום רווחים חיוביים מעסקאות סגורות */
  grossWin: number;
  /** סכום הפסדים בערך מוחלט */
  grossLossAbs: number;
}

type LiveQuote = { price: number; previousClose: number | null };

/** תווית הטווח שנבחר בגרף — לתשואה / ירידה מקסימלית */
const PERIOD_LABEL_HE: Record<string, string> = {
  '1D': i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s5'),
  '1W': i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s6'),
  '1M': i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s7'),
  '3M': i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s8'),
  YTD: i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s9'),
  '1Y': i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s10'),
  '5Y': i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s11'),
  All: i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s12'),
};

export default function OverviewTab({
  portfolio,
  summary,
  holdings,
  avatarUrl,
  userInitial,
  chartRefreshKey,
  onLiveSummaryUpdate,
  onOpenPosition,
}: Props) {
  const tokens = useDesignTokens();
  const [groupBy, setGroupBy] = useState<DistributionGroupBy>('symbol');
  const [period, setPeriod] = useState<PerformancePeriod>('3M');
  /** נקודה בגרירה על הגרף — הסכום בכותרת מתעדכן אליה (כמו באינסיידרים) */
  const [scrubPoint, setScrubPoint] = useState<{ date: string; value: number } | null>(null);
  // ערך הגרירה ב-UI thread — למספר המתגלגל (כמו בפרופיל אינסיידר)
  const scrubValueSV = useSharedValue(0);
  const scrubActiveSV = useSharedValue(0);
  // המצב האחרון של התיק (גרף + עסקאות) — מוצג מיד; הרשת מרעננת ברקע
  const snap = useMemo(() => getJournalSnapshot(portfolio.id), []); // eslint-disable-line react-hooks/exhaustive-deps
  /** סדרת שווי לגרף + מדדי ביצוע */
  const [chartSeries, setChartSeries] = useState<
    { date: string; value: number; external_flow: number }[]
  >(() => (snap?.chartSeries ?? []).map((p) => ({ ...p, external_flow: p.external_flow ?? 0 })));
  const [sessionSeries, setSessionSeries] = useState<
    { date: string; value: number; external_flow: number }[] | null
  >(null);
  const [chartLoading, setChartLoading] = useState(true);
  const [tradeStats, setTradeStats] = useState<TradeStats>({
    totalPnl: 0,
    winRate: null,
    avgWin: null,
    avgLoss: null,
    count: 0,
    grossWin: 0,
    grossLossAbs: 0,
  });
  /** פוזיציות פתוחות — למחשב ערך תיק חי */
  const [openTrades, setOpenTrades] = useState<Trade[]>(snap?.openTrades ?? []);
  const [closedTrades, setClosedTrades] = useState<Trade[]>(snap?.closedTrades ?? []);
  /** עד שהעסקאות נטענו — שלד לפוזיציות / עסקאות אחרונות / סטטיסטיקה (אחרת הם קופצים פנימה מאוחר) */
  const [tradesLoaded, setTradesLoaded] = useState(!!snap?.closedTrades);
  /** מחירים חיים + previous_close עבור סימבולי הפוזיציות הפתוחות */
  const [openTradeQuotes, setOpenTradeQuotes] = useState<Map<string, LiveQuote>>(new Map());

  useEffect(() => {
    let cancel = false;
    setChartLoading(true);
    if (chartRefreshKey) {
      clearHistoricalSeriesCache(portfolio.id);
    }
    const load = async () => {
      try {
        // Manual journal: rebuilt from its trades and deposits — every holding counts from its own entry
        // date (snapshots start only when first written, so back-dated holdings were missing)
        if (portfolio.source !== 'colmex_pro') {
          const journal = await buildJournalSeriesFromTrades(portfolio.id, 365);
          if (cancel) return;
          if (journal.length >= 2) {
            setChartSeries(journal);
            return;
          }
        }
        // Colmex (broker sync): snapshots + unrealized, long history
        const rangeDays = portfolio.source === 'colmex_pro' ? 2000 : 365;
        const snapshots = await buildHistoricalPortfolioSeriesFromSnapshots(portfolio.id, rangeDays);
        if (cancel) return;
        if (snapshots.length >= 1) {
          setChartSeries(snapshots);
          return;
        }
        // Fallback ליומנים ידניים בלבד — Colmex נשען על snapshots/trades אחרי sync
        if (portfolio.source === 'colmex_pro') {
          setChartSeries([]);
          return;
        }
        const series = await buildHistoricalPortfolioSeries(portfolio.id, 365);
        if (!cancel) setChartSeries(series);
      } catch {
        if (cancel || portfolio.source === 'colmex_pro') {
          if (!cancel) setChartSeries([]);
          return;
        }
        try {
          const hist = await getValueHistory(portfolio.id, 365);
          const series = hist.length >= 2
            ? hist.map((p) => ({ date: p.date, value: p.total_value, external_flow: 0 }))
            : [];
          if (!cancel) setChartSeries(series);
        } catch {
          if (!cancel) setChartSeries([]);
        }
      } finally {
        if (!cancel) setChartLoading(false);
      }
    };
    void load();
    return () => { cancel = true; };
  }, [portfolio.id, portfolio.source, chartRefreshKey]);

  useEffect(() => {
    // the manual journal's line is the invested part (open_value) — rebuilt exactly from its trades
    const manualJournal =
      portfolio.source !== 'colmex_pro' &&
      (chartSeries[chartSeries.length - 1] as { open_value?: number } | undefined)?.open_value != null;
    const spanDays = period === '1M' ? 32 : period === '1W' ? 8 : 2;
    const windowStart = Date.now() - spanDays * 86400000;
    const tsOf = (d?: string | null) => (d ? Date.parse(d.length <= 10 ? `${d}T00:00:00` : d) : NaN);
    const inWindow = manualJournal
      ? [...openTrades, ...closedTrades.filter((t) => tsOf(t.exit_date) >= windowStart)]
      : openTrades;
    if (!chartSeries.length || !inWindow.length) {
      setSessionSeries(null);
      return;
    }
    let cancel = false;
    const symbols = Array.from(new Set(inWindow.map((t) => t.symbol.toUpperCase()))).slice(0, 20);
    // סנאפשוטים לפי הטווח: 1D — 5 דק׳, 1W — 2 דק׳, 1M — 15 דק׳
    const spec = intradaySpecForPeriod(period);
    void (async () => {
      const hourly = await fetchIntradayCloses(symbols, spec);
      if (cancel) return;
      if (manualJournal) {
        // real quantities × the price at each snapshot, only while each position was actually held
        const all = [...openTrades, ...closedTrades];
        const next = buildJournalIntraday(
          chartSeries,
          all
            .filter((t) => Number.isFinite(tsOf(t.entry_date)))
            .map((t) => ({
              symbol: t.symbol,
              direction: t.direction,
              entryTs: tsOf(t.entry_date),
              exitTs: String(t.status).toUpperCase() === 'CLOSED' && t.exit_date ? tsOf(t.exit_date) : null,
              entryPrice: Number(t.entry_price),
              quantity: Number(t.quantity),
              leverage: t.leverage ?? 1,
              realized: Number(t.profit_loss ?? 0),
            })),
          hourly,
          (ms) => toLocalDateKey(new Date(ms)),
        );
        setSessionSeries(next.length > chartSeries.length ? next : null);
        return;
      }
      if (spec.range !== '1d') {
        // כמה ימים: מסלול משוקלל לפי הפוזיציות הפתוחות + מזומן, משורשר לנקודה היומית של כל יום
        const stamps = Array.from(new Set(Object.values(hourly).flat().map((b) => b.date))).sort();
        const cash = Number(portfolio.available_cash ?? 0);
        const legs = openTrades.map((t) => {
          const bars = hourly[t.symbol.toUpperCase()] ?? [];
          const lev = t.leverage ?? 1;
          return {
            weight: Math.abs(t.entry_price * t.quantity * lev),
            // שורט — תנועה הפוכה
            bars: t.direction === 'short' ? bars.map((b) => ({ date: b.date, close: 1 / b.close })) : bars,
          };
        });
        // The manual journal's line is the invested part only — no cash leg there
        const investedOnly = (chartSeries[chartSeries.length - 1] as { open_value?: number } | undefined)?.open_value != null;
        if (!investedOnly && cash > 0 && stamps.length) legs.push({ weight: cash, bars: stamps.map((d) => ({ date: d, close: 1 })) });
        const next = appendWeightedIntraday(chartSeries, legs);
        setSessionSeries(next.length > chartSeries.length ? next : null);
        return;
      }
      const next = appendOpenPositionSession(
        chartSeries,
        openTrades.map((t) => ({
          symbol: t.symbol,
          direction: t.direction,
          entryPrice: t.entry_price,
          quantity: t.quantity,
          leverage: t.leverage ?? null,
          previousClose: openTradeQuotes.get(t.symbol)?.previousClose ?? null,
        })),
        hourly
      );
      setSessionSeries(next.length > chartSeries.length ? next : null);
    })();
    return () => {
      cancel = true;
    };
  }, [chartSeries, openTrades, closedTrades, openTradeQuotes, period, portfolio.available_cash, portfolio.source]);

  const screenActiveRef = useScreenActiveRef();
  // טוען סטטיסטיקות מסחר (סגורות) + פוזיציות פתוחות (לחישוב ערך תיק חי)
  // chartRefreshKey מאלץ רענון גם אחרי סגירת פוזיציה
  useEffect(() => {
    let cancel = false;
    let priceInterval: ReturnType<typeof setInterval> | null = null;

    const load = async () => {
      try {
        const [closed, open] = await Promise.all([
          loadTrades(portfolio.id, 'CLOSED'),
          loadTrades(portfolio.id, 'OPEN'),
        ]);
        if (cancel) return;
        setClosedTrades(closed);

        const withPnl = closed.filter((t) => t.profit_loss != null);
        if (withPnl.length > 0) {
          const totalPnl = withPnl.reduce((s, t) => s + (t.profit_loss ?? 0), 0);
          const wins = withPnl.filter((t) => (t.profit_loss ?? 0) > 0);
          const losses = withPnl.filter((t) => (t.profit_loss ?? 0) < 0);
          const grossWin = wins.reduce((s, t) => s + (t.profit_loss ?? 0), 0);
          const grossLossAbs = Math.abs(losses.reduce((s, t) => s + (t.profit_loss ?? 0), 0));
          setTradeStats({
            totalPnl,
            winRate: (wins.length / withPnl.length) * 100,
            avgWin: wins.length > 0 ? grossWin / wins.length : null,
            avgLoss: losses.length > 0 ? -grossLossAbs / losses.length : null,
            count: withPnl.length,
            grossWin,
            grossLossAbs,
          });
        } else {
          setTradeStats({
            totalPnl: 0,
            winRate: null,
            avgWin: null,
            avgLoss: null,
            count: 0,
            grossWin: 0,
            grossLossAbs: 0,
          });
        }

        setOpenTrades(open);
        setTradesLoaded(true);
        saveJournalSnapshot(portfolio.id, { closedTrades: closed, openTrades: open });
        if (open.length > 0) {
          const symbols = [...new Set(open.map((t) => t.symbol))];
          const fetchPrices = () => {
            if (!screenActiveRef.current) return;
            void getQuotes(symbols).then((quotesMap) => {
              if (cancel) return;
              const next = new Map<string, LiveQuote>();
              for (const [sym, q] of quotesMap) {
                if (q.price > 0) {
                  next.set(sym, {
                    price: q.price,
                    previousClose:
                      q.previous_close != null && q.previous_close > 0
                        ? q.previous_close
                        : null,
                  });
                }
              }
              setOpenTradeQuotes(next);
            });
          };
          fetchPrices();
          priceInterval = setInterval(fetchPrices, 30_000);
        } else {
          setOpenTradeQuotes(new Map());
        }
      } catch (err) {
        console.error('OverviewTab loadTrades:', err);
        if (!cancel) setTradesLoaded(true);
      }
    };

    void load();
    return () => {
      cancel = true;
      if (priceInterval) clearInterval(priceInterval);
    };
  }, [portfolio.id, portfolio.source, chartRefreshKey]);

  const isColmex = portfolio.source === 'colmex_pro';

  /** holdings סינתטיים מפוזיציות פתוחות + quotes (גם ל-Colmex וגם לחישוב movers) */
  const openTradeHoldings = useMemo((): PortfolioHolding[] => {
    if (openTrades.length === 0) return [];
    const todayStr = toLocalDateKey(new Date());
    return openTrades.map((t) => {
      const q = openTradeQuotes.get(t.symbol);
      const livePrice = q?.price ?? t.entry_price;
      const prevClose = q?.previousClose ?? null;
      const invested = t.entry_price * t.quantity;
      const lev = t.leverage ?? 1;
      const openedToday = t.entry_date.slice(0, 10) >= todayStr;
      const unrealized =
        t.direction === 'long'
          ? (livePrice - t.entry_price) * t.quantity * lev
          : (t.entry_price - livePrice) * t.quantity * lev;
      // קודם previous_close; "נפתח היום" רק בלי prevClose (מונע -64% מזויף כש-entry_date=היום בטעות)
      let dailyGain = 0;
      let dailyGainPct = 0;
      if (prevClose != null) {
        dailyGain =
          t.direction === 'long'
            ? (livePrice - prevClose) * t.quantity * lev
            : (prevClose - livePrice) * t.quantity * lev;
        dailyGainPct =
          prevClose > 0
            ? ((livePrice - prevClose) / prevClose) * 100 * (t.direction === 'short' ? -1 : 1)
            : 0;
      } else if (openedToday) {
        dailyGain = unrealized;
        dailyGainPct = invested > 0 ? (unrealized / invested) * 100 : 0;
      }
      return {
        symbol: t.symbol,
        asset_type: t.asset_type,
        exchange: t.exchange,
        currency: t.currency,
        sector: null,
        quantity: t.quantity,
        avg_price: t.entry_price,
        invested,
        last_price: livePrice,
        previous_close: prevClose != null ? prevClose : openedToday ? t.entry_price : null,
        value: livePrice * t.quantity,
        unrealized_gain: unrealized,
        unrealized_gain_pct: invested > 0 ? (unrealized / invested) * 100 : 0,
        daily_gain: dailyGain,
        daily_gain_pct: dailyGainPct,
        realized_gain: 0,
        total_gain: unrealized,
        total_gain_pct: invested > 0 ? (unrealized / invested) * 100 : 0,
        total_dividends: 0,
        annualized_yield: 0,
        allocation: 0,
        is_closed: false,
      };
    });
  }, [openTrades, openTradeQuotes]);

  // פילוח מפוזיציות OPEN (trades) — גם ידני וגם Colmex; fallback ל-holdings מ-TX ישן
  const distribution = useMemo(() => {
    if (openTradeHoldings.length > 0) {
      return buildDistribution(openTradeHoldings, groupBy);
    }
    if (isColmex) return [];
    return buildDistribution(holdings, groupBy);
  }, [isColmex, openTradeHoldings, holdings, groupBy]);

  const distributionTotal = useMemo(
    () => distribution.reduce((sum, s) => sum + s.value, 0),
    [distribution]
  );

  // שווי חי של היום — נוסחה אחידה: cash + open (entry ± unrealized×leverage).
  // Colmex: available_cash מהברוקר; ידני: available_cash / summary.cash.
  const livePortfolioValue = useMemo(() => {
    const cash = Number(portfolio.available_cash ?? summary?.cash ?? 0);

    if (openTrades.length > 0) {
      const openValue = openTrades.reduce((sum, t) => {
        const livePrice = openTradeQuotes.get(t.symbol)?.price ?? t.entry_price;
        const lev = t.leverage ?? 1;
        const entryCost = t.entry_price * t.quantity;
        const unrealized =
          t.direction === 'long'
            ? (livePrice - t.entry_price) * t.quantity * lev
            : (t.entry_price - livePrice) * t.quantity * lev;
        return sum + entryCost + unrealized;
      }, 0);
      const total = cash + openValue;
      return total > 0 ? total : null;
    }

    if (portfolio.available_cash != null || isColmex) {
      return cash > 0 ? cash : null;
    }

    const holdingsValue = holdings
      .filter((h) => !h.is_closed)
      .reduce((s, h) => s + h.value, 0);
    return holdingsValue + cash > 0 ? holdingsValue + cash : null;
  }, [isColmex, portfolio.available_cash, summary?.cash, openTrades, openTradeQuotes, holdings]);

  // שינוי יומי חי מפוזיציות + עדכון header
  const liveDailyGain = useMemo(() => {
    if (openTradeHoldings.length === 0) return null;
    if (!openTradeHoldings.some((h) => h.previous_close != null)) return null;
    return openTradeHoldings.reduce((s, h) => s + h.daily_gain, 0);
  }, [openTradeHoldings]);

  useEffect(() => {
    if (!onLiveSummaryUpdate || livePortfolioValue == null) return;
    const daily = liveDailyGain ?? 0;
    const yesterday = livePortfolioValue - daily;
    onLiveSummaryUpdate({
      total_value: livePortfolioValue,
      value: Math.max(
        0,
        livePortfolioValue - Number(portfolio.available_cash ?? 0)
      ),
      daily_gain: daily,
      daily_gain_pct: yesterday > 0 ? (daily / yesterday) * 100 : 0,
      unrealized_gain: openTradeHoldings.reduce((s, h) => s + h.unrealized_gain, 0),
    });
  }, [
    livePortfolioValue,
    liveDailyGain,
    openTradeHoldings,
    onLiveSummaryUpdate,
    portfolio.available_cash,
  ]);

  // Today's point on the chart. The manual journal's line is the invested part (holdings + realized,
  // no idle cash — see buildJournalSeriesFromTrades), so today = the last point with its open
  // positions re-priced live; other portfolios use the full live value as before.
  const chartLiveValue = useMemo(() => {
    const last = chartSeries[chartSeries.length - 1] as { value: number; open_value?: number } | undefined;
    if (!last || last.open_value == null) return livePortfolioValue;
    const liveOpen = openTrades.reduce((sum, t) => {
      const livePrice = openTradeQuotes.get(t.symbol)?.price ?? t.entry_price;
      const lev = t.leverage ?? 1;
      const unrealized =
        t.direction === 'long'
          ? (livePrice - t.entry_price) * t.quantity * lev
          : (t.entry_price - livePrice) * t.quantity * lev;
      return sum + t.entry_price * t.quantity + unrealized;
    }, 0);
    return last.value - last.open_value + liveOpen;
  }, [chartSeries, openTrades, openTradeQuotes, livePortfolioValue]);

  // אחיד לכל סוגי התיקים: overlay של נקודת היום + fallback ל-2 נקודות (לגרף + מדדים)
  const filteredSeries = useMemo(() => {
    let base = sessionSeries ?? chartSeries;
    if (base.length === 0 && chartLiveValue != null && chartLiveValue > 0) {
      const todayStr = toLocalDateKey(new Date());
      base = [{ date: todayStr, value: chartLiveValue, external_flow: 0 }];
    }
    if (base.length === 0) return [];
    if (chartLiveValue != null && base.length >= 1) {
      const todayStr = toLocalDateKey(new Date());
      const last = base[base.length - 1];
      if (last.date === todayStr) {
        base = [...base.slice(0, -1), { ...last, value: chartLiveValue }];
      } else if (last.date < todayStr) {
        base = [
          ...base,
          { date: todayStr, value: chartLiveValue, external_flow: 0 },
        ];
      }
    }
    // גרף/מדדים דורשים ≥2 נקודות — שכפל ליום קודם אם יש רק אחת
    if (base.length === 1) {
      const only = base[0];
      const d = new Date(`${only.date}T12:00:00`);
      d.setDate(d.getDate() - 1);
      const prev = toLocalDateKey(d);
      base = [
        { date: prev, value: only.value, external_flow: 0 },
        only,
      ];
    }
    return base;
  }, [chartSeries, sessionSeries, chartLiveValue]);

  // מדדים וגרפים קטנים על אותה תקופה כמו בורר התקופה בגרף הגדול
  const periodSeries = useMemo(
    () => filterChartSeriesByPeriod(filteredSeries, period),
    [filteredSeries, period]
  );

  /**
   * רווח + תשואה לתקופה — כמו בפרופיל אינסיידר, אבל בלי לספור הפקדות/משיכות כרווח.
   * כשהסדרה לא אמינה (הפקדה בלי external_flow) — נופלים לרווח/תשואה הכוללים של התיק.
   */
  const periodDelta = useMemo(() => {
    if (periodSeries.length >= 2) {
      const first = periodSeries[0].value;
      const last = periodSeries[periodSeries.length - 1].value;
      const flows = periodSeries
        .slice(1)
        .reduce((sum, p) => sum + (p.external_flow ?? 0), 0);
      const pct = computeChartPeriodReturn(periodSeries);
      if (pct != null && Number.isFinite(last - first - flows)) {
        return { usd: last - first - flows, pct };
      }
    }
    if (summary && Number.isFinite(summary.total_gain_pct)) {
      return { usd: summary.total_gain, pct: summary.total_gain_pct };
    }
    return null;
  }, [periodSeries, summary]);

  const analytics = useMemo((): PortfolioAnalyticsResult | null => {
    if (periodSeries.length < 2) return null;
    return computePortfolioAnalytics(periodSeries);
  }, [periodSeries]);

  const sharpePath = useMemo(
    () => expandingSharpeSeries(periodSeries),
    [periodSeries]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        /** עץ RTL מקומי — App הוא LTR; כאן row (לא row-reverse) כדי לא להפוך פעמיים */
        root: {
          direction: UI_DIR,
        },
        section: {
          marginBottom: JOURNAL_LAYOUT.cardStackGap,
          overflow: 'hidden',
          direction: UI_DIR,
        },
        sectionTitle: {
          ...journalCardTitleStyle,
          color: tokens.colors.text.primary,
          marginBottom: JOURNAL_LAYOUT.cardTitleToBodyGap,
        },
        /** כמו פרופיל אינסיידר: בלוק שווי + גרף בלי כרטיס, ישירות על רקע המסך */
        heroBlock: {
          marginBottom: APP_LAYOUT.sectionGap,
          direction: UI_DIR,
        },
        valueLabel: {
          ...journalSectionTitleStyle,
          color: tokens.colors.text.primary,
        },
        chartWrap: {
          marginTop: APP_LAYOUT.stackGapSmall,
          alignSelf: 'stretch',
        },
        chartWatermark: {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          alignItems: 'center',
          justifyContent: 'center',
        },
        heroNumberWrap: {
          marginTop: APP_LAYOUT.cardMetricLabelToValueGap,
          alignSelf: 'stretch',
        },
        heroValue: {
          direction: ROOT_DIR,
          writingDirection: 'ltr',
          textAlign: 'right',
          marginTop: APP_LAYOUT.cardMetricLabelToValueGap,
          fontSize: JOURNAL_TYPE.cardMetricValue.fontSize,
          lineHeight: JOURNAL_TYPE.cardMetricValue.lineHeight,
          fontWeight: JOURNAL_TYPE.cardMetricValue.fontWeight,
          letterSpacing: JOURNAL_TYPE.cardMetricValue.letterSpacing,
          color: tokens.colors.text.primary,
        },
        deltaRow: {
          marginTop: APP_LAYOUT.titleSubtitleGap,
          marginBottom: APP_LAYOUT.cardTitleToBodyGap,
          // קצה ימין פיזי — alignSelf:flex-end מתהפך לשמאל בתוך עץ RTL
          alignSelf: 'stretch',
          direction: ROOT_DIR,
          flexDirection: 'row',
          justifyContent: 'flex-end',
          alignItems: 'center',
          textAlign: 'right',
          gap: 6,
        },
        deltaFigure: {
          fontSize: JOURNAL_TYPE.cardBody.fontSize,
          lineHeight: JOURNAL_TYPE.cardBody.lineHeight,
          fontWeight: JOURNAL_TYPE.cardTitle.fontWeight,
          writingDirection: 'ltr',
          fontVariant: ['tabular-nums'],
        },
        deltaDot: {
          width: CHANGE_DOT_SIZE,
          height: CHANGE_DOT_SIZE,
          borderRadius: CHANGE_DOT_SIZE / 2,
        },
        tipsBanner: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          backgroundColor: amberAlpha(0.1),
          borderColor: amberAlpha(0.3),
          borderWidth: 0,
          borderRadius: 14,
          marginBottom: 16,
        },
        tipsText: {
          flex: 1,
          fontSize: 13,
          color: tokens.colors.text.warning,
          lineHeight: 18,
          ...journalPhysicalRightText,
        },
        sectionBlock: {
          marginBottom: APP_LAYOUT.sectionGap,
          direction: UI_DIR,
        },
        sectionHeading: {
          ...journalSectionTitleStyle,
          color: tokens.colors.text.primary,
          marginBottom: APP_LAYOUT.sectionHeaderToContent,
        },
        pieCard: {
          overflow: 'hidden',
          direction: UI_DIR,
        },
        groupTabs: { marginBottom: 14 },
        groupChips: {
          direction: UI_DIR,
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'flex-start',
          gap: 6,
          marginBottom: 14,
          width: '100%',
        },
        groupChip: {
          borderRadius: 999,
        },
        donutWrap: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: APP_LAYOUT.componentGap,
        },
        legend: {
          flex: 1,
          gap: APP_LAYOUT.stackGapSmall,
        },
        legendRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        legendDot: {
          width: 10,
          height: 10,
          borderRadius: 5,
        },
        legendLabel: {
          flex: 1,
          fontSize: 12,
          color: tokens.colors.text.primary,
          ...journalPhysicalRightText,
          fontWeight: '600',
        },
        legendPct: {
          fontSize: 12,
          fontWeight: '700',
          color: tokens.colors.text.secondary,
          writingDirection: 'ltr',
          textAlign: 'right',
        },
        totalRow: {
          flexDirection: 'row',
          justifyContent: 'flex-start',
          alignItems: 'center',
          gap: 10,
          marginTop: 12,
          paddingHorizontal: 4,
        },
        totalLabel: {
          fontSize: 13,
          color: tokens.colors.text.tertiary,
          ...journalPhysicalRightText,
        },
        totalValue: {
          fontSize: 15,
          fontWeight: '700',
          color: tokens.colors.text.primary,
          writingDirection: 'ltr',
          textAlign: 'right',
        },
        emptyText: {
          width: '100%',
          alignSelf: 'stretch',
          fontSize: 13,
          color: tokens.colors.text.tertiary,
          ...journalPhysicalRightText,
          paddingVertical: 24,
        },
        cashList: {
          width: '100%',
        },
        cashLine: {
          direction: 'ltr',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          paddingVertical: 12,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: tokens.colors.border.divider,
        },
        cashLineLast: {
          borderBottomWidth: 0,
          paddingBottom: 0,
        },
        cashLabel: {
          ...journalPhysicalRightText,
          flexShrink: 1,
          fontSize: JOURNAL_TYPE.cardSubtitle.fontSize,
          fontWeight: JOURNAL_TYPE.cardSubtitle.fontWeight,
          lineHeight: JOURNAL_TYPE.cardSubtitle.lineHeight,
          color: tokens.colors.text.secondary,
        },
        cashValue: {
          flexShrink: 0,
          direction: 'ltr',
          writingDirection: 'ltr',
          textAlign: 'left',
          fontSize: JOURNAL_TYPE.cardSubtitle.fontSize,
          fontWeight: '600',
          lineHeight: JOURNAL_TYPE.cardSubtitle.lineHeight,
          color: tokens.colors.text.primary,
          fontVariant: ['tabular-nums'],
        },
        metricSection: {
          marginBottom: JOURNAL_LAYOUT.cardStackGap,
        },
        metricSectionLabel: {
          width: '100%',
          alignSelf: 'stretch',
          ...journalPhysicalRightText,
          fontSize: JOURNAL_TYPE.groupLabel.fontSize,
          fontWeight: JOURNAL_TYPE.groupLabel.fontWeight,
          lineHeight: JOURNAL_TYPE.groupLabel.lineHeight,
          color: tokens.colors.text.secondary,
          marginBottom: JOURNAL_LAYOUT.groupLabelToContent,
        },
        metricRow: {
          direction: UI_DIR,
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'stretch',
          gap: JOURNAL_LAYOUT.cardStackGap,
        },
        metricCard: {
          flexBasis: '46%',
          flexGrow: 1,
        },
        // ltr + textAlign:right = ימין פיזי (בעץ rtl ה-right מתהפך לשמאל)
        metricCardInner: {
          direction: 'ltr',
          minHeight: 72,
        },
        metricVisual: {
          display: 'none',
        },
        metricText: {
          alignItems: 'stretch',
        },
        // כותרת הכרטיס — בגודל כותרת כרטיס כמו «שווי תיק:» / «חלוקת נכסים»
        metricLabel: {
          width: '100%',
          ...journalCardTitleStyle,
          ...journalPhysicalRightText,
          textAlign: 'right',
          color: tokens.colors.text.primary,
        },
        metricValue: {
          width: '100%',
          ...journalCardMetricValueSecondaryStyle,
          writingDirection: 'ltr',
          textAlign: 'right',
          marginTop: JOURNAL_LAYOUT.cardMetricLabelToValueGap,
        },
        metricHint: {
          width: '100%',
          ...journalPhysicalRightText,
          fontSize: JOURNAL_TYPE.caption2.fontSize,
          fontWeight: JOURNAL_TYPE.caption2.fontWeight,
          lineHeight: JOURNAL_TYPE.caption2.lineHeight,
          color: tokens.colors.text.tertiary,
          marginTop: 2,
        },
      }),
    [tokens]
  );

  // רק אחרי שהעסקאות נטענו — אחרת הבאנר מופיע לרגע בטעינה ונעלם (קפיצה של כל המסך)
  const showTip =
    tradesLoaded &&
    openTrades.length === 0 &&
    holdings.filter((h) => !h.is_closed).length === 0 &&
    (summary?.holdings_count ?? 0) === 0;
  const netPnl =
    tradeStats.totalPnl + (summary?.total_dividends ?? 0) - (summary?.total_fees ?? 0);
  const profitFactor =
    tradeStats.grossLossAbs > 0 ? tradeStats.grossWin / tradeStats.grossLossAbs : null;
  const profitShare =
    tradeStats.grossWin + tradeStats.grossLossAbs > 0
      ? tradeStats.grossWin / (tradeStats.grossWin + tradeStats.grossLossAbs)
      : null;
  const periodReturn = analytics?.twrReturn ?? analytics?.totalReturn ?? null;
  // רווח לא ממומש חי — מהפוזיציות הפתוחות עם המחיר העדכני
  const openUnrealized = openTradeHoldings.reduce((sum, h) => sum + h.unrealized_gain, 0);
  const sparkValues = periodSeries.map((point) => point.value);
  // הסדרה האחרונה נשמרת לקאש — הכניסה הבאה מציגה את הגרף מיד
  useEffect(() => {
    if (!chartLoading && chartSeries.length) saveJournalSnapshot(portfolio.id, { chartSeries });
  }, [chartLoading, chartSeries, portfolio.id]);

  // רענון (chartRefreshKey) משאיר את הגרף הקודם עד שהחדש מגיע — סקלטון רק בטעינה ראשונה
  const heroLoading = chartLoading && chartSeries.length === 0;
  const heroValue =
    scrubPoint?.value ??
    (filteredSeries.length > 0 ? filteredSeries[filteredSeries.length - 1].value : null);
  // גרירה: שינוי מתחילת הטווח עד הנקודה, בניכוי כסף שנכנס/יצא (כמו באינסיידרים)
  const scrubDelta = (() => {
    if (!scrubPoint || periodSeries.length < 2) return null;
    const first = periodSeries[0].value;
    if (!(first > 0)) return null;
    let netFlow = 0;
    let invested = first;
    for (let i = 1; i < periodSeries.length && periodSeries[i].date <= scrubPoint.date; i++) {
      const f = periodSeries[i].external_flow ?? 0;
      if (!Number.isFinite(f)) continue;
      netFlow += f;
      if (f > 0) invested += f;
    }
    const usd = scrubPoint.value - first - netFlow;
    return { usd, pct: invested > 0 ? (usd / invested) * 100 : 0 };
  })();
  const currencySymbol = portfolio.currency === 'ILS' ? '₪' : portfolio.currency === 'EUR' ? '€' : '$';
  const liveValue = filteredSeries.length > 0 ? filteredSeries[filteredSeries.length - 1].value : null;
  const deltaTone =
    changeToneFromSigned(periodDelta?.usd) !== 'neutral'
      ? changeToneFromSigned(periodDelta?.usd)
      : changeToneFromSigned(periodDelta?.pct);
  const deltaColor = changeToneColor(deltaTone, tokens);
  const positive = tokens.colors.primary.main;
  const negative = tokens.colors.text.danger;
  const neutral = tokens.colors.text.secondary;

  return (
    <View style={styles.root}>
      {showTip && !isColmex ? (
        <View style={styles.tipsBanner}>
          <Ionicons name="bulb" size={20} color={tokens.colors.text.warning} />
          <Text style={styles.tipsText}>{i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s13')}</Text>
        </View>
      ) : null}

      {/* Performance chart — כמו תיק האינסיידרים: בלי כרטיס, ישירות על רקע המסך, עם סימן המים של DarkPool */}
      <View style={styles.heroBlock}>
        <Text style={styles.valueLabel}>{i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s14')}</Text>
        {/* טעינה ראשונה: כל חלק (שווי, שינוי, גרף) מחזיק מקום משלו — השווי החי מגיע לפני הגרף ונכנס במקומו */}
        {heroValue != null && liveValue != null ? (
          // אותו מספר מתגלגל כמו באינסיידרים: ב-UI thread, ספרה מסיימת מעבר ורק אז ממשיכה
          <Animated.View style={styles.heroNumberWrap} entering={CONTENT_FADE}>
            <MotionNumber
              scrubValue={scrubValueSV}
              scrubActive={scrubActiveSV}
              value={liveValue}
              decimals={2}
              symbol={currencySymbol}
              style={styles.heroValue}
              upColor={tokens.colors.primary.main}
              downColor={tokens.colors.text.danger}
            />
          </Animated.View>
        ) : heroLoading ? (
          <JournalHeroValueSkeleton />
        ) : null}
        {scrubPoint ? (
          <View style={styles.deltaRow}>
            {scrubDelta ? (
              <>
                <Text style={[styles.deltaFigure, { color: scrubDelta.usd >= 0 ? tokens.colors.primary.main : tokens.colors.text.danger }]} numberOfLines={1}>
                  {toDataIsland(formatCongressDeltaUsd(scrubDelta.usd))}
                </Text>
                <View style={[styles.deltaDot, { backgroundColor: scrubDelta.usd >= 0 ? tokens.colors.primary.main : tokens.colors.text.danger }]} />
                <Text style={[styles.deltaFigure, { color: scrubDelta.usd >= 0 ? tokens.colors.primary.main : tokens.colors.text.danger }]} numberOfLines={1}>
                  {toDataIsland(formatSignedChangePct(scrubDelta.pct))}
                </Text>
              </>
            ) : null}
            <Text style={[styles.deltaFigure, { color: tokens.colors.text.secondary }]}>
              {toDataIsland(formatChartPointDate(scrubPoint.date))}
            </Text>
          </View>
        ) : periodDelta ? (
          <Animated.View style={styles.deltaRow} entering={CONTENT_FADE}>
            <AnimatedNumber
              text={toDataIsland(formatCongressDeltaUsd(periodDelta.usd))}
              value={periodDelta.usd}
              style={[styles.deltaFigure, { color: deltaColor }]}
              numberOfLines={1}
            />
            <View style={[styles.deltaDot, { backgroundColor: deltaColor }]} />
            <AnimatedNumber
              text={toDataIsland(formatSignedChangePct(periodDelta.pct))}
              value={periodDelta.pct}
              style={[styles.deltaFigure, { color: deltaColor }]}
              numberOfLines={1}
            />
          </Animated.View>
        ) : heroLoading ? (
          <JournalHeroDeltaSkeleton />
        ) : null}
        {heroLoading ? (
          <JournalHeroChartSkeleton />
        ) : filteredSeries.length === 0 ? (
          <Text style={styles.emptyText}>
            {isColmex
              ? i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s16')
              : openTrades.length > 0
                ? i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s17')
                : i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s18')}
          </Text>
        ) : (
          <Animated.View style={styles.chartWrap} entering={CONTENT_FADE}>
            {/* the same two-part watermark as the insiders (bull & bear + candle textmark) */}
            <DarkPoolWatermark height={HERO_CHART_HEIGHT} style={[styles.chartWatermark, { height: HERO_CHART_HEIGHT }]} />
            <PortfolioValueChart
              series={filteredSeries}
              height={HERO_CHART_HEIGHT}
              currency={portfolio.currency}
              selectedPeriod={period}
              onPeriodChange={setPeriod}
              showHeader={false}
              onScrubPoint={setScrubPoint}
              scrubValue={scrubValueSV}
              scrubActive={scrubActiveSV}
              showPointMarkers={false}
            />
          </Animated.View>
        )}
      </View>

      {/* Distribution — כמו «פילוח אחזקות» באינסיידרים: כותרת ובחירת הקיבוץ על רקע המסך, העוגה בכרטיס */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionHeading}>{i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s19')}</Text>
        <SegmentedTabs
          options={GROUP_BY_OPTIONS}
          value={groupBy}
          onChange={setGroupBy}
          style={styles.groupTabs}
        />
      <UICard variant="soft" padding="md" style={styles.pieCard}>
        {!tradesLoaded && distribution.length === 0 ? (
          <JournalDistributionBodySkeleton />
        ) : distribution.length === 0 ? (
          <Text style={styles.emptyText}>
            {openTrades.length > 0
              ? i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s20')
              : i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s21')}
          </Text>
        ) : (
          <>
            <View style={styles.donutWrap}>
              <DistributionDonut
                slices={distribution}
                size={128}
                strokeWidth={18}
                avatarUrl={avatarUrl}
                userInitial={userInitial}
              />
              <View style={styles.legend}>
                {distribution.slice(0, 6).map((s) => (
                  <View key={s.key} style={styles.legendRow}>
                    <View style={[styles.legendDot, { backgroundColor: s.color }]} />
                    <Text style={styles.legendLabel} numberOfLines={1}>
                      {s.label}
                    </Text>
                    <Text style={styles.legendPct}>{formatPercent(s.percentage, 1, false)}</Text>
                  </View>
                ))}
                {distribution.length > 6 ? (
                  <Text
                    style={[styles.legendLabel, { color: tokens.colors.text.tertiary }]}
                  >{i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s22', { v0: distribution.length - 6 })}</Text>
                ) : null}
              </View>
            </View>
            {distribution.length > 0 && (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>{i18n.t('auto.screens__Portfolios__tabs__OverviewTab.s23')}</Text>
                <Text style={styles.totalValue}>
                  {formatCurrency(distributionTotal, portfolio.currency)}
                </Text>
              </View>
            )}
          </>
        )}
      </UICard>
      </View>

      {/* לוח בקרה: פוזיציות חיות, עסקאות אחרונות, מה עובד */}
      {tradesLoaded ? (
        <Animated.View entering={CONTENT_FADE}>
          <JournalOpenPositionsCard holdings={openTradeHoldings} currency={portfolio.currency} onPressPosition={onOpenPosition} />
          <JournalRecentTradesCard trades={closedTrades} currency={portfolio.currency} />
          <JournalStatsCard trades={closedTrades} currency={portfolio.currency} />
        </Animated.View>
      ) : (
        <JournalDashboardSkeleton />
      )}
    </View>
  );
}

function SplitRing({
  greenShare,
  green,
  red,
  track,
}: {
  greenShare: number;
  green: string;
  red: string;
  track: string;
}) {
  const size = 54;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  const clamped = Math.min(1, Math.max(0, greenShare));
  const gap = clamped > 0.04 && clamped < 0.96 ? 0.06 : 0;
  const greenFrac = Math.max(0, clamped - gap / 2);
  const redFrac = Math.max(0, 1 - clamped - gap / 2);
  return (
    <Svg width={size} height={size}>
      <Circle cx={cx} cy={cx} r={r} stroke={track} strokeWidth={stroke} fill="none" />
      {greenFrac > 0 ? (
        <Circle
          cx={cx}
          cy={cx}
          r={r}
          stroke={green}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${greenFrac * c} ${c}`}
          transform={`rotate(-90 ${cx} ${cx})`}
        />
      ) : null}
      {redFrac > 0 ? (
        <Circle
          cx={cx}
          cy={cx}
          r={r}
          stroke={red}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${redFrac * c} ${c}`}
          strokeDashoffset={-((greenFrac + gap) * c)}
          transform={`rotate(-90 ${cx} ${cx})`}
        />
      ) : null}
    </Svg>
  );
}

function WinGauge({
  winRatio,
  green,
  red,
  track,
}: {
  winRatio: number;
  green: string;
  red: string;
  track: string;
}) {
  const width = 68;
  const stroke = 6;
  const r = (width - stroke) / 2;
  const cx = width / 2;
  const cy = r + stroke / 2;
  const height = cy + stroke / 2;
  const semi = Math.PI * r;
  const full = semi * 2;
  const clamped = Math.min(1, Math.max(0, winRatio));
  const gap = clamped > 0.04 && clamped < 0.96 ? 3 : 0;
  const lossLen = Math.max(0, semi * (1 - clamped) - gap / 2);
  const winLen = Math.max(0, semi * clamped - gap / 2);
  const lossSweep = (1 - clamped) * 180;
  return (
    <Svg width={width} height={height}>
      <Circle
        cx={cx}
        cy={cy}
        r={r}
        stroke={track}
        strokeWidth={stroke}
        fill="none"
        strokeDasharray={`${semi} ${full}`}
        strokeLinecap="round"
        transform={`rotate(180 ${cx} ${cy})`}
      />
      {lossLen > 0 ? (
        <Circle
          cx={cx}
          cy={cy}
          r={r}
          stroke={red}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${lossLen} ${full}`}
          strokeLinecap="round"
          transform={`rotate(180 ${cx} ${cy})`}
        />
      ) : null}
      {winLen > 0 ? (
        <Circle
          cx={cx}
          cy={cy}
          r={r}
          stroke={green}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${winLen} ${full}`}
          strokeLinecap="round"
          transform={`rotate(${180 + lossSweep} ${cx} ${cy})`}
        />
      ) : null}
    </Svg>
  );
}

function Sparkline({
  values,
  color,
  baseline,
  baselineColor,
}: {
  values: number[];
  color: string;
  baseline?: number;
  baselineColor?: string;
}) {
  const width = 64;
  const height = 36;
  const nums = values.filter((v) => Number.isFinite(v));
  if (nums.length < 2) return null;
  const plotted = nums.length > 32 ? sampleSeries(nums, 32) : nums;
  let min = Math.min(...plotted);
  let max = Math.max(...plotted);
  if (baseline != null && Number.isFinite(baseline)) {
    min = Math.min(min, baseline);
    max = Math.max(max, baseline);
  }
  const span = max - min || 1;
  const yOf = (v: number) => height - 2 - ((v - min) / span) * (height - 4);
  const d = plotted
    .map((v, i) => {
      const x = (i / (plotted.length - 1)) * width;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yOf(v).toFixed(1)}`;
    })
    .join(' ');
  const baseY = baseline != null && Number.isFinite(baseline) ? yOf(baseline) : null;
  return (
    <Svg width={width} height={height}>
      {baseY != null && baselineColor ? (
        <Line
          x1={0}
          y1={baseY}
          x2={width}
          y2={baseY}
          stroke={baselineColor}
          strokeWidth={1}
        />
      ) : null}
      <Path d={d} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

/** שומר את הנקודה האחרונה — היא שווה למספר שמוצג בכרטיס. */
function sampleSeries(values: number[], max: number): number[] {
  if (values.length <= max) return values;
  const out: number[] = [];
  const step = (values.length - 1) / (max - 1);
  for (let i = 0; i < max - 1; i++) out.push(values[Math.round(i * step)]);
  out.push(values[values.length - 1]);
  return out;
}

function PerformanceMetricCard({
  label,
  value,
  valueColor,
  hint,
  visual,
  styles,
}: {
  label: string;
  value: string;
  valueColor: string;
  hint?: string;
  visual?: React.ReactNode;
  styles: {
    metricCard: object;
    metricCardInner: object;
    metricVisual: object;
    metricText: object;
    metricLabel: object;
    metricValue: object;
    metricHint: object;
  };
}) {
  return (
    <UICard variant="soft" padding="md" style={styles.metricCard}>
      <View style={styles.metricCardInner}>
        {/* בלי גרפיקה בצד — כל הכרטיסים באותו מבנה (טופו) */}
        <View style={styles.metricText}>
          <Text style={styles.metricLabel} numberOfLines={2}>
            {label}
          </Text>
          <Text
            style={[styles.metricValue, { color: valueColor }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            {value}
          </Text>
          {hint ? (
            <Text style={styles.metricHint} numberOfLines={2}>
              {hint}
            </Text>
          ) : null}
        </View>
      </View>
    </UICard>
  );
}
