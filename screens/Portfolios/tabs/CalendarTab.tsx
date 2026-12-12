import { ROOT_DIR, UI_DIR, dirIcon } from '../../../lib/i18n/direction';
import { GlassBackdrop, glassBg } from '../../../components/ui/GlassBackdrop';
import i18n from '../../../lib/i18n';
import { TEXT_DIR } from '../../../lib/i18n/language';
import { appLocale } from '../../../lib/i18n/locale';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { ActivityIndicator } from '../../../components/ui/AppSpinner';
import { Ionicons } from '@expo/vector-icons';
import UICard from '../../../components/ui/UICard';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { loadTrades } from '../../../services/portfolios/portfolioTradeDerive';
import type { Trade } from '../portfolioTypes';
import { toLocalDateKey } from '../../../utils/dateKeys';
import { formatCurrency } from '../utils/format';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import { CalendarCheck, CalendarX, ArrowLeftRight, Wallet } from '../../../components/ui/icons';
import { JournalStatsList } from '../components/JournalDashboard';
import {
  journalPhysicalRightText,
  journalSectionSubtitleStyle,
  journalSectionTitleStyle,
} from '../../Journal/journalLayout';

interface Props {
  portfolioId: string;
  currency: string;
  refreshKey?: number;
}

const HEB_MONTHS = [
  i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s1'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s2'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s3'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s4'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s5'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s6'),
  i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s7'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s8'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s9'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s10'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s11'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s12'),
];

const HEB_DAYS = [i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s13'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s14'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s15'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s16'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s17'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s18'), i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s19')];

const TINT_ALPHA = '65';

/** a day's P&L that fits a calendar cell: colour carries the sign (minus kept for losses), 35k / 1.2M */
function compactDayPnl(pnl: number): string {
  const a = Math.abs(pnl);
  const sign = pnl < 0 ? '−' : '';
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1)}M`;
  if (a >= 10_000) return `${sign}${Math.round(a / 1000)}k`;
  if (a >= 1000) return `${sign}${(a / 1000).toFixed(1)}k`;
  return `${sign}${Math.round(a)}`;
}

export default function CalendarTab({ portfolioId, currency, refreshKey }: Props) {
  const tokens = useDesignTokens();
  const { width: windowWidth } = useWindowDimensions();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<{ y: number; m: number }>(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        setLoading(true);
        const data = await loadTrades(portfolioId, 'CLOSED');
        if (!cancel) {
          setTrades(data.filter((t) => t.exit_date != null));
        }
      } catch (err) {
        console.error('loadTrades calendar:', err);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [portfolioId, refreshKey]);

  /** מפת yyyy-mm-dd → סיכום יומי */
  const dailyPnl = useMemo(() => {
    const map = new Map<string, { pnl: number; count: number }>();
    for (const t of trades) {
      if (!t.exit_date) continue;
      const key = toLocalDateKey(new Date(t.exit_date));
      const cur = map.get(key) ?? { pnl: 0, count: 0 };
      cur.pnl += t.profit_loss ?? 0;
      cur.count += 1;
      map.set(key, cur);
    }
    return map;
  }, [trades]);

  const monthlyTotal = useMemo(() => {
    let sum = 0;
    let count = 0;
    let wins = 0;
    let losses = 0;
    for (const [key, v] of dailyPnl) {
      const [y, m] = key.split('-').map(Number);
      if (y === cursor.y && m - 1 === cursor.m) {
        sum += v.pnl;
        count += v.count;
        if (v.pnl > 0) wins += 1;
        else if (v.pnl < 0) losses += 1;
      }
    }
    return { sum, tradeCount: count, winDays: wins, lossDays: losses };
  }, [dailyPnl, cursor]);

  const grid = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const cells: Array<{ day: number; key: string } | null> = [];
    for (let i = 0; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(cursor.y, cursor.m, d);
      cells.push({ day: d, key: toLocalDateKey(date) });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [cursor]);

  const gridLayout = useMemo(() => {
    /** PortfolioDetailScreen מוסיף paddingHorizontal: 16 על כל הטאב; הכרטיסיה מוסיפה padding נוסף */
    const screenPad = 16;
    const cardPad = 14;
    const inner = windowWidth - screenPad * 2 - cardPad * 2;
    const cellGap = 6;
    const dayWidth = Math.floor((inner - cellGap * 6) / 7);
    return { cellGap, dayWidth };
  }, [windowWidth]);

  const goPrev = useCallback(() => {
    setCursor((c) => {
      const m = c.m - 1;
      return m < 0 ? { y: c.y - 1, m: 11 } : { y: c.y, m };
    });
    setSelectedDay(null);
  }, []);
  const goNext = useCallback(() => {
    setCursor((c) => {
      const m = c.m + 1;
      return m > 11 ? { y: c.y + 1, m: 0 } : { y: c.y, m };
    });
    setSelectedDay(null);
  }, []);

  const selectedDayTrades = useMemo(() => {
    if (!selectedDay) return [];
    return trades
      .filter((t) => t.exit_date && toLocalDateKey(new Date(t.exit_date)) === selectedDay)
      .sort(
        (a, b) =>
          new Date(b.exit_date!).getTime() - new Date(a.exit_date!).getTime()
      );
  }, [selectedDay, trades]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, paddingTop: 4, direction: UI_DIR },
        loading: { paddingVertical: 60, alignItems: 'center' },
        empty: {
          alignItems: 'center',
          paddingVertical: 60,
          gap: 8,
          direction: UI_DIR,
        },
        emptyTitle: {
          ...journalSectionTitleStyle,
          color: tokens.colors.text.primary,
          textAlign: 'center',
        },
        emptyText: {
          ...journalSectionSubtitleStyle,
          color: tokens.colors.text.tertiary,
          textAlign: 'center',
          paddingHorizontal: 30,
        },
        navRow: {
          flexDirection: 'row',
          /** כמו Journal: ב־rtlRoot בלי LTR הכפתורים מתהפכים / אחד נחתך */
          direction: ROOT_DIR,
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 10,
          gap: 8,
        },
        navBtn: {
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: glassBg(tokens.colors.background.tertiary),
          flexShrink: 0,
        },
        monthTitle: {
          flex: 1,
          minWidth: 0,
          fontSize: journalSectionTitleStyle.fontSize,
          fontWeight: journalSectionTitleStyle.fontWeight,
          lineHeight: journalSectionTitleStyle.lineHeight,
          color: tokens.colors.text.primary,
          direction: ROOT_DIR,
          textAlign: 'center',
          writingDirection: TEXT_DIR,
        },
        mainCard: {
          overflow: 'hidden',
          marginBottom: 12,
        },
        cardPadding: {
          padding: 16,
        },
        divider: {
          height: 1,
          backgroundColor: tokens.colors.border.divider,
          marginVertical: 12,
        },
        /* מתחת לכרטיס הלוח (12) — יחד 40 כמו sectionGap בין סקשנים */
        monthStats: {
          marginTop: 28,
        },
        dayHeaderRow: {
          flexDirection: 'row',
          marginBottom: 4,
        },
        dayHeaderCell: {
          alignItems: 'center',
          justifyContent: 'center',
        },
        dayHeaderText: {
          fontSize: 12,
          fontWeight: '600',
          lineHeight: 16,
          color: tokens.colors.text.tertiary,
          writingDirection: TEXT_DIR,
          textAlign: 'center',
        },
        gridRow: {
          flexDirection: 'row',
        },
        cell: {
          aspectRatio: 1,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: 3,
          paddingHorizontal: 2,
        },
        cellEmpty: {
          backgroundColor: 'transparent',
        },
        cellDefault: {
          backgroundColor: tokens.colors.background.tertiary,
        },
        cellSelected: {
          borderWidth: 2,
          borderColor: tokens.colors.text.primary,
        },
        // מספרים קריאים: יום 14, P&L 11 (מתכווץ רק כשהמספר ארוך)
        cellDay: {
          fontSize: 14,
          lineHeight: 17,
          fontWeight: '600',
          fontVariant: ['tabular-nums'],
          color: tokens.colors.text.primary,
          writingDirection: 'ltr',
          textAlign: 'center',
        },
        cellPnl: {
          fontSize: 11,
          lineHeight: 13,
          fontWeight: '700',
          marginTop: 1,
          fontVariant: ['tabular-nums'],
          writingDirection: 'ltr',
          textAlign: 'center',
        },
        selectedHeader: {
          marginTop: 18,
          flexDirection: 'row',
          alignItems: 'baseline',
          justifyContent: 'flex-start',
          gap: 10,
          width: '100%',
        },
        selectedTitle: {
          ...journalSectionTitleStyle,
          color: tokens.colors.text.primary,
        },
        selectedSub: {
          fontSize: 12,
          fontWeight: '600',
          writingDirection: 'ltr',
          textAlign: 'right',
        },
        tradeRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-start',
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderRadius: 14,
          backgroundColor: tokens.colors.background.tertiary,
          marginTop: 8,
          gap: 10,
        },
        tradeSymbol: {
          fontSize: 14,
          fontWeight: '700',
          color: tokens.colors.text.primary,
          flex: 1,
          writingDirection: 'ltr',
          textAlign: 'right',
        },
        tradeDirPill: {
          paddingHorizontal: 7,
          paddingVertical: 2,
          borderRadius: 8,
          borderWidth: 0,
        },
        tradeDirText: {
          fontSize: 10,
          fontWeight: '700',
          ...journalPhysicalRightText,
          textAlign: 'center',
        },
        tradePnl: {
          fontSize: 13,
          fontWeight: '700',
          writingDirection: 'ltr',
          textAlign: 'right',
        },
      }),
    [tokens]
  );

  // בטעינה — לוח השנה האמיתי (חודש, ניווט, ימים ורשת) בלי נתוני רווח/הפסד, וסטטיסטיקות החודש עם ערכים בשלד
  // בלי עסקאות — לוח שנה ריק רגיל (ניווט חודשים, ימים ורשת), בלי פלייסהולדר

  const monthName = `${HEB_MONTHS[cursor.m]} ${cursor.y}`;
  const totalColor =
    monthlyTotal.sum > 0
      ? tokens.colors.primary.main
      : monthlyTotal.sum < 0
        ? tokens.colors.text.danger
        : tokens.colors.text.secondary;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.root}>
      <UICard
        variant="soft"
        glassIntensity="light"
        padding="none"
        style={styles.mainCard}
      >
        <View style={styles.cardPadding}>
          <View style={styles.navRow}>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => {
                void HapticFeedback.impactLight();
                goPrev();
              }}
              accessibilityLabel={i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s22')}
            >
              <GlassBackdrop interactive />
              <Ionicons pointerEvents="none"
                name={dirIcon('chevron-back')}
                size={20}
                color={tokens.colors.text.primary}
              />
            </TouchableOpacity>
            <Text style={styles.monthTitle} numberOfLines={1}>
              {monthName}
            </Text>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => {
                void HapticFeedback.impactLight();
                goNext();
              }}
              accessibilityLabel={i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s23')}
            >
              <GlassBackdrop interactive />
              <Ionicons pointerEvents="none"
                name={dirIcon('chevron-forward')}
                size={20}
                color={tokens.colors.text.primary}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.dayHeaderRow}>
            {HEB_DAYS.map((d, i) => (
              <View
                key={i}
                style={[
                  styles.dayHeaderCell,
                  {
                    width: gridLayout.dayWidth,
                    marginStart: i === 0 ? 0 : gridLayout.cellGap,
                  },
                ]}
              >
                <Text style={styles.dayHeaderText}>{d}</Text>
              </View>
            ))}
          </View>

          {Array.from({ length: Math.ceil(grid.length / 7) }).map((_, rowIdx) => (
            <View
              key={rowIdx}
              style={[styles.gridRow, { marginBottom: gridLayout.cellGap }]}
            >
              {grid.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell, colIdx) => {
                if (!cell) {
                  return (
                    <View
                      key={colIdx}
                      style={[
                        styles.cell,
                        styles.cellEmpty,
                        {
                          width: gridLayout.dayWidth,
                          marginStart: colIdx === 0 ? 0 : gridLayout.cellGap,
                        },
                      ]}
                    />
                  );
                }
                const data = dailyPnl.get(cell.key);
                const pnl = data?.pnl ?? 0;
                const bg =
                  data == null || pnl === 0
                    ? tokens.colors.background.tertiary
                    : pnl > 0
                      ? `${tokens.colors.primary.main}${TINT_ALPHA}`
                      : `${tokens.colors.text.danger}${TINT_ALPHA}`;
                const isSelected = selectedDay === cell.key;
                return (
                  <TouchableOpacity
                    key={colIdx}
                    onPress={() => {
                      void HapticFeedback.selection();
                      setSelectedDay(isSelected ? null : cell.key);
                    }}
                    activeOpacity={0.7}
                    style={[
                      styles.cell,
                      {
                        width: gridLayout.dayWidth,
                        marginStart: colIdx === 0 ? 0 : gridLayout.cellGap,
                        backgroundColor: bg,
                      },
                      isSelected && styles.cellSelected,
                    ]}
                  >
                    <Text style={styles.cellDay}>{cell.day}</Text>
                    {data ? (
                      <Text
                        style={[
                          styles.cellPnl,
                          {
                            color:
                              pnl > 0
                                ? tokens.colors.primary.main
                                : pnl < 0
                                  ? tokens.colors.text.danger
                                  : tokens.colors.text.tertiary,
                          },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                      >
                        {compactDayPnl(pnl)}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      </UICard>

      {/* רק כשיש עסקאות בחודש — בלי שלד בטעינה (הבהב לשנייה מתחת ללוח כשאין עסקאות) */}
      {monthlyTotal.tradeCount > 0 ? (
        <JournalStatsList
          title={i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s24')}
          style={styles.monthStats}
          loading={loading}
          cells={[
            { icon: Wallet, label: i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s25'), value: formatCurrency(monthlyTotal.sum, currency), color: totalColor },
            { icon: ArrowLeftRight, label: i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s26'), value: String(monthlyTotal.tradeCount), color: tokens.colors.text.primary },
            { icon: CalendarCheck, label: i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s27'), value: String(monthlyTotal.winDays), color: tokens.colors.primary.main },
            { icon: CalendarX, label: i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s28'), value: String(monthlyTotal.lossDays), color: tokens.colors.text.danger },
          ]}
        />
      ) : null}

      {selectedDay && selectedDayTrades.length > 0 ? (
        <View>
          <View style={styles.selectedHeader}>
            <Text style={styles.selectedTitle}>
              {new Date(selectedDay).toLocaleDateString(appLocale(), {
                day: '2-digit',
                month: 'long',
              })}
            </Text>
            <Text
              style={[
                styles.selectedSub,
                {
                  color:
                    (dailyPnl.get(selectedDay)?.pnl ?? 0) >= 0
                      ? tokens.colors.primary.main
                      : tokens.colors.text.danger,
                },
              ]}
            >
              {formatCurrency(dailyPnl.get(selectedDay)?.pnl ?? 0, currency)}
            </Text>
          </View>
          {selectedDayTrades.map((t) => {
            const isLong = t.direction === 'long';
            const accent = isLong
              ? tokens.colors.primary.main
              : tokens.colors.text.danger;
            const pnl = t.profit_loss ?? 0;
            const pnlColor =
              pnl > 0
                ? tokens.colors.primary.main
                : pnl < 0
                  ? tokens.colors.text.danger
                  : tokens.colors.text.secondary;
            return (
              <View key={t.id} style={styles.tradeRow}>
                <Text style={styles.tradeSymbol}>{t.symbol}</Text>
                <View
                  style={[
                    styles.tradeDirPill,
                    {
                      borderColor: `${accent}66`,
                      backgroundColor: `${accent}1F`,
                    },
                  ]}
                >
                  <Text style={[styles.tradeDirText, { color: accent }]}>
                    {isLong ? i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s29') : i18n.t('auto.screens__Portfolios__tabs__CalendarTab.s30')}
                  </Text>
                </View>
                <Text style={[styles.tradePnl, { color: pnlColor }]}>
                  {formatCurrency(pnl, t.currency)}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </ScrollView>
  );
}
