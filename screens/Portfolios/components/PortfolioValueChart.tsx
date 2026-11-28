import { UI_DIR } from '../../../lib/i18n/direction';
import i18n from '../../../lib/i18n';
import { TEXT_DIR } from '../../../lib/i18n/language';
import { appLocale } from '../../../lib/i18n/locale';
import { LIGHT_CANVAS, PURE_WHITE, inkAlpha } from '../../../components/ui/designTokensStatic';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop, Circle } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  type SharedValue,
  interpolateColor,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { DayDividerPill, DayDividerSlidingLayer } from '../../../components/ui/DayDividerPill';
import { useSlidingIndicator } from '../../../components/ui/SlidingIndicator';
import {
  SignedChange,
  changeToneColor,
  changeToneFromSigned,
  formatSignedChangePct,
} from '../../../components/ui/ChangeDot';
import type { PerformancePeriod } from '../portfolioTypes';
import {
  JOURNAL_TYPE,
  journalCardMetricValueStyle,
  journalPhysicalRightText,
} from '../../Journal/journalLayout';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import {
  CHART_DISPLAY_MAX_POINTS,
  computeChartPeriodReturn,
  downsampleChartSeries,
  filterChartSeriesByPeriod,
  isChartPeriodAvailable,
  sampleChartSeriesForPeriod,
} from '../../DarkPool/utils/profileChartSeries';
import {
  portfolioAmountDisplayColor,
  resolvePortfolioChartHeaderValue,
} from '../utils/chartDisplay';
import { whiteAlpha } from '../../../components/ui/designTokensStatic';
interface ChartPoint {
  date: string;
  value: number;
  external_flow?: number;
}

interface Props {
  /** סדרה מלאה — הסינון לפי selectedPeriod נעשה בפנים */
  series: ChartPoint[];
  benchmarkSeries?: ChartPoint[];
  height?: number;
  currency: string;
  selectedPeriod: PerformancePeriod;
  onPeriodChange?: (p: PerformancePeriod) => void;
  showBenchmark?: boolean;
  onToggleBenchmark?: (show: boolean) => void;
  /** כותרת + תשואת תקופה מעל הגרף */
  showHeader?: boolean;
  /**
   * כותרת קומפקטית: כותרת + תשואת תקופה בלבד (בלי סכום גדול).
   * בגרירה מציג תאריך + שווי נקודה.
   */
  compactHeader?: boolean;
  /** כותרת מעל השווי — ברירת מחדל «שווי תיק» */
  headerTitle?: string;
  /** יישור כותרת מעל השווי */
  headerTitleAlign?: 'left' | 'center' | 'right';
  formatValue?: (value: number, currency: string) => string;
  /** נקודות דיסקרטיות על הקו — לסדרות דלילות (דיווחים) במקום עקומה «רציפה» */
  showPointMarkers?: boolean;
  /** תוויות תאריך בציר X */
  showXAxisLabels?: boolean;
  /** סרגל אינטרוולים בתחתית */
  showIntervalSelector?: boolean;
  /** תקופות מוצגות — ברירת מחדל כל הסקאלה */
  periods?: PerformancePeriod[];
  /** נקודת גרירה — null בשחרור (חזרה לחי). */
  onScrubPoint?: (point: { date: string; value: number } | null) => void;
  /**
   * ערך הנקודה בגרירה — מתעדכן ב-UI thread (בלי React), למספר מתגלגל חלק.
   * scrubActive: 1 בזמן גרירה, 0 בשחרור.
   */
  scrubValue?: SharedValue<number>;
  scrubActive?: SharedValue<number>;
}

const PERIODS: PerformancePeriod[] = ['1W', '1M', '3M', 'YTD', '1Y', '5Y', 'All'];
/**
 * נקודות קבועות למורפינג חלק בין אינטרוולים — כמו מקסימום הנקודות המוצגות,
 * כך שכל סנאפשוט אמיתי נשאר קודקוד בקו (קודם 56 — הקו «החליק» את רוב הנקודות).
 */
const MORPH_N = CHART_DISPLAY_MAX_POINTS;
const MORPH_MS = 420;
const MORPH_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);

const AnimatedPath = Animated.createAnimatedComponent(Path);

type PlottedPoint = {
  x: number;
  y: number;
  date: string;
  value: number;
};

function emptyCoords(): number[] {
  return new Array(MORPH_N * 2).fill(0);
}

/**
 * דגימה של נקודות מסך ל-MORPH_N משבצות (לאינטרפולציה בין אינטרוולים).
 * כל משבצת לוקחת את הנקודה הקרובה (לא ממוצע בין שתיים) — כשיש עד MORPH_N נקודות,
 * כל נקודה מופיעה כקודקוד מדויק (כפילויות לא משנות את הקו).
 */
function resamplePlotted(pts: PlottedPoint[], n = MORPH_N): number[] {
  const out = emptyCoords();
  if (pts.length === 0) return out;
  const last = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const p = pts[last === 0 ? 0 : Math.round((i * last) / (n - 1))];
    out[i * 2] = p.x;
    out[i * 2 + 1] = p.y;
  }
  return out;
}

function lerpCoords(from: number[], to: number[], p: number): number[] {
  const out = emptyCoords();
  const n = Math.min(from.length, to.length, out.length);
  for (let i = 0; i < n; i++) {
    out[i] = from[i] + (to[i] - from[i]) * p;
  }
  return out;
}

function defaultFormatValue(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency === 'ILS' ? 'ILS' : 'USD',
      maximumFractionDigits: value >= 100_000 ? 0 : 2,
    }).format(value);
  } catch {
    return `$${Math.round(value).toLocaleString('en-US')}`;
  }
}

function formatAxisDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' });
}

function formatScrubDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(appLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function pickAxisTicks(points: PlottedPoint[]): PlottedPoint[] {
  if (points.length <= 2) return points;
  if (points.length <= 4) return points;
  const last = points.length - 1;
  const mid = Math.round(last / 2);
  const q1 = Math.round(last / 3);
  const q2 = Math.round((2 * last) / 3);
  const idxs = Array.from(new Set([0, q1, mid, q2, last])).sort((a, b) => a - b);
  return idxs.map((i) => points[i]);
}

/**
 * Line chart אינטראקטיבי — ציר תאריכים, cursor בגרירה, שווי לפי נקודה.
 */
export function PortfolioValueChart({
  series,
  benchmarkSeries,
  height = 180,
  currency,
  selectedPeriod,
  onPeriodChange,
  showBenchmark = false,
  showHeader = true,
  compactHeader = false,
  headerTitle = i18n.t('auto.screens__Portfolios__components__PortfolioValueChart.s1'),
  headerTitleAlign = 'right',
  formatValue = defaultFormatValue,
  showPointMarkers = false,
  showXAxisLabels = false,
  showIntervalSelector = true,
  periods,
  onScrubPoint,
  scrubValue,
  scrubActive,
}: Props) {
  const tokens = useDesignTokens();
  const periodIndicator = useSlidingIndicator<PerformancePeriod>(selectedPeriod);
  const [containerW, setContainerW] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const onScrubPointRef = useRef(onScrubPoint);
  onScrubPointRef.current = onScrubPoint;
  const width = containerW > 0 ? containerW : 300;
  /** מרווח פנימי לקו/מילוי + תוויות X — בלי חיתוך בתחתית */
  const padding = {
    left: 10,
    right: 10,
    top: 12,
    bottom: showXAxisLabels ? 26 : 10,
  };

  const filteredSeries = useMemo(
    () => filterChartSeriesByPeriod(series, selectedPeriod),
    [series, selectedPeriod]
  );

  const displaySeries = useMemo(
    () => sampleChartSeriesForPeriod(filteredSeries, selectedPeriod),
    [filteredSeries, selectedPeriod]
  );

  const periodReturn = useMemo(
    () => computeChartPeriodReturn(filteredSeries),
    [filteredSeries]
  );

  useEffect(() => {
    setActiveIndex(null);
  }, [selectedPeriod, series]);

  const { ranges, benchmarkPath, plotted, xTicks } = useMemo(() => {
    const innerWidth = width - padding.left - padding.right;
    const innerHeight = height - padding.top - padding.bottom;

    if (displaySeries.length === 0) {
      return {
        ranges: { minY: 0, maxY: 1, firstValue: 0, lastValue: 0 },
        benchmarkPath: '',
        plotted: [] as PlottedPoint[],
        xTicks: [] as PlottedPoint[],
      };
    }

    if (displaySeries.length === 1) {
      const v = displaySeries[0].value;
      const pad = Math.max(Math.abs(v), 1) * 0.08;
      const minY = v - pad;
      const maxY = v + pad;
      const yScale = (y: number) =>
        padding.top + (1 - (y - minY) / (maxY - minY || 1)) * innerHeight;
      const x = padding.left + innerWidth / 2;
      const y = yScale(v);
      const pt: PlottedPoint = {
        x,
        y,
        date: displaySeries[0].date,
        value: v,
      };
      return {
        ranges: { minY, maxY, firstValue: v, lastValue: v },
        benchmarkPath: '',
        plotted: [pt],
        xTicks: [] as PlottedPoint[],
      };
    }

    const ys = displaySeries.map((p) => p.value);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);

    if (showBenchmark && benchmarkSeries && benchmarkSeries.length > 1) {
      const benchFiltered = filterChartSeriesByPeriod(benchmarkSeries, selectedPeriod);
      const portfolioStart = displaySeries[0].value;
      const benchStart = benchFiltered[0]?.value;
      if (benchStart && benchStart > 0) {
        const scaled = sampleChartSeriesForPeriod(benchFiltered, selectedPeriod).map(
          (p) => (p.value / benchStart) * portfolioStart
        );
        minY = Math.min(minY, ...scaled);
        maxY = Math.max(maxY, ...scaled);
      }
    }

    const padY =
      maxY - minY < Math.max(Math.abs(maxY), 1) * 0.002
        ? Math.max(Math.abs(maxY), 1) * 0.05
        : (maxY - minY) * 0.14 || 1;
    minY -= padY;
    maxY += padY;
    // ציר «זמן מסחר» (כמו בפלטפורמות): נקודות במרווח שווה — לילות וסופ"ש לא תופסים רוחב,
    // אחרת 1W נראה כמדרגות (קווים שטוחים ארוכים + צבירי נקודות בשעות המסחר)
    const times = displaySeries.map((p) => new Date(p.date).getTime());
    const lastIdx = Math.max(times.length - 1, 1);
    const indexAt = (t: number): number => {
      if (t <= times[0]) return 0;
      if (t >= times[times.length - 1]) return times.length - 1;
      let lo = 0;
      let hi = times.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= t) lo = mid;
        else hi = mid;
      }
      const span = times[hi] - times[lo] || 1;
      return lo + (t - times[lo]) / span;
    };
    const xScale = (t: number) => padding.left + (indexAt(t) / lastIdx) * innerWidth;
    const yScale = (y: number) =>
      padding.top + (1 - (y - minY) / (maxY - minY || 1)) * innerHeight;

    const plottedPts: PlottedPoint[] = displaySeries.map((p) => ({
      x: xScale(new Date(p.date).getTime()),
      y: yScale(p.value),
      date: p.date,
      value: p.value,
    }));

    let benchmarkPathStr = '';
    if (showBenchmark && benchmarkSeries && benchmarkSeries.length > 1) {
      const benchFiltered = filterChartSeriesByPeriod(benchmarkSeries, selectedPeriod);
      const portfolioStart = displaySeries[0].value;
      const benchStart = benchFiltered[0]?.value;
      if (benchStart && benchStart > 0) {
        downsampleChartSeries(benchFiltered).forEach((p, i) => {
          const x = xScale(new Date(p.date).getTime());
          const scaled = (p.value / benchStart) * portfolioStart;
          const y = yScale(scaled);
          benchmarkPathStr += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
        });
      }
    }

    return {
      ranges: { minY, maxY, firstValue: ys[0], lastValue: ys[ys.length - 1] },
      benchmarkPath: benchmarkPathStr,
      plotted: plottedPts,
      xTicks: pickAxisTicks(plottedPts),
    };
  }, [
    displaySeries,
    benchmarkSeries,
    showBenchmark,
    selectedPeriod,
    width,
    height,
    padding.left,
    padding.right,
    padding.top,
    padding.bottom,
  ]);

  const progress = useSharedValue(1);
  const fromCoords = useSharedValue(emptyCoords());
  const toCoords = useSharedValue(emptyCoords());
  const baseYSV = useSharedValue(0);
  const hasPathSV = useSharedValue(0);
  const axisOpacity = useSharedValue(1);
  const didInitMorph = useRef(false);
  const prevWidthRef = useRef(0);

  const targetCoords = useMemo(() => resamplePlotted(plotted), [plotted]);
  const plotBaseY = padding.top + (height - padding.top - padding.bottom);

  useEffect(() => {
    baseYSV.value = plotBaseY;
    const next = targetCoords;
    const ready = plotted.length >= 2;
    const widthJustReady = prevWidthRef.current < 40 && width >= 40;
    prevWidthRef.current = width;

    if (!ready) {
      hasPathSV.value = 0;
      fromCoords.value = next;
      toCoords.value = next;
      progress.value = 1;
      axisOpacity.value = 1;
      return;
    }

    hasPathSV.value = 1;

    if (!didInitMorph.current || widthJustReady) {
      didInitMorph.current = true;
      fromCoords.value = next;
      toCoords.value = next;
      progress.value = 1;
      axisOpacity.value = 1;
      return;
    }

    const current = lerpCoords(fromCoords.value, toCoords.value, progress.value);
    fromCoords.value = current;
    toCoords.value = next;
    progress.value = 0;
    progress.value = withTiming(1, { duration: MORPH_MS, easing: MORPH_EASE });
    axisOpacity.value = 0.2;
    axisOpacity.value = withTiming(1, { duration: MORPH_MS, easing: MORPH_EASE });
  }, [targetCoords, plotted.length, plotBaseY, width, selectedPeriod]);

  /** 1 = הנקודה מתחת לתחילת התקופה (קו אדום) — מתעדכן ב-UI thread, בלי רינדור של כל ה-SVG */
  const downSV = useSharedValue(0);
  const restDownSV = useSharedValue(0);
  const upColorSV = useSharedValue<string>(tokens.colors.primary.main);
  const downColorSV = useSharedValue<string>(tokens.colors.text.danger);
  useEffect(() => {
    upColorSV.value = tokens.colors.primary.main;
    downColorSV.value = tokens.colors.text.danger;
  }, [tokens.colors.primary.main, tokens.colors.text.danger, upColorSV, downColorSV]);
  // צבע הקו לפי הנקודה (downSV) — ב-UI thread
  const animatedLineProps = useAnimatedProps(() => {
    const stroke = interpolateColor(downSV.value, [0, 1], [upColorSV.value, downColorSV.value]);
    if (!hasPathSV.value) return { d: '', stroke };
    const p = progress.value;
    const from = fromCoords.value;
    const to = toCoords.value;
    let d = '';
    for (let i = 0; i < MORPH_N; i++) {
      const x = from[i * 2] + (to[i * 2] - from[i * 2]) * p;
      const y = from[i * 2 + 1] + (to[i * 2 + 1] - from[i * 2 + 1]) * p;
      d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
    }
    return { d, stroke };
  });

  const animatedAreaProps = useAnimatedProps(() => {
    if (!hasPathSV.value) return { d: '' };
    const p = progress.value;
    const from = fromCoords.value;
    const to = toCoords.value;
    const baseY = baseYSV.value;
    let d = '';
    let firstX = 0;
    let lastX = 0;
    for (let i = 0; i < MORPH_N; i++) {
      const x = from[i * 2] + (to[i * 2] - from[i * 2]) * p;
      const y = from[i * 2 + 1] + (to[i * 2 + 1] - from[i * 2 + 1]) * p;
      if (i === 0) firstX = x;
      lastX = x;
      d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
    }
    d += ` L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
    return { d };
  });

  const axisAnimStyle = useAnimatedStyle(() => ({
    opacity: axisOpacity.value,
  }));

  // נקודות לגרירה ב-UI thread: x ממוינים + ערכים
  const plottedXs = useSharedValue<number[]>([]);
  const plottedValues = useSharedValue<number[]>([]);
  const plottedYs = useSharedValue<number[]>([]);
  const lastScrubIdx = useSharedValue(-1);
  // הסמן (קו + נקודה) מצויר ב-UI thread — זז עם האצבע בלי לחכות לרינדור של React
  const cursorX = useSharedValue(0);
  const cursorY = useSharedValue(0);
  const cursorOn = useSharedValue(0);
  useEffect(() => {
    plottedXs.value = plotted.map((p) => p.x);
    plottedYs.value = plotted.map((p) => p.y);
    plottedValues.value = plotted.map((p) => p.value);
  }, [plotted, plottedXs, plottedYs, plottedValues]);

  const scrubToIndex = useCallback(
    (next: number) => {
      const point = plotted[next];
      void HapticFeedback.selection();
      // בלי כותרת (פרופיל) — אין צורך ברינדור React של הגרף: הסמן והצבע כבר ב-UI thread
      if (showHeader || showPointMarkers) setActiveIndex(next);
      onScrubPointRef.current?.(
        point ? { date: point.date, value: point.value } : null
      );
    },
    [plotted, showHeader, showPointMarkers]
  );

  const clearActive = useCallback(() => {
    setActiveIndex(null);
    onScrubPointRef.current?.(null);
  }, []);

  // ב-UI thread: הנקודה הקרובה (חיפוש בינארי), עדכון הערך המשותף; ל-JS רק כשהנקודה מתחלפת
  const scrubAt = useCallback(
    (touchX: number) => {
      'worklet';
      const xs = plottedXs.value;
      const n = xs.length;
      if (!n) return;
      let lo = 0;
      let hi = n - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (xs[mid] < touchX) lo = mid;
        else hi = mid;
      }
      const idx = Math.abs(xs[lo] - touchX) <= Math.abs(xs[hi] - touchX) ? lo : hi;
      cursorX.value = xs[idx];
      cursorY.value = plottedYs.value[idx] ?? 0;
      cursorOn.value = 1;
      const vals = plottedValues.value;
      downSV.value = vals.length >= 2 && vals[idx] < vals[0] ? 1 : 0;
      if (idx === lastScrubIdx.value) return;
      lastScrubIdx.value = idx;
      if (scrubValue) scrubValue.value = plottedValues.value[idx];
      if (scrubActive) scrubActive.value = 1;
      runOnJS(scrubToIndex)(idx);
    },
    [plottedXs, plottedYs, plottedValues, lastScrubIdx, scrubValue, scrubActive, scrubToIndex, cursorX, cursorY, cursorOn, downSV]
  );

  const cursorLineStyle = useAnimatedStyle(() => ({
    opacity: cursorOn.value,
    transform: [{ translateX: cursorX.value - 0.5 }],
  }));
  const cursorDotStyle = useAnimatedStyle(() => ({
    opacity: cursorOn.value,
    transform: [{ translateX: cursorX.value - 6 }, { translateY: cursorY.value - 6 }],
  }));

  const chartGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .failOffsetY([-18, 18])
        .onBegin((e) => {
          'worklet';
          lastScrubIdx.value = -1;
          scrubAt(e.x);
        })
        .onUpdate((e) => {
          'worklet';
          scrubAt(e.x);
        })
        .onFinalize(() => {
          'worklet';
          lastScrubIdx.value = -1;
          cursorOn.value = 0;
          downSV.value = restDownSV.value;
          if (scrubActive) scrubActive.value = 0;
          runOnJS(clearActive)();
        }),
    [scrubAt, clearActive, lastScrubIdx, scrubActive, cursorOn, downSV, restDownSV]
  );

  const activePoint =
    activeIndex != null && plotted[activeIndex] ? plotted[activeIndex] : null;
  const seriesLastValue =
    filteredSeries.length > 0 ? filteredSeries[filteredSeries.length - 1].value : 0;
  const headerValue = resolvePortfolioChartHeaderValue({
    activeValue: activePoint?.value,
    plottedCount: plotted.length,
    rangesLast: ranges.lastValue,
    seriesLast: seriesLastValue,
  });
  const scrubDateLabel = activePoint ? formatScrubDate(activePoint.date) : null;

  // בגרירה — הצבע לפי הנקודה מול תחילת התקופה (אדום כשמתחת), כמו InsiderWave
  const change =
    plotted.length >= 2
      ? (activePoint ? activePoint.value : ranges.lastValue) - ranges.firstValue
      : 0;
  const isUp = change >= 0;
  const lineColor = isUp ? tokens.colors.primary.main : tokens.colors.text.danger;
  const upColor = tokens.colors.primary.main;
  const downColor = tokens.colors.text.danger;
  const restDown = plotted.length >= 2 && ranges.lastValue < ranges.firstValue ? 1 : 0;
  useEffect(() => {
    restDownSV.value = restDown;
    if (!cursorOn.value) downSV.value = restDown;
  }, [restDown, restDownSV, downSV, cursorOn]);
  const cursorDotColorStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(downSV.value, [0, 1], [upColor, downColor]),
  }));
  const lightChart = String(tokens.colors.background.primary) === LIGHT_CANVAS;
  const cursorLineColor = lightChart ? inkAlpha(0.38) : whiteAlpha(0.45);
  const cursorRingColor = lightChart ? PURE_WHITE : tokens.colors.background.primary;
  const headerAmountColor = (amount: number) =>
    portfolioAmountDisplayColor(amount, tokens.colors.text.primary, tokens.colors.text.danger);
  const benchmarkColor = tokens.colors.text.tertiary;
  const periodTone = changeToneFromSigned(periodReturn);
  const returnColor = changeToneColor(periodTone, tokens);
  const plotBottom = height - padding.bottom;

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        if (w > 0 && w !== containerW) setContainerW(w);
      }}
    >
      {showHeader && filteredSeries.length >= 1 ? (
        compactHeader ? (
          <View style={styles.compactHeader}>
            {/* LTR מפורש + סדר ילדים: תשואה משמאל, כותרת פיזית מימין */}
            {scrubDateLabel && activePoint ? (
              <Text
                style={[
                  styles.compactScrub,
                  { color: headerAmountColor(activePoint.value) },
                ]}
                numberOfLines={1}
              >
                {formatValue(activePoint.value, currency)}
                {'  '}
                {scrubDateLabel}
              </Text>
            ) : periodReturn != null ? (
              <View style={styles.compactReturnRow}>
                <Text
                  style={[styles.compactReturn, { color: returnColor }]}
                  numberOfLines={1}
                >
                  {formatSignedChangePct(periodReturn)}
                </Text>
              </View>
            ) : (
              <View style={styles.compactSpacer} />
            )}
            {headerTitle ? (
              <Text
                style={[
                  styles.compactTitle,
                  {
                    color: tokens.colors.text.primary,
                  },
                ]}
                numberOfLines={1}
              >
                {headerTitle}
              </Text>
            ) : (
              <View style={styles.compactSpacer} />
            )}
          </View>
        ) : (
          <View
            style={[
              styles.header,
              headerTitleAlign === 'left'
                ? styles.headerAlignLeft
                : headerTitleAlign === 'center'
                  ? styles.headerAlignCenter
                  : styles.headerAlignRight,
            ]}
          >
            {/* Cash App: amount → delta. כותרת סקשן נשארת ב-Overview (טופולוגיית טעינה).
                direction:'ltr' + width:100% + textAlign = קצה פיזי יציב גם אחרי mounts. */}
            {headerTitle ? (
              <Text
                style={[
                  styles.headerTitle,
                  { color: tokens.colors.text.primary },
                  headerTitleAlign === 'center'
                    ? styles.headerTextCenter
                    : headerTitleAlign === 'left'
                      ? styles.headerTextLeft
                      : styles.headerTextRight,
                ]}
              >
                {headerTitle}
              </Text>
            ) : null}
            <Text
              style={[
                styles.headerValue,
                { color: headerAmountColor(headerValue) },
                headerTitleAlign === 'center'
                  ? styles.headerTextCenter
                  : headerTitleAlign === 'left'
                    ? styles.headerTextLeft
                    : styles.headerTextRight,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {formatValue(headerValue, currency)}
            </Text>
            {scrubDateLabel ? (
              <Text
                style={[
                  styles.headerRange,
                  { color: tokens.colors.text.secondary },
                  headerTitleAlign === 'center'
                    ? styles.headerTextCenter
                    : headerTitleAlign === 'left'
                      ? styles.headerTextLeft
                      : styles.headerTextRight,
                ]}
              >
                {scrubDateLabel}
              </Text>
            ) : periodReturn != null ? (
              <SignedChange
                tone={periodTone}
                style={[
                  styles.headerReturnRow,
                  headerTitleAlign === 'center'
                    ? styles.headerReturnJustifyCenter
                    : headerTitleAlign === 'left'
                      ? styles.headerReturnJustifyLeft
                      : styles.headerReturnJustifyRight,
                ]}
                textStyle={[
                  styles.headerReturn,
                  { color: returnColor },
                  headerTitleAlign === 'center'
                    ? styles.headerTextCenter
                    : headerTitleAlign === 'left'
                      ? styles.headerTextLeft
                      : styles.headerTextRight,
                ]}
              >
                {`${formatSignedChangePct(periodReturn)} · ${
                  selectedPeriod === 'All' ? 'ALL' : selectedPeriod
                }`}
              </SignedChange>
            ) : null}
          </View>
        )
      ) : null}

      <GestureDetector gesture={chartGesture}>
        <View style={[styles.chartArea, { height }]} collapsable={false}>
          {width > 0 ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                {/* Stop לא נתמך ב-Reanimated (אין host instance) — צבע המילוי מ-React */}
                <Stop offset="0%" stopColor={lineColor} stopOpacity={0.35} />
                <Stop offset="100%" stopColor={lineColor} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {plotted.length >= 2 ? (
              <AnimatedPath
                d=""
                animatedProps={animatedAreaProps}
                fill="url(#areaGrad)"
              />
            ) : null}
            {plotted.length >= 2 ? (
              <AnimatedPath
                d=""
                animatedProps={animatedLineProps}
                stroke={lineColor}
                strokeWidth={2.5}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : plotted.length === 1 ? (
              <Circle
                cx={plotted[0].x}
                cy={plotted[0].y}
                r={4}
                fill={lineColor}
                opacity={0.9}
              />
            ) : null}
            {benchmarkPath ? (
              <Path
                d={benchmarkPath}
                stroke={benchmarkColor}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                fill="none"
              />
            ) : null}

            {showPointMarkers &&
            plotted.length >= 2 &&
            plotted.length <= 48 &&
            !activePoint
              ? plotted.map((pt, i) => (
                  <Circle
                    key={`${pt.date}-${i}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={i === 0 || i === plotted.length - 1 ? 3.5 : 2.5}
                    fill={lineColor}
                    opacity={0.85}
                  />
                ))
              : null}
          </Svg>
          ) : null}
          {width > 0 ? (
            // direction ltr: באפליקציה RTL ‏left:0 מתפרש כימין — והסמן ברח מחוץ למסך
            <View pointerEvents="none" style={styles.cursorLayer}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.cursorLine,
                  { top: padding.top, height: Math.max(0, plotBottom - padding.top), backgroundColor: cursorLineColor },
                  cursorLineStyle,
                ]}
              />
              <Animated.View
                pointerEvents="none"
                style={[styles.cursorRing, { backgroundColor: cursorRingColor }, cursorDotStyle]}
              >
                <Animated.View style={[styles.cursorDot, cursorDotColorStyle]} />
              </Animated.View>
            </View>
          ) : null}

          {showXAxisLabels ? (
            <Animated.View
              style={[styles.xAxis, { top: plotBottom + 4, height: 22 }, axisAnimStyle]}
              pointerEvents="none"
            >
              {xTicks.map((t) => (
                <Text
                  key={`${t.date}-${t.x}`}
                  style={[
                    styles.xTick,
                    {
                      color: tokens.colors.text.tertiary,
                      left: Math.max(0, Math.min(Math.max(width - 56, 0), t.x - 28)),
                    },
                  ]}
                  numberOfLines={1}
                >
                  {formatAxisDate(t.date)}
                </Text>
              ))}
            </Animated.View>
          ) : null}
        </View>
      </GestureDetector>

      {onPeriodChange && showIntervalSelector ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.periodsRow}
        >
          {(periods?.length ? periods : PERIODS).map((p) => {
            const isActive = selectedPeriod === p;
            // כל טווח עם 2 נקודות לפחות — טווח ארוך מההיסטוריה מציג את כל מה שיש (קודם נחסם בשקט → «לא מגיב»)
            const available = filterChartSeriesByPeriod(series, p).length >= 2 || isChartPeriodAvailable(series, p);
            return (
              <View key={p} onLayout={periodIndicator.onItemLayout(p)}>
                <DayDividerPill
                  selected={periodIndicator.visualSelected === p}
                  instantSelection
                  disabled={!available}
                  onPress={() => {
                    if (!isActive && available) void HapticFeedback.selection();
                    if (available) onPeriodChange(p);
                  }}
                  accessibilityLabel={i18n.t('auto.screens__Portfolios__components__PortfolioValueChart.s2', { v0: p })}
                >
                  {p}
                </DayDividerPill>
              </View>
            );
          })}
          <DayDividerSlidingLayer indicator={periodIndicator} labelOf={(p) => p} />
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cursorLayer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    direction: 'ltr',
  },
  cursorLine: {
    position: 'absolute',
    left: 0,
    width: 1,
  },
  cursorRing: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cursorDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  wrap: {
    alignSelf: 'stretch',
    width: '100%',
    direction: UI_DIR,
  },
  chartArea: {
    width: '100%',
    overflow: 'visible',
  },
  /** כותרת סקשן — לייאוט פיזי (direction LTR מקומי) כדי שלא יישבר בתוך עץ RTL */
  header: {
    marginBottom: 6,
    width: '100%',
    alignSelf: 'stretch',
    direction: 'ltr',
  },
  /** קצה ימין פיזי של הכרטיס */
  headerAlignRight: {
    alignItems: 'flex-end',
  },
  headerAlignLeft: {
    alignItems: 'flex-start',
  },
  headerAlignCenter: {
    alignItems: 'center',
  },
  compactHeader: {
    marginBottom: 8,
    paddingHorizontal: 2,
    width: '100%',
    flexDirection: 'row',
    direction: 'ltr',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  compactTitle: {
    flexShrink: 1,
    flexGrow: 0,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    textAlign: 'right',
    writingDirection: TEXT_DIR,
  },
  compactReturnRow: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    direction: 'ltr',
  },
  compactReturn: {
    flexShrink: 0,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
    textAlign: 'left',
    letterSpacing: 0.2,
  },
  compactScrub: {
    flexShrink: 1,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  compactSpacer: {
    flexGrow: 1,
  },
  /** כותרת כמו sectionTitle בטעינה — physical-right + 20/800 */
  headerTitle: {
    ...journalPhysicalRightText,
    alignSelf: 'stretch',
    width: '100%',
    marginBottom: 8,
    fontSize: JOURNAL_TYPE.sectionTitle.fontSize,
    fontVariant: ['tabular-nums'],
    fontWeight: JOURNAL_TYPE.sectionTitle.fontWeight,
    lineHeight: JOURNAL_TYPE.sectionTitle.lineHeight,
    letterSpacing: 0.15,
  },
  headerValue: {
    alignSelf: 'stretch',
    width: '100%',
    maxWidth: '100%',
    direction: 'ltr',
    ...journalCardMetricValueStyle,
    writingDirection: 'ltr',
  },
  headerReturnRow: {
    alignSelf: 'stretch',
    width: '100%',
    maxWidth: '100%',
    marginTop: 2,
  },
  headerReturnJustifyRight: {
    justifyContent: 'flex-end',
  },
  headerReturnJustifyLeft: {
    justifyContent: 'flex-start',
  },
  headerReturnJustifyCenter: {
    justifyContent: 'center',
  },
  headerReturn: {
    fontSize: JOURNAL_TYPE.caption.fontSize,
    fontWeight: JOURNAL_TYPE.caption.fontWeight,
    lineHeight: JOURNAL_TYPE.caption.lineHeight,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  headerRange: {
    alignSelf: 'stretch',
    width: '100%',
    maxWidth: '100%',
    direction: 'ltr',
    marginTop: 4,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '500',
    writingDirection: 'ltr',
  },
  headerTextRight: {
    textAlign: 'right',
  },
  headerTextLeft: {
    textAlign: 'left',
  },
  headerTextCenter: {
    textAlign: 'center',
  },
  xAxis: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  xTick: {
    position: 'absolute',
    width: 56,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    textAlign: 'center',
  },
  periodsRow: {
    direction: UI_DIR,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    paddingTop: 6,
    gap: 8,
  },
});
