import { ROOT_DIR, UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { appLocale } from '../../lib/i18n/locale';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  Animated,
  TextInput,
  ScrollView,
} from 'react-native';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { Ionicons } from '@expo/vector-icons';
import { Sun, Moon, ChevronUp, Search } from '../../components/ui/icons';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import UICard from '../../components/ui/UICard';
import UIButton from '../../components/ui/UIButton';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';
import { formFieldShellStyle } from '../../components/ui/formControl';
import { DayNavBlurButton } from '../../components/ui/DayNavBlurButton';
import { TickerLogo, prefetchTickerLogos } from '../../components/ui/TickerLogo';
import { SkeletonBox, SkeletonLine } from '../../components/ui/SkeletonLoader';
import EarningsService, { EarningsReport } from '../../services/earningsService';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import { sessionPillColors, SESSION_ACCENT } from './sessionPillColors';
import { useTheme } from '../../context/ThemeContext';
import type { ScrollViewInstance } from 'react-native';

import { NEUTRAL_GRAY } from '../../components/ui/designTokensStatic';
// ניקוי סימבול לתצוגה — מסיר סיומת ".US" ומינוס מתחילת הקוד. משותף עם התצוגה היומית.
export function getSymbolDisplay(code: string | null | undefined): string {
  let cleanCode = String(code ?? '').replace('.US', '');
  if (cleanCode.startsWith('-')) cleanCode = cleanCode.substring(1);
  return cleanCode.trim();
}

function normalizeTiming(value: string | null | undefined): 'BeforeMarket' | 'AfterMarket' | null {
  if (!value) return null;
  const lower = String(value).toLowerCase();
  if (lower.includes('before') || lower.includes('pre-market') || lower.includes('premarket') || lower.includes('bmo')) {
    return 'BeforeMarket';
  }
  if (lower.includes('after') || lower.includes('post-market') || lower.includes('postmarket') || lower.includes('amc')) {
    return 'AfterMarket';
  }
  return null;
}

function formatReportDayLabel(reportDate: string): { dayLabel: string; dateLabel: string } {
  const d = new Date(`${reportDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) {
    return { dayLabel: reportDate, dateLabel: '' };
  }
  return {
    dayLabel: d.toLocaleDateString(appLocale(), { weekday: 'long' }),
    dateLabel: d.toLocaleDateString(appLocale(), { day: 'numeric', month: 'long', year: 'numeric' }),
  };
}

// מבנה נתונים ליום בודד בשבוע (Mon..Fri)
export interface WeekDay {
  dateKey: string;
  date: Date;
  dayLabel: string; // "יום שני"
  dateLabel: string; // "27 ביולי"
  before: EarningsReport[];
  after: EarningsReport[];
  isToday: boolean;
  /** היום כבר נשלף מהשרת — עד אז סקלטון, לא «אין דיווחים» */
  loaded: boolean;
}

const PRE_COLOR = SESSION_ACCENT.before; // זהב — מסחר מוקדם
const POST_COLOR = SESSION_ACCENT.after; // כחול — מסחר מאוחר
const TILE_LOGO = 40;
/** טבעת תוצאה סביב הלוגו — באותו צבע של הפס בתצוגה היומית (report.percent) */
const RESULT_RING = 2.5;
const RESULT_RING_GAP = 1.5;

function resultRingColor(
  report: EarningsReport,
  colors: { primary: { main: string }; danger: { main: string } },
): string | null {
  const pct = report.percent;
  if (pct == null || !Number.isFinite(Number(pct)) || Number(pct) === 0) return null;
  return Number(pct) > 0 ? colors.primary.main : colors.danger.main;
}
const TILE_WIDTH = 56;

function getTimingMeta(value: string | null | undefined): {
  label: string;
  color: string;
  icon: typeof Sun;
} {
  const n = normalizeTiming(value);
  if (n === 'BeforeMarket') return { label: i18n.t('auto.screens__News__EarningsWeeklyView.s1'), color: PRE_COLOR, icon: Sun };
  if (n === 'AfterMarket') return { label: i18n.t('auto.screens__News__EarningsWeeklyView.s2'), color: POST_COLOR, icon: Moon };
  return { label: value?.trim() || i18n.t('auto.screens__News__EarningsWeeklyView.s3'), color: NEUTRAL_GRAY, icon: Sun };
}

// אריח לוגו בודד — memo כדי למנוע רינדור מחדש של עשרות אריחים.
const LogoTile = memo(function LogoTile({
  report,
  onPress,
}: {
  report: EarningsReport;
  onPress: (report: EarningsReport) => void;
}) {
  const DesignTokens = useDesignTokens();
  const symbol = getSymbolDisplay(report.code);
  const ring = resultRingColor(report, DesignTokens.colors);
  const ringOuter = TILE_LOGO + (RESULT_RING + RESULT_RING_GAP) * 2;
  return (
    <Pressable
      onPress={() => onPress(report)}
      style={tileStyles.tile}
      accessibilityRole="button"
      accessibilityLabel={symbol}
    >
      <View
        style={[
          tileStyles.logoRing,
          {
            width: ringOuter,
            height: ringOuter,
            borderRadius: ringOuter / 2,
            borderWidth: RESULT_RING,
            borderColor: ring ?? 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          },
        ]}
      >
        <TickerLogo symbol={symbol} size={TILE_LOGO} />
      </View>
      <Text
        numberOfLines={1}
        style={[tileStyles.tileText, { color: DesignTokens.colors.text.secondary }]}
      >
        {symbol}
      </Text>
    </Pressable>
  );
});

/** סקלטון ליום שעוד נטען — אריחי לוגו + טיקר כמו LogoTile */
const DayTilesSkeleton = memo(function DayTilesSkeleton() {
  return (
    <View style={weekStyles.tilesWrap}>
      {Array.from({ length: 5 }, (_, i) => (
        <View key={i} style={tileStyles.tile}>
          <SkeletonBox width={TILE_LOGO} height={TILE_LOGO} borderRadius={TILE_LOGO / 2} />
          <SkeletonBox width={32} height={10} borderRadius={5} style={{ marginTop: APP_LAYOUT.cardMetricLabelToValueGap }} />
        </View>
      ))}
    </View>
  );
});

// שורת תוצאת חיפוש — כרטיס זכוכית רך (3xl = 30) למראה פרימיום מעוגל
/** שורת תוצאת חיפוש בטעינה — אותם מידות ומרווחים כמו SearchResultRow */
const SearchResultRowSkeleton = memo(function SearchResultRowSkeleton({ last }: { last: boolean }) {
  const DesignTokens = useDesignTokens();
  const outer = 40 + (RESULT_RING + RESULT_RING_GAP) * 2;
  return (
    <View
      style={[
        searchStyles.resultCardContent,
        searchStyles.resultRow,
        !last && { borderBottomWidth: 1, borderBottomColor: DesignTokens.colors.border.divider },
      ]}
    >
      <View style={[searchStyles.logoWrap, { width: outer, height: outer, alignItems: 'center', justifyContent: 'center' }]}>
        <SkeletonBox width={40} height={40} borderRadius={20} />
      </View>
      <View style={searchStyles.resultMain}>
        <SkeletonLine lineHeight={APP_TYPE.cardTitle.lineHeight} width={56} box={14} align="flex-end" />
        <SkeletonLine
          lineHeight={APP_TYPE.cardSubtitle.lineHeight}
          width={120}
          box={11}
          align="flex-end"
          style={{ marginTop: APP_LAYOUT.cardTitleToSubtitleGap }}
        />
        <SkeletonLine
          lineHeight={APP_TYPE.caption.lineHeight}
          width={90}
          box={10}
          align="flex-end"
          style={{ marginTop: APP_LAYOUT.cardTitleToSubtitleGap }}
        />
      </View>
      <SkeletonBox width={78} height={24} borderRadius={12} style={{ marginRight: 12 }} />
    </View>
  );
});

const SearchResultRow = memo(function SearchResultRow({
  report,
  onPress,
  last,
}: {
  report: EarningsReport;
  onPress: (report: EarningsReport) => void;
  /** השורה האחרונה בכרטיס — בלי קו מפריד */
  last?: boolean;
}) {
  const DesignTokens = useDesignTokens();
  const symbol = getSymbolDisplay(report.code || report.ticker || '');
  const companyName = (report.company_name || report.asset_name || '').trim();
  const { dayLabel, dateLabel } = formatReportDayLabel(report.report_date);
  const timing = getTimingMeta(report.before_after_market || report.report_time);
  const TimingIcon = timing.icon;
  const searchLogoSize = 40;
  const searchRing = resultRingColor(report, DesignTokens.colors);
  const searchRingOuter = searchLogoSize + (RESULT_RING + RESULT_RING_GAP) * 2;
  const now = new Date();
  const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const isToday = report.report_date === todayLocal;
  const rtl = DesignTokens.rtlText;

  // שורה בתוך כרטיס אחד מקובץ (טופו: רשימה = כרטיס עם שורות וקווים מפרידים, לא כרטיס לכל פריט)
  return (
    <Pressable
      onPress={() => onPress(report)}
      // style רגיל (לא פונקציה) — בצורת פונקציה השורה איבדה את ה-row ונפרסה לגובה
      style={[
        searchStyles.resultCardContent,
        searchStyles.resultRow,
        !last && { borderBottomWidth: 1, borderBottomColor: DesignTokens.colors.border.divider },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${symbol} ${dayLabel} ${timing.label}`}
    >
        <View
          style={[
            searchStyles.logoWrap,
            {
              width: searchRingOuter,
              height: searchRingOuter,
              borderRadius: searchRingOuter / 2,
              borderWidth: RESULT_RING,
              borderColor: searchRing ?? 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
          ]}
        >
          <TickerLogo symbol={symbol} size={searchLogoSize} />
        </View>
        <View style={searchStyles.resultMain}>
          <View style={searchStyles.resultTitleRow}>
            <Text
              style={[
                searchStyles.resultSymbol,
                rtl,
                { color: DesignTokens.colors.text.primary },
              ]}
              numberOfLines={1}
            >
              {symbol}
            </Text>
            {isToday ? (
              <View
                style={[
                  searchStyles.todayPill,
                  {
                    backgroundColor: DesignTokens.colors.background.primary,
                  },
                ]}
              >
                <Text style={[searchStyles.todayPillText, { color: DesignTokens.colors.text.primary }]}>{i18n.t('auto.screens__News__EarningsWeeklyView.s4')}</Text>
              </View>
            ) : null}
          </View>
          {companyName ? (
            <Text
              style={[
                searchStyles.resultCompany,
                rtl,
                { color: DesignTokens.colors.text.secondary },
              ]}
              numberOfLines={1}
            >
              {companyName}
            </Text>
          ) : null}
          <Text
            style={[
              searchStyles.resultWhen,
              rtl,
              { color: DesignTokens.colors.text.secondary },
            ]}
            numberOfLines={1}
          >
            {dayLabel}
            {dateLabel ? ` · ${dateLabel}` : ''}
          </Text>
        </View>
        <View
          style={[
            searchStyles.timingPill,
            {
              backgroundColor: `${timing.color}18`,
            },
          ]}
        >
          {/* row-reverse: המלל קודם (ימין) והאייקון אחריו */}
          <Text style={[searchStyles.timingText, { color: timing.color }]} numberOfLines={1}>
            {timing.label}
          </Text>
          <TimingIcon size={12} color={timing.color} strokeWidth={2.2} />
        </View>
    </Pressable>
  );
});

// כותרת תת-סקשן בסגנון SectionDivider (קווים + גלולה זכוכית) — מותאם לכרטיס יום.
const SubSectionHeader: React.FC<{
  label: string;
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  color: string;
  isFirst?: boolean;
}> = ({ label, icon: Icon, color, isFirst = false }) => {
  const { isDarkMode } = useTheme();
  // צבע האייקון קובע את הסשן (זהב = מוקדם, כחול = מאוחר)
  const c = sessionPillColors(color === POST_COLOR ? 'after' : 'before', isDarkMode);
  return (
    <View style={[weekStyles.subHeader, !isFirst && weekStyles.subHeaderSpaced]}>
      <View
        style={[
          weekStyles.subHeaderPill,
          { backgroundColor: c.background },
        ]}
      >
        <Icon size={14} color={c.icon} strokeWidth={2.2} />
        <Text style={[weekStyles.subHeaderText, { color: c.text, fontWeight: '600' }]}>
          {label}
        </Text>
      </View>
    </View>
  );
};

// כרטיס יום בודד — memo כדי למנוע רינדור של ימים שלא השתנו.
const DayCard = memo(function DayCard({
  day,
  onReportPress,
}: {
  day: WeekDay;
  onReportPress: (report: EarningsReport) => void;
}) {
  const DesignTokens = useDesignTokens();
  const total = day.before.length + day.after.length;
  const hasBefore = day.before.length > 0;
  const hasAfter = day.after.length > 0;

  return (
      <UICard
        variant="soft"
        padding="md"
      style={weekStyles.dayCard}
      contentContainerStyle={weekStyles.dayCardContent}
    >
      <View style={weekStyles.dayHeader}>
        <Text style={[weekStyles.dayName, { color: DesignTokens.colors.text.primary }]}>
          {day.dayLabel}
        </Text>
        {day.isToday ? (
            <View
              style={[
                weekStyles.todayPill,
                {
                  backgroundColor: DesignTokens.colors.background.primary,
                },
              ]}
            >
              <Text style={[weekStyles.todayPillText, { color: DesignTokens.colors.text.primary }]}>{i18n.t('auto.screens__News__EarningsWeeklyView.s4')}</Text>
            </View>
          ) : null}
        <Text style={[weekStyles.dayDate, { color: DesignTokens.colors.text.secondary }]}>
          {day.dateLabel}
        </Text>
      </View>

      {total === 0 && !day.loaded ? (
        <DayTilesSkeleton />
      ) : total === 0 ? (
        <View style={weekStyles.emptyDay}>
          <Text style={[weekStyles.emptyDayText, { color: DesignTokens.colors.text.secondary }]}>{i18n.t('auto.screens__News__EarningsWeeklyView.s5')}</Text>
        </View>
      ) : (
        <>
          {hasBefore ? (
            <View style={weekStyles.subSection}>
              <SubSectionHeader
                label={i18n.t('auto.screens__News__EarningsWeeklyView.s1')}
                icon={Sun}
                color={PRE_COLOR}
                isFirst
              />
              <View style={weekStyles.tilesWrap}>
                {day.before.map((report, idx) => (
                  <LogoTile key={`${report.id}-${idx}`} report={report} onPress={onReportPress} />
                ))}
              </View>
            </View>
          ) : null}
          {hasAfter ? (
            <View style={weekStyles.subSection}>
              <SubSectionHeader
                label={i18n.t('auto.screens__News__EarningsWeeklyView.s2')}
                icon={Moon}
                color={POST_COLOR}
                isFirst={!hasBefore}
              />
              <View style={weekStyles.tilesWrap}>
                {day.after.map((report, idx) => (
                  <LogoTile key={`${report.id}-${idx}`} report={report} onPress={onReportPress} />
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}
    </UICard>
  );
});

export interface EarningsWeeklyViewProps {
  weekDays: WeekDay[];
  weekLabel: string;
  isCurrentWeek: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onReportPress: (report: EarningsReport) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onGoToCurrentWeek: () => void;
  bottomPad: number;
}

/**
 * weekKey שעבורו כבר בוצעה גלילה אוטומטית — מודול-level כדי לשרוד remount
 * (מעבר daily↔weekly) ולא לגלול שוב באותו שבוע.
 */
let autoScrolledWeekKey: string | null = null;

const SEARCH_DEBOUNCE_MS = 300;

const EarningsWeeklyView: React.FC<EarningsWeeklyViewProps> = ({
  weekDays,
  weekLabel,
  isCurrentWeek,
  refreshing,
  onRefresh,
  onReportPress,
  onPrevWeek,
  onNextWeek,
  onGoToCurrentWeek,
  bottomPad,
}) => {
  const refreshRing = useRefreshRing();
  const DesignTokens = useDesignTokens();
  const screenPad = APP_LAYOUT.screenPaddingHorizontal;
  const listRef = useRef<FlatList<WeekDay>>(null);
  const searchListRef = useRef<ScrollViewInstance>(null);
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const scrollButtonOpacity = useRef(new Animated.Value(0)).current;
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchResults, setSearchResults] = useState<EarningsReport[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchReqIdRef = useRef(0);

  const isSearchMode = debouncedQuery.trim().length > 0;

  // Debounce לקלט החיפוש (~300ms)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // שליפת תוצאות מה-DB (טווח רחב — לא רק השבוע המוצג)
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q) {
      searchReqIdRef.current += 1;
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }
    const reqId = ++searchReqIdRef.current;
    setSearchLoading(true);
    void (async () => {
      const rows = await EarningsService.searchReports(q, { limit: 25 });
      if (searchReqIdRef.current !== reqId) return;
      setSearchResults(rows);
      setSearchLoading(false);
    })();
  }, [debouncedQuery]);

  const clearSearch = useCallback(() => {
    searchReqIdRef.current += 1;
    setSearchQuery('');
    setDebouncedQuery('');
    setSearchResults([]);
    setSearchLoading(false);
  }, []);

  const weekKey = weekDays[0]?.dateKey ?? '';

  const totalWeekReports = useMemo(
    () => weekDays.reduce((sum, d) => sum + d.before.length + d.after.length, 0),
    [weekDays],
  );

  /** אינדקס יעד לגלילה: היום אם יש ב-Mon–Fri; בסופ״ש של השבוע הנוכחי — שישי (4). */
  const todayScrollIndex = useMemo(() => {
    if (!isCurrentWeek || weekDays.length === 0) return -1;
    const todayIdx = weekDays.findIndex((d) => d.isToday);
    if (todayIdx >= 0) return todayIdx;
    // Sat/Sun: אין עמודת «היום» — נוחתים על שישי של השבוע הנוכחי
    return Math.min(4, weekDays.length - 1);
  }, [isCurrentWeek, weekDays]);

  // מיקום אמיתי של כל כרטיס יום (נמדד ב-onLayout של התא) — בלי getItemLayout, scrollToIndex
  // ניחש לפי ממוצע גובה ונחת על יום אחר (QA 14.2)
  const cellOffsetsRef = useRef<Record<number, number>>({});
  const CellRenderer = useMemo(
    () =>
      function DayCell({ index, onLayout, ...rest }: any) {
        return (
          <View
            {...rest}
            onLayout={(e) => {
              cellOffsetsRef.current[index] = e.nativeEvent.layout.y;
              onLayout?.(e);
            }}
          />
        );
      },
    [],
  );

  const scrollDayToTop = useCallback((index: number, animated: boolean) => {
    const y = cellOffsetsRef.current[index];
    if (typeof y === 'number') {
      listRef.current?.scrollToOffset({ offset: Math.max(0, y), animated });
      return;
    }
    listRef.current?.scrollToIndex({
      index,
      animated,
      viewPosition: 0,
    });
  }, []);

  // גוללים רק אחרי שכל ימי השבוע נטענו — אחרת גובה השלדים שונה מהכרטיסים האמיתיים והמיקום זז
  const weekLoaded = weekDays.length > 0 && weekDays.every((d) => d.loaded);

  // לוגואים של כל השבוע לדיסק מראש — הגריד לא נטען לוגו־אחרי־לוגו (QA 14.3)
  const weekSymbolsKey = useMemo(
    () => weekDays.flatMap((d) => [...d.before, ...d.after].map((r) => getSymbolDisplay(r.code))).join(","),
    [weekDays],
  );
  useEffect(() => {
    if (!weekSymbolsKey) return;
    prefetchTickerLogos(weekSymbolsKey.split(','));
  }, [weekSymbolsKey]);

  const handleScrollToIndexFailed = useCallback(
    (info: { index: number; highestMeasuredFrameIndex: number; averageItemLength: number }) => {
      const offset = Math.max(0, info.averageItemLength * info.index);
      listRef.current?.scrollToOffset({ offset, animated: false });
      requestAnimationFrame(() => {
        setTimeout(() => {
          scrollDayToTop(info.index, true);
        }, 50);
      });
    },
    [scrollDayToTop],
  );

  const scheduleScrollToToday = useCallback(() => {
    if (isSearchMode) return;
    if (!isCurrentWeek || !weekKey || weekDays.length === 0 || !weekLoaded) return;
    const targetIndex = todayScrollIndex;
    if (targetIndex < 0) return;

    // חד־פעמי לכל weekKey — לא חוזר ב-FAB / remount / refresh
    if (autoScrolledWeekKey === weekKey) return;

    // שני (אינדקס 0) — כבר בראש; מסמנים בלי לגלול
    if (targetIndex === 0) {
      autoScrolledWeekKey = weekKey;
      return;
    }

    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }

    // מסמנים רק אחרי ה-timeout (Strict Mode: cleanup מבטל, הריצה השנייה תזמן שוב)
    // 260ms — אחרי שהכרטיסים המלאים נמדדו
    scrollTimerRef.current = setTimeout(() => {
      scrollTimerRef.current = null;
      autoScrolledWeekKey = weekKey;
      scrollDayToTop(targetIndex, true);
    }, 260);
  }, [isSearchMode, isCurrentWeek, weekKey, weekDays.length, weekLoaded, todayScrollIndex, scrollDayToTop]);

  // יציאה מהשבוע הנוכחי / שינוי שבוע — מבטלים טיימר תלוי (הנעילה נשארת לפי weekKey)
  useEffect(() => {
    if (!isCurrentWeek || isSearchMode) {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    }
  }, [isCurrentWeek, isSearchMode]);

  // כניסה לשבוע הנוכחי — גלילה לכרטיס היום / שישי (פעם אחת ל-weekKey)
  useEffect(() => {
    if (!isCurrentWeek || isSearchMode) return;
    scheduleScrollToToday();
    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, [isCurrentWeek, isSearchMode, weekKey, weekDays.length, weekLoaded, todayScrollIndex, scheduleScrollToToday]);

  // איפוס כפתור גלילה לראש במעבר ל/ממצב חיפוש
  useEffect(() => {
    setShowScrollToTop(false);
    scrollButtonOpacity.setValue(0);
  }, [isSearchMode, scrollButtonOpacity]);

  const handleScroll = useCallback(
    (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      const offsetY = event.nativeEvent.contentOffset.y;
      const shouldShow = offsetY > 300;
      if (shouldShow !== showScrollToTop) {
        setShowScrollToTop(shouldShow);
        Animated.timing(scrollButtonOpacity, {
          toValue: shouldShow ? 1 : 0,
          duration: 200,
          useNativeDriver: true,
        }).start();
      }
    },
    [showScrollToTop, scrollButtonOpacity],
  );

  const scrollToTop = useCallback(() => {
    if (isSearchMode) {
      searchListRef.current?.scrollTo({ y: 0, animated: true });
    } else {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    }
  }, [isSearchMode]);

  const renderSearchBar = useCallback(
    () => (
      <View style={{ paddingHorizontal: screenPad, paddingTop: APP_LAYOUT.stackGapSmall }}>
        {/* שדה חיפוש של הטופו — כמו ב«חקור» וב«טיקרים» (formFieldShellStyle, 52) */}
        <View
          style={[
            formFieldShellStyle({ tokens: DesignTokens, focused: false, multiline: false }),
            { borderRadius: DesignTokens.borderRadius.search },
          ]}
        >
          <View
            style={{
              flexDirection: 'row-reverse',
              alignItems: 'center',
              paddingHorizontal: 16,
              minHeight: 52,
              gap: APP_LAYOUT.stackGapSmall,
            }}
          >
            {searchQuery.length > 0 ? (
              <TouchableOpacity
                onPress={clearSearch}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={i18n.t('auto.screens__News__EarningsWeeklyView.s6')}
              >
                <Ionicons name="close-circle" size={20} color={DesignTokens.colors.text.tertiary} />
              </TouchableOpacity>
            ) : (
              <View style={{ width: 20 }} />
            )}
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={i18n.t('auto.screens__News__EarningsWeeklyView.s7')}
              placeholderTextColor={DesignTokens.colors.text.tertiary}
                style={{
                  flex: 1,
                  ...APP_TYPE.body,
                  color: DesignTokens.colors.text.primary,
                  textAlign: 'right',
                  writingDirection: TEXT_DIR,
                  paddingVertical: 8,
                }}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              clearButtonMode="never"
              accessibilityLabel={i18n.t('auto.screens__News__EarningsWeeklyView.s8')}
            />
            {searchLoading && isSearchMode ? (
              <ActivityIndicator size="small" color={DesignTokens.colors.text.tertiary} />
            ) : (
              <Ionicons name="search" size={18} color={DesignTokens.colors.text.secondary} />
            )}
          </View>
        </View>
      </View>
    ),
    [screenPad, searchQuery, clearSearch, DesignTokens, searchLoading, isSearchMode],
  );

  const renderWeekNavigator = useCallback(
    () => (
      <View style={{ paddingHorizontal: screenPad, paddingTop: APP_LAYOUT.stackGapSmall, paddingBottom: APP_LAYOUT.componentGap }}>
        <UICard
          variant="soft"
          padding="none"
          style={{
            borderRadius: DesignTokens.borderRadius.full,
            overflow: 'hidden',
            paddingVertical: APP_LAYOUT.stackGapSmall,
            paddingHorizontal: APP_LAYOUT.stackGapSmall,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              // כמו המנווט היומי: עברית — אחורה מימין, קדימה משמאל; אנגלית הפוך
              direction: UI_DIR,
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            {/* שני הכפתורים לפי ערכת הנושא — כמו בפריסה היומית */}
            <DayNavBlurButton onPress={onPrevWeek} style={{ backgroundColor: DesignTokens.colors.background.primary }} accessibilityLabel={i18n.t('auto.screens__News__EarningsWeeklyView.s9')}>
              <Ionicons name={dirIcon('chevron-forward')} size={20} color={DesignTokens.colors.text.primary} />
            </DayNavBlurButton>

            <View style={{ alignItems: 'center', flex: 1, paddingHorizontal: 10 }}>
              <Text
                style={{
                  ...APP_TYPE.cardTitle,
                  color: DesignTokens.colors.text.primary,
                  textAlign: 'center',
                }}
                numberOfLines={2}
              >
                {weekLabel}
              </Text>
              <Text
                style={{
                  ...APP_TYPE.caption,
                  color: DesignTokens.colors.text.secondary,
                  marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
                }}
              >
                {isCurrentWeek ? i18n.t('auto.screens__News__EarningsWeeklyView.s10') : i18n.t('auto.screens__News__EarningsWeeklyView.s11', { v0: totalWeekReports })}
              </Text>
            </View>

            <DayNavBlurButton onPress={onNextWeek} style={{ backgroundColor: DesignTokens.colors.background.primary }} accessibilityLabel={i18n.t('auto.screens__News__EarningsWeeklyView.s12')}>
              <Ionicons name={dirIcon('chevron-back')} size={20} color={DesignTokens.colors.text.primary} />
            </DayNavBlurButton>
          </View>
        </UICard>
      </View>
    ),
    [screenPad, DesignTokens, onPrevWeek, onNextWeek, weekLabel, isCurrentWeek, totalWeekReports],
  );

  const renderItem = useCallback(
    ({ item }: { item: WeekDay }) => <DayCard day={item} onReportPress={onReportPress} />,
    [onReportPress],
  );


  const renderSearchEmpty = useCallback(() => {
    if (searchLoading) {
      // אותו כרטיס תוצאות — שורות בשלד (לוגו בטבעת, טיקר · חברה · מועד, פיל התזמון)
      return (
        <View pointerEvents="none">
          <UICard variant="soft" padding="none" style={{ marginHorizontal: screenPad }} contentContainerStyle={{ paddingHorizontal: APP_LAYOUT.cardPadding }}>
            {[0, 1, 2, 3, 4].map((i, _, arr) => (
              <SearchResultRowSkeleton key={i} last={i === arr.length - 1} />
            ))}
          </UICard>
        </View>
      );
    }
    return (
      <View style={searchStyles.emptyWrap}>
        <Search size={32} color={DesignTokens.colors.text.secondary} strokeWidth={1.8} />
        <Text style={[searchStyles.emptyTitle, { color: DesignTokens.colors.text.primary }]}>{i18n.t('auto.screens__News__EarningsWeeklyView.s14')}</Text>
        <Text style={[searchStyles.emptySubtitle, { color: DesignTokens.colors.text.secondary }]}>{i18n.t('auto.screens__News__EarningsWeeklyView.s15')}</Text>
      </View>
    );
  }, [searchLoading, DesignTokens, screenPad]);

  const showCurrentWeekFab = !isCurrentWeek && !isSearchMode;

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {/* חיפוש + ניווט שבוע דביקים מחוץ ל-FlatList (כמו ניווט יומי) */}
      {renderSearchBar()}
      {!isSearchMode ? renderWeekNavigator() : null}

      {isSearchMode ? (
        <ScrollView
          ref={searchListRef}
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: APP_LAYOUT.componentGap,
            paddingBottom: bottomPad,
            flexGrow: searchResults.length === 0 ? 1 : undefined,
          }}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {searchResults.length === 0 ? (
            renderSearchEmpty()
          ) : (
            // כרטיס אחד עם שורות — כמו רשימות אחרות בטופו
            <UICard variant="soft" padding="none" style={{ marginHorizontal: screenPad }} contentContainerStyle={{ paddingHorizontal: APP_LAYOUT.cardPadding }}>
              {searchResults.map((item, index) => (
                <SearchResultRow
                  key={`${item.id}-${item.report_date}-${index}`}
                  report={item}
                  onPress={onReportPress}
                  last={index === searchResults.length - 1}
                />
              ))}
            </UICard>
          )}
        </ScrollView>
      ) : (
        <><FlatList onLayout={refreshRing.onLayout}
          ref={listRef}
          data={weekDays}
          keyExtractor={(item) => item.dateKey}
          renderItem={renderItem}
          CellRendererComponent={CellRenderer}
          style={{ flex: 1 }}
          refreshControl={
            <RefreshControl hideNative
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={DesignTokens.colors.success.main}
              colors={[DesignTokens.colors.success.main]}
            />
          }
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: bottomPad }}
          onScroll={chainRing(refreshRing.onScroll, handleScroll)}
          onScrollToIndexFailed={handleScrollToIndexFailed}
          scrollEventThrottle={16}
          initialNumToRender={5}
          maxToRenderPerBatch={5}
          windowSize={7}
          removeClippedSubviews={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        /><RefreshRing ring={refreshRing} /></>
      )}

      {showCurrentWeekFab && (
        <View style={weekStyles.fabWrap} pointerEvents="box-none">
          <UIButton
            title={i18n.t('auto.screens__News__EarningsWeeklyView.s10')}
            variant="primary"
            onPress={onGoToCurrentWeek}
          />
        </View>
      )}

      {/* כפתור גלילה לראש — מיקום כמו צ'אט (ימין תחתון), זכוכית UICard glass/light, גודל 44 */}
      {showScrollToTop && (
        <Animated.View
          style={{
            position: 'absolute',
            bottom: showCurrentWeekFab ? 16 + 72 : 16,
            right: 12,
            width: 44,
            height: 44,
            opacity: scrollButtonOpacity,
            transform: [
              {
                scale: scrollButtonOpacity.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.8, 1],
                }),
              },
            ],
            zIndex: 1000,
          }}
          pointerEvents="auto"
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            {/* צבע כפתור ה-CTA של ערכת הנושא (כמו UIButton primary / כפתור הגלילה בקורס) */}
            <Pressable
              onPress={scrollToTop}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.screens__News__EarningsWeeklyView.s16')}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: DesignTokens.colors.primary.lightCta,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <ChevronUp size={22} color={DesignTokens.colors.text.inverse} strokeWidth={2.4} />
            </Pressable>
          </View>
        </Animated.View>
      )}
    </View>
  );
};

const tileStyles = StyleSheet.create({
  tile: {
    width: TILE_WIDTH,
    alignItems: 'center',
  },
  logoRing: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: {
    marginTop: APP_LAYOUT.cardMetricLabelToValueGap,
    ...APP_TYPE.caption,
    textAlign: 'center',
    maxWidth: TILE_WIDTH,
  },
});

const searchStyles = StyleSheet.create({
  resultRow: {
    paddingVertical: APP_LAYOUT.cardTitleToBodyGap + 2,
  },
  resultCardContent: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    width: '100%',
  },
  logoWrap: {
    flexShrink: 0,
    marginLeft: 12,
  },
  resultMain: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  resultTitleRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    maxWidth: '100%',
  },
  resultSymbol: {
    flexShrink: 1,
    ...APP_TYPE.cardTitle,
  },
  resultCompany: {
    ...APP_TYPE.cardSubtitle,
    marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
    maxWidth: '100%',
  },
  resultWhen: {
    marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
    ...APP_TYPE.caption,
  },
  todayPill: {
    flexShrink: 0,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
    borderWidth: 0,
    marginLeft: APP_LAYOUT.stackGapSmall,
  },
  todayPillText: {
    ...APP_TYPE.cardMetricLabel,
    textAlign: 'center',
  },
  timingPill: {
    flexShrink: 0,
    marginRight: 12,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 24,
    borderRadius: 9999,
    borderWidth: 0,
    maxWidth: 118,
  },
  timingText: {
    ...APP_TYPE.caption,
    textAlign: 'center',
    flexShrink: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
    paddingVertical: 48,
  },
  emptyTitle: {
    ...APP_TYPE.sectionTitle,
    textAlign: 'center',
    marginTop: APP_LAYOUT.componentGap,
  },
  emptySubtitle: {
    ...APP_TYPE.cardSubtitle,
    textAlign: 'center',
    marginTop: APP_LAYOUT.groupLabelToContent,
  },
});

const weekStyles = StyleSheet.create({
  dayCard: {
    marginHorizontal: APP_LAYOUT.screenPaddingHorizontal,
    marginBottom: APP_LAYOUT.cardStackGap,
    borderRadius: UI_CARD_RADIUS,
  },
  dayCardContent: {
    alignItems: 'center',
    width: '100%',
  },
  dayHeader: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayName: {
    ...APP_TYPE.cardTitle,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  dayDate: {
    ...APP_TYPE.cardSubtitle,
    width: '100%',
    textAlign: 'center',
    marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
  },
  todayPill: {
    height: 22,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 9999,
    marginTop: APP_LAYOUT.cardMetricLabelToValueGap,
    marginBottom: APP_LAYOUT.cardTitleToSubtitleGap,
  },
  todayPillText: {
    ...APP_TYPE.cardMetricLabel,
    textAlign: 'center',
  },
  emptyDay: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: APP_LAYOUT.cardTitleToBodyGap,
    paddingHorizontal: 4,
    gap: APP_LAYOUT.cardTitleToBodyGap,
  },
  emptyDayText: {
    ...APP_TYPE.cardBody,
    textAlign: 'center',
  },
  subSection: {
    width: '100%',
    alignItems: 'center',
  },
  subHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 10,
  },
  // אותו מרווח מעל ומתחת — הכותרת במרכז בין שתי הקבוצות
  subHeaderSpaced: {
    marginTop: 10,
  },
  subHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 9999,
    marginHorizontal: APP_LAYOUT.stackGapSmall,
  },
  subHeaderText: {
    ...APP_TYPE.groupLabel,
    textAlign: 'center',
  },
  tilesWrap: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'flex-start',
    columnGap: APP_LAYOUT.cardTitleToBodyGap,
    rowGap: APP_LAYOUT.cardTitleToBodyGap,
  },
  fabWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingBottom: APP_LAYOUT.componentGap,
    zIndex: 40,
  },
});

export default memo(EarningsWeeklyView);
