import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { appLocale } from '../../lib/i18n/locale';
import { UI_DIR, dirIcon } from '../../lib/i18n/direction';
/**
 * לוח חודשי ליומן הכלכלי (QA 15.1) — כל יום צבוע לפי עוצמת האירועים:
 * אדום = אירוע מסומן אדום, כתום = כתום, ירוק = יש אירועים רגילים.
 * לחיצה על יום מציגה מתחת ללוח את האירועים החשובים שלו, ו«פתיחת היום» עוברת אליו ברשימה.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import { DayNavBlurButton } from '../../components/ui/DayNavBlurButton';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';
import { HapticFeedback } from '../../utils/hapticFeedback';

import { PURE_WHITE, IMPORTANCE_COLORS } from '../../components/ui/designTokensStatic';
export type DayTier = 'high' | 'medium' | 'low';

export type MonthDayEvent = { id: string; title: string; time: string; tier: DayTier; country: string };

const TIER_COLORS: Record<DayTier, string> = {
  high: IMPORTANCE_COLORS.high,
  medium: IMPORTANCE_COLORS.medium,
  low: IMPORTANCE_COLORS.low,
};

function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type Props = {
  visible: boolean;
  onClose: () => void;
  selectedDate: Date;
  /** YYYY-MM-DD → אירועי היום, ממוינים (החשוב ראשון) */
  dayEvents: Record<string, MonthDayEvent[]>;
  onSelectDate: (date: Date) => void;
};

export default function EconomicMonthSheet({ visible, onClose, selectedDate, dayEvents, onSelectDate }: Props) {
  const tokens = useDesignTokens();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const [month, setMonth] = useState(() => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));

  // היום שמסומן בלוח (מציג פירוט) — לא סוגר את השיט; «פתיחת היום» עוברת אליו
  const [focusDay, setFocusDay] = useState<Date>(selectedDate);
  useEffect(() => {
    if (visible) {
      setMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
      setFocusDay(selectedDate);
    }
  }, [visible, selectedDate]);

  const todayKey = dateKey(new Date());
  const selectedKey = dateKey(focusDay);
  const focusEvents = dayEvents[selectedKey] ?? [];
  const importantCount = focusEvents.filter((e) => e.tier !== 'low').length;

  // שבוע מתחיל ביום ראשון (כמו בלוח העברי)
  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (Date | null)[] = Array.from({ length: first.getDay() }, () => null);
    for (let d = 1; d <= days; d++) out.push(new Date(month.getFullYear(), month.getMonth(), d, 12));
    while (out.length % 7) out.push(null);
    return out;
  }, [month]);

  const weekdayLabels = useMemo(() => {
    const base = new Date(2026, 10, 1, 12); // יום ראשון
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return d.toLocaleDateString(appLocale(), { weekday: 'narrow' });
    });
  }, []);

  const shiftMonth = (delta: number) => {
    void HapticFeedback.selection();
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
  };

  return (
    <BottomSheet
      isOpen={visible}
      onClose={onClose}
      snapPoints={[0.9]}
      fitContent
      enablePanDownToClose
      showHandle
      useModal
      showBrandBackground={false}
      edgeToEdge
      backgroundColor={tokens.colors.background.primary}
      topCornerRadius={tokens.borderRadius.xl}
    >
      <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.header}>
          <DayNavBlurButton onPress={() => shiftMonth(-1)} style={{ backgroundColor: tokens.colors.background.tertiary }}>
            <Ionicons name={dirIcon('chevron-forward')} size={20} color={tokens.colors.text.primary} />
          </DayNavBlurButton>
          <Text style={[styles.monthTitle, { color: tokens.colors.text.primary }]}>
            {month.toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' })}
          </Text>
          <DayNavBlurButton onPress={() => shiftMonth(1)} style={{ backgroundColor: tokens.colors.background.tertiary }}>
            <Ionicons name={dirIcon('chevron-back')} size={20} color={tokens.colors.text.primary} />
          </DayNavBlurButton>
        </View>

        <View style={styles.row}>
          {weekdayLabels.map((l, i) => (
            <Text key={i} style={[styles.weekday, { color: tokens.colors.text.tertiary }]}>{l}</Text>
          ))}
        </View>

        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={styles.row}>
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
              if (!d) return <View key={i} style={styles.cell} />;
              const key = dateKey(d);
              const tier = dayEvents[key]?.[0]?.tier;
              const color = tier ? TIER_COLORS[tier] : null;
              const isSelected = key === selectedKey;
              const isToday = key === todayKey;
              return (
                <Pressable
                  key={i}
                  style={styles.cell}
                  onPress={() => {
                    void HapticFeedback.selection();
                    setFocusDay(d);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={d.toLocaleDateString(appLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
                >
                  <View
                    style={[
                      styles.dayCircle,
                      color ? { backgroundColor: `${color}2E` } : null,
                      isToday ? { borderWidth: 1.5, borderColor: tokens.colors.text.primary } : null,
                      isSelected ? { backgroundColor: color ?? tokens.colors.text.primary } : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        { color: color ?? tokens.colors.text.primary },
                        isSelected ? { color: color ? PURE_WHITE : tokens.colors.background.primary } : null,
                      ]}
                    >
                      {d.getDate()}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}

        <View style={styles.legend}>
          {(['high', 'medium', 'low'] as DayTier[]).map((t) => (
            <View key={t} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: TIER_COLORS[t] }]} />
              <Text style={[styles.legendText, { color: tokens.colors.text.secondary }]}>
                {i18n.t(`auto.screens__News__EconomicMonthSheet.${t === 'high' ? 's1' : t === 'medium' ? 's2' : 's3'}`)}
              </Text>
            </View>
          ))}
        </View>

        {/* פירוט היום שנבחר */}
        <View style={[styles.detail, { backgroundColor: tokens.colors.background.cardSolid }]}>
          <View style={styles.detailHeader}>
            <Text style={[styles.detailTitle, { color: tokens.colors.text.primary }]}>
              {focusDay.toLocaleDateString(appLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
            <Text style={[styles.detailMeta, { color: tokens.colors.text.secondary }]}>
              {focusEvents.length === 0
                ? i18n.t('auto.screens__News__EconomicMonthSheet.s4')
                : i18n.t('auto.screens__News__EconomicMonthSheet.s5', { v0: focusEvents.length, v1: importantCount })}
            </Text>
          </View>
          {focusEvents.slice(0, 4).map((e) => (
            <View key={e.id} style={styles.eventRow}>
              <View style={[styles.eventDot, { backgroundColor: TIER_COLORS[e.tier] }]} />
              <Text style={[styles.eventTitle, { color: tokens.colors.text.primary }]} numberOfLines={1}>
                {e.title}
              </Text>
              {e.time ? (
                <Text style={[styles.eventTime, { color: tokens.colors.text.secondary }]}>{e.time}</Text>
              ) : null}
            </View>
          ))}
          {focusEvents.length > 4 ? (
            <Text style={[styles.more, { color: tokens.colors.text.tertiary }]}>
              {i18n.t('auto.screens__News__EconomicMonthSheet.s6', { v0: focusEvents.length - 4 })}
            </Text>
          ) : null}
          <Pressable
            onPress={() => {
              void HapticFeedback.selection();
              onSelectDate(focusDay);
              onClose();
            }}
            style={[styles.openDay, { backgroundColor: tokens.colors.primary.lightCta }]}
            accessibilityRole="button"
          >
            <Text style={[styles.openDayText, { color: tokens.colors.text.inverse }]}>
              {i18n.t('auto.screens__News__EconomicMonthSheet.s7')}
            </Text>
          </Pressable>
        </View>
      </View>
    </BottomSheet>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    wrap: { paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal, paddingTop: 4 },
    // עברית: אחורה מימין, קדימה משמאל (אנגלית הפוך) — כמו כל מנווטי התאריך
    header: {
      flexDirection: 'row',
      direction: UI_DIR,
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    monthTitle: { ...APP_TYPE.sectionTitle, textAlign: 'center', flex: 1, writingDirection: TEXT_DIR },
    row: { flexDirection: 'row' },
    weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', marginBottom: 6 },
    cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
    dayCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    dayText: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
    legend: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 14 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    legendDot: { width: 10, height: 10, borderRadius: 5 },
    legendText: { fontSize: 12 },
    // מרווח ברור מתגיות המקרא — הפירוט הוא בלוק נפרד
    detail: { marginTop: 28, borderRadius: 18, padding: 16, gap: 10 },
    detailHeader: { gap: 2, marginBottom: 2 },
    detailTitle: { fontSize: 16, fontWeight: '600', textAlign: 'right', writingDirection: TEXT_DIR },
    detailMeta: { fontSize: 13, textAlign: 'right', writingDirection: TEXT_DIR },
    eventRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    eventDot: { width: 8, height: 8, borderRadius: 4 },
    eventTitle: { flex: 1, fontSize: 14, textAlign: 'right', writingDirection: TEXT_DIR },
    eventTime: { fontSize: 13, fontVariant: ['tabular-nums'] },
    more: { fontSize: 12, textAlign: 'right' },
    openDay: { height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
    openDayText: { fontSize: 15, fontWeight: '600' },
  });
}
