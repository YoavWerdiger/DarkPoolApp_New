import { ROOT_DIR, UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { appLocale } from '../../lib/i18n/locale';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabase';
import UICard from '../../components/ui/UICard';
import { DayNavBlurButton } from '../../components/ui/DayNavBlurButton';
import type { Trade } from './tradeTypes';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  JOURNAL_LAYOUT,
  JOURNAL_TYPE,
  journalBodyTextStyle,
  journalCaption2Style,
  journalCaptionStyle,
  journalCardMetricValueSecondaryStyle,
  journalRow,
  journalRtlContent,
  journalSectionSubtitleStyle,
  journalSectionTitleStyle,
} from './journalLayout';

import { SkeletonLine } from '../../components/ui/SkeletonLoader';
import Animated, { FadeIn } from 'react-native-reanimated';
interface DailyPnl {
  date: string;
  pnl: number;
}

/** אלפא (סיומת RRGGBBAA) לשכבות רווח/הפסד בלוח — חזק יותר מהגרסה הקודמת (~14%) כדי שהירוק/אדום יבלטו דרך הזכוכית */
const CALENDAR_CELL_TINT_ALPHA = '65';
const CALENDAR_LEGEND_SWATCH_ALPHA = '4A';

export default function CalendarTab() {
  const DesignTokens = useDesignTokens();
  const { user } = useAuth();
  const { width: windowWidth } = useWindowDimensions();
  // TradingScreen חותך את התוכן מעל ה-safe area — כאן רק מרווח קטן (+ מקום לכפתור «הוסף טרייד»)
  const mainTabsHeight = 12;

  /** רוחב פנימי אחיד + רווחים בין עמודות — כדי שהגריד יתאים למרכז המסך בלי חפיפה */
  const gridLayout = React.useMemo(() => {
    const horizontalPad = DesignTokens.layout?.screenPadding ?? 20;
    const inner = windowWidth - horizontalPad * 2;
    /** אותו מרווח בין עמודות ובין שורות */
    const cellGap = 4;
    const dayWidth = Math.max(0, (inner - cellGap * 6) / 7);
    return { horizontalPad, inner, cellGap, dayWidth };
  }, [DesignTokens, windowWidth]);

  const styles = React.useMemo(
    () => createStyles(DesignTokens, mainTabsHeight, gridLayout),
    [DesignTokens, mainTabsHeight, gridLayout]
  );

  const [currentDate, setCurrentDate] = useState(new Date());
  const [dailyPnl, setDailyPnl] = useState<DailyPnl[]>([]);
  const [loading, setLoading] = useState(true);
  const [trades, setTrades] = useState<Trade[]>([]);

  const loadTrades = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      const year = currentDate.getFullYear();
      const month = currentDate.getMonth() + 1;

      // טעינת כל הטריידים של החודש
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      const { data, error } = await supabase
        .from('trades')
        .select('*')
        .eq('user_id', user.id)
        .gte('exit_date', startDate.toISOString())
        .lte('exit_date', endDate.toISOString())
        .order('exit_date', { ascending: true });

      if (error) throw error;

      setTrades(data || []);

      // חישוב P&L יומי
      const pnlByDate: Record<string, number> = {};
      (data || []).forEach((trade: Trade) => {
        const date = new Date(trade.exit_date).toISOString().split('T')[0];
        pnlByDate[date] = (pnlByDate[date] || 0) + trade.pnl;
      });

      // המרה למערך
      const dailyPnlArray: DailyPnl[] = Object.entries(pnlByDate).map(([date, pnl]) => ({
        date,
        pnl,
      }));

      // הוספת כל הימים של החודש (גם בלי טריידים)
      const daysInMonth = new Date(year, month, 0).getDate();
      const allDays: DailyPnl[] = [];
      for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month - 1, day).toISOString().split('T')[0];
        const existingPnl = dailyPnlArray.find((d) => d.date === date);
        allDays.push({
          date,
          pnl: existingPnl?.pnl || 0,
        });
      }

      setDailyPnl(allDays);
    } catch (error: any) {
    } finally {
      setLoading(false);
    }
  }, [user, currentDate]);

  useFocusEffect(
    useCallback(() => {
      void loadTrades();
    }, [loadTrades])
  );

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const formatCurrencyWithColor = (value: number) => {
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
    return formatted;
  };

  /**
   * מספרי P&L קצרים: 1000→$1k, 21000→$21k, מעל מיליון → $1.2M
   * מחרוזת אחת — בלי פסיקים ששוברים שורה
   */
  const formatPnlForCell = (pnl: number) => {
    if (pnl === 0) return '$0';
    const sign = pnl < 0 ? '-' : '';
    const v = Math.abs(pnl);
    if (v >= 1_000_000) {
      const m = v / 1_000_000;
      const s = m >= 10 ? m.toFixed(0) : m.toFixed(1).replace(/\.0$/, '');
      return `${sign}$${s}M`;
    }
    if (v >= 1_000) {
      const k = v / 1_000;
      const s = k % 1 < 0.05 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '');
      return `${sign}$${s}k`;
    }
    return `${sign}$${v.toFixed(0)}`;
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.getDate();
  };

  const getMonthName = (date: Date) => {
    return date.toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });
  };

  const navigateMonth = (direction: 'prev' | 'next') => {
    const newDate = new Date(currentDate);
    if (direction === 'prev') {
      newDate.setMonth(newDate.getMonth() - 1);
    } else {
      newDate.setMonth(newDate.getMonth() + 1);
    }
    setCurrentDate(newDate);
  };

  const getDayName = (dateString: string) => {
    const date = new Date(dateString);
    const dayNames = [i18n.t('auto.screens__Journal__CalendarTab.s1'), i18n.t('auto.screens__Journal__CalendarTab.s2'), i18n.t('auto.screens__Journal__CalendarTab.s3'), i18n.t('auto.screens__Journal__CalendarTab.s4'), i18n.t('auto.screens__Journal__CalendarTab.s5'), i18n.t('auto.screens__Journal__CalendarTab.s6'), i18n.t('auto.screens__Journal__CalendarTab.s7')];
    return dayNames[date.getDay()];
  };

  // יצירת מערך לוח שנה עם תאים ריקים בתחילה
  const getCalendarData = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    
    // היום הראשון בחודש
    const firstDayOfMonth = new Date(year, month, 1);
    // באיזה יום בשבוע מתחיל החודש (0=ראשון, 6=שבת)
    const startDayOfWeek = firstDayOfMonth.getDay();
    
    // מספר ימים בחודש
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    // יצירת מערך עם תאים ריקים בתחילה
    const calendarData: (DailyPnl | null)[] = [];
    
    // הוספת תאים ריקים לפני היום הראשון
    for (let i = 0; i < startDayOfWeek; i++) {
      calendarData.push(null);
    }
    
    // הוספת הימים של החודש
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = new Date(year, month, day).toISOString().split('T')[0];
      const existingPnl = dailyPnl.find(d => d.date === dateStr);
      calendarData.push({
        date: dateStr,
        pnl: existingPnl?.pnl || 0,
      });
    }
    
    return calendarData;
  };

  const calendarData = getCalendarData();

  const renderCalendarDay = ({ item, index }: { item: DailyPnl | null; index: number }) => {
    const g = gridLayout.cellGap;
    const hGap = index % 7 !== 6 ? g : 0;
    const numRows = Math.ceil(calendarData.length / 7);
    const row = Math.floor(index / 7);
    const vGap = row < numRows - 1 ? g : 0;
    const cellSize = { width: gridLayout.dayWidth, marginRight: hGap, marginBottom: vGap };

    const cellShell = (children: React.ReactNode, accent?: 'profit' | 'loss' | null) => (
      <UICard
        variant="soft"
        glassIntensity="light"
        padding="none"
        disableBlur
        style={[
          styles.calendarDay,
          cellSize,
          { borderRadius: DesignTokens.borderRadius.lg },
        ]}
        contentContainerStyle={styles.calendarDayInner}
      >
        {accent === 'profit' && (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: DesignTokens.borderRadius.lg,
                backgroundColor: `${DesignTokens.colors.success.main}${CALENDAR_CELL_TINT_ALPHA}`,
              },
            ]}
          />
        )}
        {accent === 'loss' && (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: DesignTokens.borderRadius.lg,
                backgroundColor: `${DesignTokens.colors.text.danger}${CALENDAR_CELL_TINT_ALPHA}`,
              },
            ]}
          />
        )}
        {children}
      </UICard>
    );

    if (!item) {
      return cellShell(null);
    }

    const dayNumber = formatDate(item.date);
    const dayName = getDayName(item.date);
    const hasTrades = item.pnl !== 0;
    const isProfit = item.pnl > 0;
    const isLoss = item.pnl < 0;
    const accent = isProfit ? 'profit' : isLoss ? 'loss' : null;

    return cellShell(
      <>
        <Text style={styles.dayName}>{dayName}</Text>
        <Text style={styles.dayNumber}>{dayNumber}</Text>
        {hasTrades && (
          <View style={styles.pnlIndicator} pointerEvents="none">
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
              ellipsizeMode="clip"
              allowFontScaling
              style={[
                styles.pnlText,
                isProfit && styles.pnlTextProfit,
                isLoss && styles.pnlTextLoss,
              ]}
            >
              {formatPnlForCell(item.pnl)}
            </Text>
          </View>
        )}
      </>,
      accent
    );
  };

  // חייב להיות לפני כל early return — Rules of Hooks
  const monthTotal = dailyPnl.reduce((sum, day) => sum + day.pnl, 0);
  const isMonthProfit = monthTotal >= 0;

  const monthStats = React.useMemo(() => {
    const activeDays = dailyPnl.filter((d) => d.pnl !== 0);
    if (activeDays.length === 0) return null;
    const winDays = activeDays.filter((d) => d.pnl > 0).length;
    const lossDays = activeDays.filter((d) => d.pnl < 0).length;
    const best = Math.max(...activeDays.map((d) => d.pnl));
    const worst = Math.min(...activeDays.map((d) => d.pnl));
    const tradeCount = trades.length;
    return { winDays, lossDays, best, worst, tradeCount };
  }, [dailyPnl, trades]);

  // אופטימי: הלוח (חודש, ימי שבוע, רשת) מצויר מיד — רק הסכום החודשי מחכה לנתונים.
  // בלי מסך ספינר, ובלי חזרה אליו בכל רענון (loading עולה גם ברענון כשכבר יש נתונים)
  const firstLoad = loading && trades.length === 0;

  return (
    <View style={[styles.outer, styles.rtlRoot]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: mainTabsHeight + 100 }}
        showsVerticalScrollIndicator={true}
      >
        {/* Month Header */}
        <View style={styles.monthHeaderContainer}>
          {/** מעטפת כמו ניווט תאריך ב"דיווחי רווח" (EarningsReportsTab) */}
          <UICard
            variant="soft"
            glassIntensity="light"
            padding="none"
            style={styles.monthNavCard}
            contentContainerStyle={styles.monthNavCardInner}
          >
            <View style={styles.monthHeader}>
              <DayNavBlurButton
                onPress={() => navigateMonth('prev')}
                glass
                glassIntensity="subtle"
                accessibilityLabel={i18n.t('auto.screens__Journal__CalendarTab.s9')}
              >
                <Ionicons name={dirIcon('chevron-forward')} size={20} color={DesignTokens.colors.text.primary} />
              </DayNavBlurButton>

              <View style={styles.monthInfo}>
                <Text style={styles.monthName} numberOfLines={2}>
                  {getMonthName(currentDate)}
                </Text>
                {firstLoad ? (
                  <SkeletonLine
                    lineHeight={JOURNAL_TYPE.cardSubtitle.lineHeight}
                    width={96}
                    align="center"
                    style={{ marginTop: JOURNAL_LAYOUT.cardTitleToSubtitleGap }}
                  />
                ) : (
                  <Animated.Text
                    entering={FadeIn.duration(180)}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    style={[
                      styles.monthTotalCaption,
                      isMonthProfit ? styles.monthTotalCaptionProfit : styles.monthTotalCaptionLoss,
                    ]}
                  >
                    {i18n.t('auto.screens__Journal__CalendarTab.s10', { v0: formatPnlForCell(monthTotal) })}
                  </Animated.Text>
                )}
              </View>

              <DayNavBlurButton
                onPress={() => navigateMonth('next')}
                glass
                glassIntensity="subtle"
                accessibilityLabel={i18n.t('auto.screens__Journal__CalendarTab.s11')}
              >
                <Ionicons name={dirIcon('chevron-back')} size={20} color={DesignTokens.colors.text.primary} />
              </DayNavBlurButton>
            </View>
          </UICard>
        </View>

        {/* Calendar Grid */}
        {/* כותרת ימי השבוע */}
        <View
          style={[
            styles.weekDaysHeader,
            { paddingHorizontal: gridLayout.horizontalPad, marginBottom: gridLayout.cellGap },
          ]}
        >
          {[i18n.t('auto.screens__Journal__CalendarTab.s1'), i18n.t('auto.screens__Journal__CalendarTab.s2'), i18n.t('auto.screens__Journal__CalendarTab.s3'), i18n.t('auto.screens__Journal__CalendarTab.s4'), i18n.t('auto.screens__Journal__CalendarTab.s5'), i18n.t('auto.screens__Journal__CalendarTab.s6'), i18n.t('auto.screens__Journal__CalendarTab.s7')].map((day, index) => (
            <View
              key={index}
              style={[
                styles.weekDayCell,
                { width: gridLayout.dayWidth, marginRight: index < 6 ? gridLayout.cellGap : 0 },
              ]}
            >
              <Text style={styles.weekDayText}>{day}</Text>
            </View>
          ))}
        </View>
        
        {calendarData.length === 0 ? (
          <EmptyState icon="calendar-outline" title={i18n.t('auto.screens__Journal__CalendarTab.s12')}>
          </EmptyState>
        ) : (
          <FlatList
            data={calendarData}
            renderItem={renderCalendarDay}
            keyExtractor={(item, index) => item ? item.date : `empty-${index}`}
            numColumns={7}
            contentContainerStyle={[
              styles.calendarGrid,
              { paddingHorizontal: gridLayout.horizontalPad, maxWidth: windowWidth, alignSelf: 'center' },
            ]}
            scrollEnabled={false}
          />
        )}

        {/* Legend */}
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: `${DesignTokens.colors.success.main}${CALENDAR_LEGEND_SWATCH_ALPHA}` }]} />
            <Text style={styles.legendText}>{i18n.t('auto.screens__Journal__CalendarTab.s13')}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: `${DesignTokens.colors.text.danger}${CALENDAR_LEGEND_SWATCH_ALPHA}` }]} />
            <Text style={styles.legendText}>{i18n.t('auto.screens__Journal__CalendarTab.s14')}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: DesignTokens.colors.background.cardSolid, borderColor: DesignTokens.colors.border.divider }]} />
            <Text style={styles.legendText}>{i18n.t('auto.screens__Journal__CalendarTab.s15')}</Text>
          </View>
        </View>

        {/* Monthly Stats */}
        {monthStats ? (
          <View style={{ paddingHorizontal: DesignTokens.layout?.screenPadding ?? 20, paddingBottom: 8 }}>
            <UICard variant="soft" glassIntensity="light" padding="md" style={{ marginBottom: APP_LAYOUT.stackGapSmall }}>
              <Text style={{ ...journalSectionSubtitleStyle, color: DesignTokens.colors.text.secondary, marginBottom: APP_LAYOUT.cardTitleToBodyGap }}>{i18n.t('auto.screens__Journal__CalendarTab.s16')}</Text>
              <View style={{ ...journalRow, justifyContent: 'space-between' }}>
                <View style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ ...journalCaption2Style, color: DesignTokens.colors.text.tertiary, marginBottom: 4, textAlign: 'center' }}>{i18n.t('auto.screens__Journal__CalendarTab.s17')}</Text>
                  <Text style={{ ...journalCardMetricValueSecondaryStyle, color: DesignTokens.colors.text.primary }}>{monthStats.tradeCount}</Text>
                </View>
                <View style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ ...journalCaption2Style, color: DesignTokens.colors.text.tertiary, marginBottom: 4, textAlign: 'center' }}>{i18n.t('auto.screens__Journal__CalendarTab.s18')}</Text>
                  <Text style={{ ...journalCardMetricValueSecondaryStyle, color: DesignTokens.colors.primary.main }}>{monthStats.winDays}</Text>
                </View>
                <View style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ ...journalCaption2Style, color: DesignTokens.colors.text.tertiary, marginBottom: 4, textAlign: 'center' }}>{i18n.t('auto.screens__Journal__CalendarTab.s19')}</Text>
                  <Text style={{ ...journalCardMetricValueSecondaryStyle, color: DesignTokens.colors.text.danger }}>{monthStats.lossDays}</Text>
                </View>
              </View>
              <View style={{ height: 1, backgroundColor: DesignTokens.colors.border.divider, marginVertical: 10 }} />
              <View style={{ ...journalRow, justifyContent: 'space-between' }}>
                <View style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ ...journalCaption2Style, color: DesignTokens.colors.text.tertiary, marginBottom: 4, textAlign: 'center' }}>{i18n.t('auto.screens__Journal__CalendarTab.s20')}</Text>
                  <Text style={{ ...journalCardMetricValueSecondaryStyle, color: DesignTokens.colors.primary.main }}>{formatCurrency(monthStats.best)}</Text>
                </View>
                <View style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ ...journalCaption2Style, color: DesignTokens.colors.text.tertiary, marginBottom: 4, textAlign: 'center' }}>{i18n.t('auto.screens__Journal__CalendarTab.s21')}</Text>
                  <Text style={{ ...journalCardMetricValueSecondaryStyle, color: DesignTokens.colors.text.danger }}>{formatCurrency(monthStats.worst)}</Text>
                </View>
                <View style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ ...journalCaption2Style, color: DesignTokens.colors.text.tertiary, marginBottom: 4, textAlign: 'center' }}>{i18n.t('auto.screens__Journal__CalendarTab.s22')}</Text>
                  <Text style={{ ...journalCardMetricValueSecondaryStyle, color: isMonthProfit ? DesignTokens.colors.primary.main : DesignTokens.colors.text.danger }}>
                    {isMonthProfit ? '+' : ''}{formatCurrency(monthTotal)}
                  </Text>
                </View>
              </View>
            </UICard>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const createStyles = (
  tokens: ReturnType<typeof useDesignTokens>,
  mainTabsHeight: number,
  _grid: { horizontalPad: number; inner: number; cellGap: number; dayWidth: number }
) => StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
  rtlRoot: {
    ...journalRtlContent,
  },
  outer: {
    flex: 1,
    minHeight: 0,
  },
  monthHeaderContainer: {
    paddingHorizontal: tokens.layout?.screenPadding ?? 20,
    paddingVertical: 11,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    ...journalBodyTextStyle,
    color: tokens.colors.text.secondary,
    textAlign: 'center',
  },
  /** כמו EarningsReportsTab — כרטיס blur + padding 12 */
  monthNavCard: {
    marginBottom: JOURNAL_LAYOUT.cardStackGap,
  },
  monthNavCardInner: {
    padding: JOURNAL_LAYOUT.cardPadding,
  },
  monthHeader: {
    flexDirection: 'row',
    // עברית: אחורה מימין, קדימה משמאל (אנגלית הפוך) — כמו כל מנווטי התאריך
    direction: UI_DIR,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthInfo: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  monthName: {
    fontSize: JOURNAL_TYPE.sectionTitle.fontSize,
    fontWeight: JOURNAL_TYPE.sectionTitle.fontWeight,
    lineHeight: JOURNAL_TYPE.sectionTitle.lineHeight,
    letterSpacing: JOURNAL_TYPE.sectionTitle.letterSpacing,
    color: tokens.colors.text.primary,
    direction: ROOT_DIR,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  /** שורה משנית — כמו תג "היום" בדיווח רווח */
  monthTotalCaption: {
    fontSize: JOURNAL_TYPE.cardSubtitle.fontSize,
    fontWeight: JOURNAL_TYPE.cardSubtitle.fontWeight,
    lineHeight: JOURNAL_TYPE.cardSubtitle.lineHeight,
    marginTop: JOURNAL_LAYOUT.cardTitleToSubtitleGap,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  monthTotalCaptionProfit: {
    color: tokens.colors.primary.main,
  },
  monthTotalCaptionLoss: {
    color: tokens.colors.text.danger,
  },
  weekDaysHeader: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'flex-start',
    alignItems: 'center',
    alignSelf: 'center',
    maxWidth: '100%',
  },
  weekDayCell: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  weekDayText: {
    fontSize: JOURNAL_TYPE.caption.fontSize,
    lineHeight: JOURNAL_TYPE.caption.lineHeight,
    fontWeight: JOURNAL_TYPE.caption.fontWeight,
    color: tokens.colors.text.secondary,
    textAlign: 'center',
  },
  calendarGrid: {
    paddingBottom: 0,
  },
  calendarDay: {
    aspectRatio: 1,
    overflow: 'hidden',
  },
  calendarDayInner: {
    flex: 1,
    height: '100%',
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayName: {
    fontSize: JOURNAL_TYPE.caption2.fontSize,
    lineHeight: JOURNAL_TYPE.caption2.lineHeight,
    color: tokens.colors.text.tertiary,
    marginBottom: 2,
    display: 'none',
  },
  dayNumber: {
    fontSize: JOURNAL_TYPE.cardTitle.fontSize,
    lineHeight: JOURNAL_TYPE.cardTitle.lineHeight,
    fontWeight: JOURNAL_TYPE.cardTitle.fontWeight,
    color: tokens.colors.text.primary,
    marginBottom: 1,
  },
  pnlIndicator: {
    width: '100%',
    maxWidth: '100%',
    marginTop: 2,
    paddingHorizontal: 0,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  pnlText: {
    fontSize: JOURNAL_TYPE.caption2.fontSize,
    maxWidth: '100%',
    fontWeight: JOURNAL_TYPE.caption2.fontWeight,
    textAlign: 'center',
    lineHeight: JOURNAL_TYPE.caption2.lineHeight,
  },
  pnlTextProfit: {
    color: tokens.colors.primary.main,
  },
  pnlTextLoss: {
    color: tokens.colors.text.danger,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: tokens.spacing.xl,
    gap: tokens.spacing.md,
  },
  emptyText: {
    ...journalSectionTitleStyle,
    color: tokens.colors.text.primary,
    textAlign: 'center',
  },
  legend: {
    ...journalRow,
    justifyContent: 'center',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    paddingHorizontal: tokens.layout?.screenPadding ?? tokens.spacing.xl,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.border.divider,
    marginTop: tokens.spacing.sm,
    alignSelf: 'center',
    maxWidth: '100%',
  },
  legendItem: {
    ...journalRow,
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  legendColor: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: tokens.colors.border.divider,
  },
  legendText: {
    ...journalCaptionStyle,
    color: tokens.colors.text.secondary,
  },
});

