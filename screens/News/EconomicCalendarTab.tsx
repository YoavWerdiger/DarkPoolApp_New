import { ROOT_DIR, UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
import { legacyAlert } from '../../utils/appDialog';
import ShareDestinationSheet from '../../components/share/ShareDestinationSheet';
import { buildEconomicEventAttachment } from '../../types/shareableEntity';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { EconomicCalendarListSkeleton } from '../../components/ui/SkeletonLoader';
import { HapticFeedback } from '../../utils/hapticFeedback';
import EconomicMonthSheet, { type DayTier, type MonthDayEvent } from './EconomicMonthSheet';
import { EconomicEvent } from '../../services/economicCalendarService';
type EconEvent = EconomicEvent;
import { supabase } from '../../lib/supabase';
import { queryClient } from '../../lib/queryClient';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { getIndicatorExplanation } from '../../utils/economicIndicatorExplanations';
import { translateEconomicEventNameSmart } from '../../utils/economicEventTranslations';
import UICard from '../../components/ui/UICard';
import UIButton from '../../components/ui/UIButton';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import { DayNavBlurButton } from '../../components/ui/DayNavBlurButton';
import { formatEconomicDisplayValue, parseEconomicNumber } from '../../utils/economicNumberFormat';
import {
  APP_TYPE,
  appPhysicalRightText,
} from '../../components/ui/appType';
import {
  isTaxonomyFlaggedEvent,
  matchEconomicFlagTier,
  resolveEconomicEventImportance,
  type EconomicImportance,
} from '../../utils/economicEventImportance';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import { EmptyState } from '../../components/ui/EmptyState';

import { PURE_WHITE, IMPORTANCE_COLORS } from '../../components/ui/designTokensStatic';
/** חלון קצר אחרי זמן האירוע — מציגים "עכשיו" לפני מעבר לקאונטדאון הבא. */
const COUNTDOWN_GRACE_MS = 45_000;

function parseEventTimeParts(time: string): { h: number; m: number; s: number } {
  const parts = (time || '00:00').split(':').map((p) => Number(p) || 0);
  return { h: parts[0] || 0, m: parts[1] || 0, s: parts[2] || 0 };
}

function getEventDateOnDay(day: Date, time: string): Date {
  const { h, m, s } = parseEventTimeParts(time);
  const d = new Date(day);
  d.setHours(h, m, s, 0);
  return d;
}

/** פורמט קומפקטי לבייג': MM:SS מתחת לשעה, H:MM:SS מעל. */
function formatEventCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return i18n.t('auto.screens__News__EconomicCalendarTab.s1');
  const totalSec = Math.floor(remainingMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** הקאונטדאון מתעדכן כל שנייה רק כאן — לא כל הטאב והרשימה (פריט 50) */
function LiveCountdown({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <>{formatEventCountdown(at - now)}</>;
}

/**
 * האירוע העתידי הקרוב ביותר להיום — אותה כוונה כמו גלילה ל־nearest,
 * עם דיוק שניות + חלון "עכשיו" קצר אחרי הזמן.
 */
/** YYYY-MM-DD לפי השעון המקומי — toISOString נותן תאריך UTC (בלילה בישראל = אתמול) */
function localDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function findCountdownTarget(
  list: EconEvent[],
  day: Date,
  now: Date,
): { index: number; at: number } | null {
  if (list.length === 0) return null;
  if (day.toDateString() !== now.toDateString()) return null;

  for (let i = 0; i < list.length; i++) {
    // דוח שכבר פורסם (יש תוצאה) — אין לו קאונטדאון
    if (String(list[i].actual ?? '').trim()) continue;
    const eventAt = getEventDateOnDay(day, list[i].time);
    const remaining = eventAt.getTime() - now.getTime();
    if (remaining > -COUNTDOWN_GRACE_MS) {
      return { index: i, at: eventAt.getTime() };
    }
  }
  return null;
}

function displayImportance(event: EconEvent): EconomicImportance {
  const fallback = (event.importance as EconomicImportance) || 'low';
  return resolveEconomicEventImportance(
    event.title || '',
    fallback,
    event.description || '',
    event.category || '',
  );
}

/** פס צד: רק טקסונומיית אדום/כתום — לא importance גולמי של הספק. */
function stripFlagImportance(event: EconEvent): EconomicImportance {
  // תיאורי Benzinga ארוכים יוצרים התאמות שווא; משתמשים בתיאור רק אם קצר (סוג EODHD)
  const shortDesc =
    (event.description || '').length > 0 && (event.description || '').length < 80
      ? event.description
      : undefined;
  const tier = matchEconomicFlagTier(event.title, event.category, shortDesc);
  if (tier === 'red') return 'high';
  if (tier === 'orange') return 'medium';
  return 'low';
}

const EconomicEventCard: React.FC<{
  event: EconEvent;
  onPress: (event: EconEvent) => void;
  /** לחיצה ארוכה — «העבר» לקבוצות צ׳אט */
  onLongPress?: (event: EconEvent) => void;
  /** קאונטדאון חי לאירוע הקרוב ביותר בלבד — מחליף את בייג' השעה. */
  /** זמן האירוע (ms) אם זה האירוע הקרוב — מציג קאונטדאון חי */
  countdownAt?: number;
}> = ({
  event,
  onPress,
  onLongPress,
  countdownAt,
}) => {
  const DesignTokens = useDesignTokens();
  
  const getImportanceColor = (importance: string) => {
    switch (importance) {
      case 'high':
        return DesignTokens.colors.danger.main; // 🔴 אדום
      case 'medium':
        // כתום אמיתי — warning.main של הערכה זהוב מדי לחשיבות בינונית
        return IMPORTANCE_COLORS.medium; // 🟠 כתום
      case 'low':
      default:
        return DesignTokens.colors.border.primary; // נייטרלי — לא דגל
    }
  };

  const stripEmojis = (text: string) => {
    return text
      .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  const importanceColor = getImportanceColor(stripFlagImportance(event));
  // תרגום שם האירוע לעברית
  const translatedTitle = translateEconomicEventNameSmart(event.title || '');
  const cleanTitle = stripEmojis(translatedTitle);
  const importanceLevel = stripFlagImportance(event);
  // דגל צבעוני אחרי שם הדוח — רק לחשיבות אדומה/כתומה
  const showFlag = importanceLevel === 'high' || importanceLevel === 'medium';

  // The result against the forecast — or, without one (the official sources publish none), against
  // the previous release: colour says better / worse, the arrow and the line say which way and vs what
  const actualVerdict = (() => {
    const actual = parseEconomicNumber(event.actual);
    const forecast = parseEconomicNumber(event.forecast);
    const vsForecast = isFinite(forecast);
    const base = vsForecast ? forecast : parseEconomicNumber(event.previous);
    if (!isFinite(actual) || !isFinite(base)) return null;
    if (actual === base) {
      return { color: DesignTokens.colors.text.primary, up: null as boolean | null, caption: i18n.t(vsForecast ? 'auto.screens__News__EconomicCalendarTab.vInline' : 'auto.screens__News__EconomicCalendarTab.vSame') };
    }
    const up = actual > base;
    // Higher is worse for unemployment, jobless claims and crude inventories (as trading calendars color them)
    const higherIsWorse = /unemployment|jobless|claims|\bU6\b|crude oil inventor|cushing|crude oil stock/i.test(event.title || '');
    const better = higherIsWorse ? !up : up;
    return {
      color: better ? DesignTokens.colors.primary.main : DesignTokens.colors.danger.main,
      up,
      caption: i18n.t(
        vsForecast
          ? up ? 'auto.screens__News__EconomicCalendarTab.vAboveForecast' : 'auto.screens__News__EconomicCalendarTab.vBelowForecast'
          : up ? 'auto.screens__News__EconomicCalendarTab.vAbovePrev' : 'auto.screens__News__EconomicCalendarTab.vBelowPrev',
      ),
    };
  })();
  const getActualColor = (): string => actualVerdict?.color ?? DesignTokens.colors.text.primary;

  const screenPad = APP_LAYOUT.screenPaddingHorizontal;
  const cardRadius = UI_CARD_RADIUS;
  const cardPad = APP_LAYOUT.cardPadding;
  // פס חשיבות עבה יותר — אדום/כתום ברורים במבט ראשון
  const accentW = 4;
  return (
    <Pressable
      onPress={() => onPress(event)}
      onLongPress={onLongPress ? () => onLongPress(event) : undefined}
      delayLongPress={350}
      style={{ marginHorizontal: screenPad, marginBottom: APP_LAYOUT.cardStackGap }}
    >
      <UICard
        variant="soft"
        padding="none"
        disableBlur
        style={{
          overflow: 'hidden',
          borderRadius: cardRadius,
        }}
      >
        {/*
          פס חשיבות כ־flex sibling (לא absolute) — כמו דיווחי רווח:
          לא חופף טקסט, פינות מעוגלות נחתכות ע״י overflow של הכרטיס.
          LTR Yoga: תוכן ואז פס → פס פיזי מימין.
        */}
        <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
          <View
            style={{
              flex: 1,
              alignItems: 'flex-end',
              paddingVertical: cardPad,
              paddingLeft: cardPad,
              paddingRight: cardPad,
            }}
          >
            {/* שורה עליונה - זמן וכותרת (RTL: זמן משמאל, כותרת מימין) */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <Text
                style={{
                  ...APP_TYPE.cardTitle,
                  color: DesignTokens.colors.text.primary,
                  ...appPhysicalRightText,
                  flex: 1,
                  marginRight: APP_LAYOUT.cardTitleToBodyGap,
                }}
                numberOfLines={2}
              >
                {cleanTitle}
                {showFlag ? (
                  <Text>
                    {'  '}
                    <Ionicons name="flag" size={15} color={importanceColor} />
                  </Text>
                ) : null}
              </Text>
              <View
                style={{
                  // קאונטדאון לדוח הקרוב — רקע אדום שבולט; שעה רגילה — רקע הקנבס
                  // שעה רגילה — בצבע ה-CTA של ערכת הנושא
                  backgroundColor: countdownAt != null
                    ? DesignTokens.colors.danger.main
                    : DesignTokens.colors.primary.lightCta,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: DesignTokens.borderRadius.full,
                  flexShrink: 0,
                }}
              >
                <Text
                  style={{
                    ...APP_TYPE.cardMetricLabel,
                    color: countdownAt != null ? PURE_WHITE : DesignTokens.colors.text.inverse,
                    textAlign: 'center',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {countdownAt != null ? <LiveCountdown at={countdownAt} /> : event.time}
                </Text>
              </View>
            </View>

            {/* בלוק ערכים ויזואלי – ללא מסגרות, עם פסי הפרדה */}
            {(event.actual || event.forecast || event.previous) && (
              <View style={{ marginTop: APP_LAYOUT.cardTitleToBodyGap, width: '100%' }}>
                <View
                  style={{
                    height: 1,
                    backgroundColor: DesignTokens.colors.border.divider,
                    marginBottom: APP_LAYOUT.cardTitleToBodyGap,
                  }}
                />

                {/* סדר קריאה (מימין לשמאל): תחזית → תוצאה → קודם */}
                <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-start', width: '100%' }}>
                  {[
                    event.forecast
                      ? { key: 'forecast', label: i18n.t('auto.screens__News__EconomicCalendarTab.s2'), value: event.forecast, color: DesignTokens.colors.text.primary }
                      : null,
                    event.actual
                      ? { key: 'actual', label: i18n.t('auto.screens__News__EconomicCalendarTab.s3'), value: event.actual, color: getActualColor() }
                      : null,
                    event.previous
                      ? { key: 'previous', label: i18n.t('auto.screens__News__EconomicCalendarTab.s4'), value: event.previous, color: DesignTokens.colors.text.secondary }
                      : null,
                  ]
                    .filter((c): c is { key: string; label: string; value: string; color: string } => !!c)
                    .map((col, i) => (
                      <React.Fragment key={col.key}>
                        {i > 0 ? (
                          <View
                            style={{
                              width: 1,
                              height: 34,
                              backgroundColor: DesignTokens.colors.border.divider,
                              marginHorizontal: 8,
                              alignSelf: 'flex-start',
                            }}
                          />
                        ) : null}
                        <View style={{ flex: 1, alignItems: 'center' }}>
                          <Text
                            style={{
                              ...APP_TYPE.cardMetricLabel,
                              color: DesignTokens.colors.text.secondary,
                              marginBottom: APP_LAYOUT.cardTitleToSubtitleGap,
                              textAlign: 'center',
                            }}
                          >
                            {col.label}
                          </Text>
                          {col.key === 'actual' ? (
                            <>
                              {/* The result: same type as the other values, in its colour (better / worse), the arrow gives the direction */}
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                {actualVerdict?.up != null ? (
                                  <Ionicons name={actualVerdict.up ? 'caret-up' : 'caret-down'} size={11} color={col.color} />
                                ) : null}
                                <Text
                                  style={{
                                    // Same type as «קודם» / «תחזית» — only the colour and the arrow differ
                                    ...APP_TYPE.cardBody,
                                    fontWeight: APP_TYPE.cardTitle.fontWeight,
                                    color: col.color,
                                    textAlign: 'center',
                                    fontVariant: ['tabular-nums'],
                                  }}
                                >
                                  {formatEconomicDisplayValue(col.value, event.title)}
                                </Text>
                              </View>
                            </>
                          ) : (
                            <Text
                              style={{
                                ...APP_TYPE.cardBody,
                                fontWeight: APP_TYPE.cardTitle.fontWeight,
                                color: col.color,
                                textAlign: 'center',
                                fontVariant: ['tabular-nums'],
                              }}
                            >
                              {formatEconomicDisplayValue(col.value, event.title)}
                            </Text>
                          )}
                        </View>
                      </React.Fragment>
                    ))}
                </View>
              </View>
            )}
          </View>

          <View
            style={{
              width: accentW,
              alignSelf: 'stretch',
              backgroundColor: importanceColor,
            }}
          />
        </View>
      </UICard>
    </Pressable>
  );
};

type EconomicCalendarTabProps = {
  /** מפוש (economic_result): לפתוח את האירוע אחרי טעינה טרייה מהשרת */
  openEventId?: string | null;
  onOpenEventConsumed?: () => void;
  /** לוח חודשי — נשלט מכפתור בכותרת המסך (כמו תצוגה שבועית בדיווחי רווח) */
  monthOpen?: boolean;
  onMonthOpenChange?: (open: boolean) => void;
};

export default function EconomicCalendarTab({
  openEventId = null,
  onOpenEventConsumed,
  monthOpen: monthOpenProp,
  onMonthOpenChange,
}: EconomicCalendarTabProps = {}) {
  const refreshRing = useRefreshRing();
  const DesignTokens = useDesignTokens();
  const isFocused = useIsFocused();
  const screenPad = APP_LAYOUT.screenPaddingHorizontal;
  // זריעה אופטימית מה-cache (נטען מהדיסק בהפעלה קרה) — רינדור מיידי
  const [events, setEvents] = useState<EconEvent[]>(
    () => queryClient.getQueryData<EconEvent[]>(appQueryKeys.economicEvents) ?? []
  );
  const [filteredEvents, setFilteredEvents] = useState<EconEvent[]>([]);
  // מטמון ריק (טעינה קודמת שנכשלה) לא נחשב — אחרת אין סקלטון ומוצג «יום שקט» בזמן הטעינה
  const [loading, setLoading] = useState(
    () => !queryClient.getQueryData<EconEvent[]>(appQueryKeys.economicEvents)?.length
  );
  const [refreshing, setRefreshing] = useState(false);
  const [selectedImportance, setSelectedImportance] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [selectedTimeframe, setSelectedTimeframe] = useState<'today' | 'week'>('week');
  
  // תצוגה יומית חדשה
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [monthOpenLocal, setMonthOpenLocal] = useState(false);
  const monthOpen = monthOpenProp ?? monthOpenLocal;
  const setMonthOpen = (open: boolean) => {
    if (onMonthOpenChange) onMonthOpenChange(open);
    else setMonthOpenLocal(open);
  };
  // לכל יום — האירועים (לצביעה ולפירוט בלוח החודשי): קודם אדום/כתום, אחר כך לפי שעה
  const monthDayEvents = useMemo(() => {
    const rank: Record<DayTier, number> = { low: 1, medium: 2, high: 3 };
    const out: Record<string, MonthDayEvent[]> = {};
    for (const e of events) {
      const key = String(e.date || '').slice(0, 10);
      if (!key) continue;
      const tier = stripFlagImportance(e) as DayTier;
      let time = '';
      if (e.time) {
        const d = getEventDateOnDay(new Date(key + 'T12:00:00'), e.time);
        if (!Number.isNaN(d.getTime())) {
          time = d.toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit', hour12: false });
        }
      }
      (out[key] ??= []).push({ id: String(e.id), title: e.title || '', time, tier, country: e.country || '' });
    }
    for (const k of Object.keys(out)) {
      out[k].sort((a, b) => rank[b.tier] - rank[a.tier] || a.time.localeCompare(b.time));
    }
    return out;
  }, [events]);
  const [dailyEvents, setDailyEvents] = useState<EconEvent[]>([]);
  /** טיק לשנייה — מפעיל קאונטדאון חי לאירוע הקרוב בהיום. */
  const [nowMs, setNowMs] = useState(() => Date.now());
  
  // Ref לגלילה לאירוע הקרוב ביותר
  const dailyEventsListRef = useRef<FlashListRef<any>>(null);
  // מונע גלילה כפולה לאותו תוכן; מתאפס כשעוזבים את היום
  const autoScrolledForKeyRef = useRef<string | null>(null);

  // פונקציות ניווט יומי
  const goToPreviousDay = () => {
    void HapticFeedback.impactLight();
    const previousDay = new Date(selectedDate);
    previousDay.setDate(selectedDate.getDate() - 1);
    setSelectedDate(previousDay);
  };

  const goToNextDay = () => {
    void HapticFeedback.impactLight();
    const nextDay = new Date(selectedDate);
    nextDay.setDate(selectedDate.getDate() + 1);
    setSelectedDate(nextDay);
  };

  const goToToday = useCallback(() => {
    void HapticFeedback.medium();
    autoScrolledForKeyRef.current = null;
    setSelectedDate(new Date());
  }, []);

  const isSelectedToday = selectedDate.toDateString() === new Date().toDateString();

  // קאונטדאון חי — טיק כל שנייה רק כשמסתכלים על היום והטאב בפוקוס
  useEffect(() => {
    if (!isFocused || !isSelectedToday) return;
    setNowMs(Date.now());
    // רק בוחר מי האירוע הקרוב — הספירה עצמה ב-LiveCountdown
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [isFocused, isSelectedToday]);

  const countdownTarget = useMemo(
    () => findCountdownTarget(dailyEvents, selectedDate, new Date(nowMs)),
    [dailyEvents, selectedDate, nowMs],
  );

  const fabBottomInset = DesignTokens.spacing.lg;
  const listBottomPad = isSelectedToday ? DesignTokens.spacing.md : fabBottomInset + 68;

  const fabStyles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: 'center',
          paddingBottom: fabBottomInset,
          zIndex: 40,
        },
      }),
    [fabBottomInset],
  );

  // אדום/כתום לפי טקסונומיה, או high/medium שכבר ב-DB
  const isCriticalEvent = useCallback((event: EconEvent): boolean => {
    const importance = displayImportance(event);
    if (importance === 'high' || importance === 'medium') return true;
    return isTaxonomyFlaggedEvent(event.title, event.description, event.category);
  }, []);

  // פילטור אירועים לפי יום נבחר עם תיקון שעה
  const filterEventsByDate = useCallback(() => {
    const selectedDateStr = localDateStr(selectedDate); // YYYY-MM-DD מקומי
    // פילטור חכם: דיווחים מ-00:00 עד 06:00 שייכים ליום הקודם
    // דיווחים מ-06:00 והלאה שייכים ליום הנוכחי
    let eventsForDay = events.filter(event => {
      const eventDate = event.date;
      const eventTime = event.time || '00:00';
      
      // אם התאריך תואם בדיוק
      if (eventDate === selectedDateStr) {
        // בדיקה אם זה דיווח מוקדם (מ-00:00 עד 06:00) שצריך להיות מיוחס ליום הקודם
        const [hours, minutes] = eventTime.split(':').map(Number);
        const eventHour = hours * 60 + minutes;
        const cutoffHour = 6 * 60; // 06:00
        
        if (eventHour <= cutoffHour) {
          // זה דיווח מוקדם - בדוק אם צריך להיות מיוחס ליום הקודם
          const selectedDateObj = new Date(selectedDate);
          const previousDay = new Date(selectedDateObj);
          previousDay.setDate(selectedDateObj.getDate() - 1);
          
          return false; // לא להציג אותו ביום הנוכחי
        }
        
        return true; // דיווח רגיל ביום הנוכחי (אחרי 06:00)
      }
      
      // בדיקה אם זה דיווח מוקדם של היום הבא שצריך להיות מיוחס ליום הנוכחי
      const selectedDateObj = new Date(selectedDate);
      const nextDay = new Date(selectedDateObj);
      nextDay.setDate(selectedDateObj.getDate() + 1);
      const nextDayStr = localDateStr(nextDay);
      
      if (eventDate === nextDayStr) {
        const [hours, minutes] = eventTime.split(':').map(Number);
        const eventHour = hours * 60 + minutes;
        const cutoffHour = 6 * 60; // 06:00
        
        if (eventHour <= cutoffHour) {
          return true; // להציג אותו ביום הנוכחי
        }
      }
      
      return false;
    });
    
    // סינון קבוע לדוחות מוכרים בלבד (FED / CPI / NFP / ...) — מסיר אלפי
    // אירועים מקומיים/קלים שלא משפיעים על השווקים האמריקאיים.
    eventsForDay = eventsForDay.filter(isCriticalEvent);

    // הספק מחזיר לעיתים אותו דוח פעמיים (ids שונים) — אחד לכל כותרת+תאריך+שעה
    {
      const seen = new Set<string>();
      eventsForDay = eventsForDay.filter((e) => {
        const key = `${e.date}|${e.time}|${(e.title || '').trim().toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    // מיון לפי זמן (מהשעה הקטנה לגדולה)
    eventsForDay.sort((a, b) => {
      const timeA = (a.time || '00:00').split(':').map(Number);
      const timeB = (b.time || '00:00').split(':').map(Number);
      const minutesA = timeA[0] * 60 + timeA[1];
      const minutesB = timeB[0] * 60 + timeB[1];
      return minutesA - minutesB;
    });
    
    setDailyEvents(eventsForDay);
  }, [events, selectedDate, isCriticalEvent]);

  // עדכון אירועים יומיים כשמשתנה התאריך או האירועים
  useEffect(() => {
    filterEventsByDate();
  }, [filterEventsByDate]);

  // אינדקס האירוע העתידי הקרוב ביותר (כמו TradingView). אם כולם עברו — האחרון ברשימה.
  const findNearestUpcomingEventIndex = useCallback((list: EconEvent[]): number => {
    if (list.length === 0) return -1;
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    for (let i = 0; i < list.length; i++) {
      const [hours, minutes] = (list[i].time || '00:00').split(':').map(Number);
      const eventMinutes = (hours || 0) * 60 + (minutes || 0);
      if (eventMinutes >= currentMinutes) return i;
    }
    return list.length - 1;
  }, []);

  // גלילה לאינדקס — ליד החלק העליון של הרשימה (TradingView-like)
  const scrollToEventIndex = useCallback((index: number, animated: boolean = true) => {
    const list = dailyEventsListRef.current;
    if (!list || index < 0) return;
    try {
      list.scrollToIndex({
        index,
        animated,
        viewPosition: 0.15,
      });
    } catch {
      const estimatedItemHeight = 112;
      list.scrollToOffset({
        offset: Math.max(0, index * estimatedItemHeight),
        animated,
      });
    }
  }, []);

  // גלילה אוטומטית לאירוע הקרוב כשהרשימה נטענת / חוזרים להיום
  useEffect(() => {
    if (loading) return;

    const isToday = selectedDate.toDateString() === new Date().toDateString();
    if (!isToday) {
      autoScrolledForKeyRef.current = null;
      return;
    }
    if (dailyEvents.length === 0) return;

    const contentKey = dailyEvents.map((e) => `${e.id}:${e.time}`).join('|');
    if (autoScrolledForKeyRef.current === contentKey) return;
    autoScrolledForKeyRef.current = contentKey;

    const targetIndex = findNearestUpcomingEventIndex(dailyEvents);
    if (targetIndex < 0) return;

    // המתנה קצרה לרינדור ה-FlatList לפני scrollToIndex
    const t1 = setTimeout(() => scrollToEventIndex(targetIndex, false), 200);
    const t2 = setTimeout(() => scrollToEventIndex(targetIndex, false), 500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [loading, dailyEvents, selectedDate, findNearestUpcomingEventIndex, scrollToEventIndex]);

  // טעינת אירועים מ-Supabase Database – קודם טווח קצר (היום והלאה), אחר כך עבר
  const loadFromDatabase = async (): Promise<EconEvent[]> => {
    try {
      const today = new Date();
      const todayStr = localDateStr(today);
      const startDate = new Date(today);
      startDate.setMonth(startDate.getMonth() - 3);
      const endDate = new Date(today);
      endDate.setMonth(endDate.getMonth() + 3);
      const startDateStr = localDateStr(startDate);
      const endDateStr = localDateStr(endDate);
      
      // עתיד ועבר במקביל (קודם — אחת אחרי השנייה, כפול זמן טעינה), עד 600 רשומות כל אחת
      const [{ data: futureData }, { data: pastData }] = await Promise.all([
        supabase
          .from('economic_events')
          .select('*')
          .gte('date', todayStr)
          .lte('date', endDateStr)
          .order('date', { ascending: true })
          .limit(600),
        supabase
          .from('economic_events')
          .select('*')
          .gte('date', startDateStr)
          .lt('date', todayStr)
          .order('date', { ascending: false })
          .limit(600),
      ]);
      
      const future = futureData || [];
      const past = (pastData || []).reverse();
      const byId = new Map<string, (typeof future)[0]>();
      [...past, ...future].forEach(e => byId.set(e.id, e));
      const data = Array.from(byId.values()).sort(
        (a, b) => (a.date as string).localeCompare(b.date as string)
      );
      
      if (data.length === 0) {
        return [];
      }
      
      // המרה לפורמט של האפליקציה + טקסונומיית אדום/כתום לתצוגה
      return data.map(event => {
        const dbImportance = (event.importance as EconomicImportance) || 'low';
        const importance = resolveEconomicEventImportance(
          event.title || '',
          dbImportance,
          event.description || '',
          event.category || '',
        );
        const convertedEvent = {
          id: event.id,
          title: event.title,
          country: event.country,
          currency: event.currency || '',
          importance,
          date: typeof event.date === 'string' ? event.date : new Date(event.date).toISOString().split('T')[0],
          time: event.time || '',
          actual: event.actual || '',
          forecast: event.forecast || '',
          previous: event.previous || '',
          description: event.description || '',
          category: event.category || '',
          impact: event.impact || importance,
          source: event.source || 'Database',
          createdAt: event.created_at
        };
        
        // בדיקה: אם יש actual אבל זה אירוע עתידי
        const eventDateTime = new Date(`${convertedEvent.date}T${convertedEvent.time}`);
        const now = new Date();
        if (convertedEvent.actual && eventDateTime > now) {
        }
        
        return convertedEvent;
      });
    } catch (error) {
      return [];
    }
  };

  // טעינת אירועים כלכליים מ-Database בלבד
  const lastLoadAtRef = useRef(0);
  const loadEconomicEvents = useCallback(async (): Promise<EconEvent[] | null> => {
    lastLoadAtRef.current = Date.now();
    try {
      // טעינה מ-Supabase Database
      const loadedEvents = await loadFromDatabase();
      
      if (loadedEvents.length === 0) {
      } else {
        const datesWithEvents = [...new Set(loadedEvents.map(e => e.date))].sort();
        const todayStr = localDateStr(new Date());
        const hasEventsForToday = loadedEvents.some(e => e.date === todayStr);
        if (datesWithEvents.length > 0 && !hasEventsForToday) {
          setSelectedDate(new Date(datesWithEvents[0] + 'T12:00:00'));
        }
      }
      
      setEvents(loadedEvents);
      queryClient.setQueryData(appQueryKeys.economicEvents, loadedEvents);
      filterEvents(loadedEvents, selectedImportance);
      return loadedEvents;
    } catch (error) {
      legacyAlert(i18n.t('auto.screens__News__EconomicCalendarTab.s5'), i18n.t('auto.screens__News__EconomicCalendarTab.s6'));
      setEvents([]);
      setFilteredEvents([]);
      return null;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedTimeframe, selectedImportance]);

  // פונקציית סינון
  const filterEvents = useCallback((allEvents: EconEvent[], importance: 'all' | 'high' | 'medium' | 'low') => {
    let filtered = allEvents;
    
    // סינון לפי חשיבות
    if (importance !== 'all') {
      filtered = allEvents.filter(event => event.importance === importance);
    }
    
    // מיון לפי תאריך ושעה
    filtered.sort((a, b) => {
      const dateA = new Date(`${a.date} ${a.time}`);
      const dateB = new Date(`${b.date} ${b.time}`);
      return dateA.getTime() - dateB.getTime();
    });
    
    setFilteredEvents(filtered);
  }, []);

  // עדכון סינון כשמשנים פילטרים
  useEffect(() => {
    filterEvents(events, selectedImportance);
  }, [events, selectedImportance, filterEvents]);

  // טעינה ראשונית
  useEffect(() => {
    loadEconomicEvents();
  }, [loadEconomicEvents]);

  // Realtime subscription - עדכונים אוטומטיים מ-Supabase
  const loadEconomicEventsRef = useRef(loadEconomicEvents);
  loadEconomicEventsRef.current = loadEconomicEvents;

  useEffect(() => {
    // שם ייחודי לכל mount: supabase-js מחזיר ערוץ קיים לפי שם, ו-on() אחרי subscribe() זורק
    const channel = supabase
      .channel(`economic_events_${Date.now()}_${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'economic_events' },
        () => {
          void loadEconomicEventsRef.current();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  // חזרה למסך (המסך במגירה נשאר mounted; realtime לא רץ ברקע) — טעינה טרייה,
  // אחרת פוש עם תוצאה פותח מסך עם נתונים מלפני הפרסום. מוגבל ל-פעם ב-20 שניות.
  const wasFocusedRef = useRef(isFocused);
  useEffect(() => {
    const cameBack = isFocused && !wasFocusedRef.current;
    wasFocusedRef.current = isFocused;
    if (!cameBack || Date.now() - lastLoadAtRef.current < 20_000) return;
    void loadEconomicEventsRef.current();
  }, [isFocused]);

  // רענון
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadEconomicEvents();
    } finally {
      void HapticFeedback.impactLight();
    }
  }, [loadEconomicEvents]);

  // בוטל: טעינת נתונים היסטוריים ידנית – היסטוריה נטענת בדיפולט דרך ה-cache

  // בחירת אירוע
  // לחיצה ארוכה על דיווח → שיט שיתוף (כמו חדשה)
  const [shareEvent, setShareEvent] = useState<EconomicEvent | null>(null);
  const handleEventLongPress = useCallback((event: EconomicEvent) => {
    void HapticFeedback.impactMedium();
    setShareEvent(event);
  }, []);
  // כמו שיתוף חדשה: ShareDestinationSheet עם כרטיס (צ׳אט / ציוצים)
  const shareAttachment = useMemo(
    // חשיבות כמו בכרטיס ביומן (פס צבע + דגל) — לפי מיפוי הדגלים, לא השדה הגולמי
    () => (shareEvent ? buildEconomicEventAttachment({ ...shareEvent, importance: stripFlagImportance(shareEvent) }) : null),
    [shareEvent],
  );


  const handleEventPress = useCallback((event: EconomicEvent) => {
    // קבלת הסבר מקצועי למדד
    const translatedTitle = translateEconomicEventNameSmart(event.title);
    const explanation = getIndicatorExplanation(event.title, event.description, event.category);
    
    // הצגת נתונים אם יש
    let message = '';
    
    if (event.forecast || event.actual || event.previous) {
      message += i18n.t('auto.screens__News__EconomicCalendarTab.s7');
      if (event.forecast) message += i18n.t('auto.screens__News__EconomicCalendarTab.s8', { v0: formatEconomicDisplayValue(event.forecast, event.title) });
      if (event.actual) message += i18n.t('auto.screens__News__EconomicCalendarTab.s9', { v0: formatEconomicDisplayValue(event.actual, event.title) });
      if (event.previous) message += i18n.t('auto.screens__News__EconomicCalendarTab.s10', { v0: formatEconomicDisplayValue(event.previous, event.title) });
      message += '\n';
    }
    
    message += explanation;
    
    legacyAlert(
      translatedTitle,
      message,
      [{ text: i18n.t('auto.screens__News__EconomicCalendarTab.s11'), style: 'cancel' }]
    );
  }, []);

  // פתיחה מפוש: קודם טעינה טרייה מהשרת (התוצאה כבר נכתבה), ואז הסבר האירוע עם הנתונים
  const handleEventPressRef = useRef(handleEventPress);
  handleEventPressRef.current = handleEventPress;
  const openedEventRef = useRef<string | null>(null);
  useEffect(() => {
    if (!openEventId) {
      openedEventRef.current = null;
      return;
    }
    if (openedEventRef.current === openEventId) return;
    openedEventRef.current = openEventId;
    let cancelled = false;
    void (async () => {
      const fresh = await loadEconomicEventsRef.current();
      if (cancelled) return;
      const event = (fresh ?? events).find((e) => e.id === openEventId);
      if (event) {
        setSelectedDate(new Date(`${event.date}T12:00:00`));
        handleEventPressRef.current(event);
      }
      onOpenEventConsumed?.();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openEventId]);

  // רינדור אירוע
  const renderDateNavigator = () => (
    <View
      style={{
        paddingHorizontal: screenPad,
        paddingTop: APP_LAYOUT.stackGapSmall,
        paddingBottom: APP_LAYOUT.componentGap,
      }}
    >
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
            // עברית: אחורה מימין, קדימה משמאל; אנגלית: הפוך
            direction: UI_DIR,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* שני הכפתורים לפי ערכת הנושא */}
          <DayNavBlurButton onPress={goToPreviousDay} style={{ backgroundColor: DesignTokens.colors.background.tertiary }}>
            <Ionicons name={dirIcon('chevron-forward')} size={20} color={DesignTokens.colors.text.secondary} />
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
              {selectedDate.toLocaleDateString(appLocale(), {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </Text>
            {isSelectedToday && (
              <Text
                style={{
                  ...APP_TYPE.caption,
                  color: DesignTokens.colors.text.secondary,
                  marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
                }}
              >{i18n.t('auto.screens__News__EconomicCalendarTab.s12')}</Text>
            )}
          </View>

          <DayNavBlurButton onPress={goToNextDay} style={{ backgroundColor: DesignTokens.colors.background.tertiary }}>
            <Ionicons name={dirIcon('chevron-back')} size={20} color={DesignTokens.colors.text.secondary} />
          </DayNavBlurButton>
        </View>
      </UICard>
    </View>
  );

  const renderEvent = ({ item, index }: { item: EconomicEvent; index: number }) => (
    <View>
      <EconomicEventCard
        event={item}
        onPress={handleEventPress}
        onLongPress={handleEventLongPress}
        countdownAt={countdownTarget?.index === index ? countdownTarget.at : undefined}
      />
    </View>
  );

  // רינדור רשימה ריקה - יום שקט
  // Same pattern as the earnings tab: what's missing, and a way to the next day that has releases
  const renderEmptyState = () => {
    const isToday = selectedDate.toDateString() === new Date().toDateString();
    const dateStr = selectedDate.toLocaleDateString(appLocale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });
    const selectedKey = localDateStr(selectedDate);
    const nextKey = filteredEvents
      .map((e) => String(e.date ?? '').slice(0, 10))
      .filter((d) => d > selectedKey)
      .sort()[0];
    const nextDate = nextKey ? new Date(`${nextKey}T12:00:00`) : null;

    return (
      <EmptyState
        icon="calendar-outline"
        title={isToday ? i18n.t('auto.screens__News__EconomicCalendarTab.s13') : i18n.t('auto.screens__News__EconomicCalendarTab.emptyTitleDay', { v0: dateStr })}
        subtitle={isToday ? i18n.t('auto.screens__News__EconomicCalendarTab.s15') : i18n.t('auto.screens__News__EconomicCalendarTab.s16', { v0: dateStr })}
      >
        {nextDate ? (
          <UIButton
            title={i18n.t('auto.screens__News__EconomicCalendarTab.emptyNext', { v0: nextDate.toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' }) })}
            variant="primary"
            onPress={() => setSelectedDate(nextDate)}
            style={{ marginTop: APP_LAYOUT.componentGap }}
          />
        ) : null}
      </EmptyState>
    );
  };

  if (loading && events.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        {renderDateNavigator()}
        <View style={{ flex: 1, paddingTop: 6 }}>
          <EconomicCalendarListSkeleton />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {/* המנווט (חצים + תאריך) נעול מעל הרשימה — גלילה אוטומטית לאירוע הקרוב לא מזיזה אותו */}
      {renderDateNavigator()}
      <View style={{ flex: 1, minHeight: 0 }}>
        <FlashList onScroll={refreshRing.onScroll} onLayout={refreshRing.onLayout} scrollEventThrottle={16}
          ref={dailyEventsListRef}
          data={dailyEvents}
          extraData={countdownTarget}
          keyExtractor={(item, index) => `${item.id}-${item.time}-${index}`}
          renderItem={renderEvent}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: 6,
            paddingBottom: listBottomPad,
            flexGrow: 1,
          }}
          showsVerticalScrollIndicator={true}
        refreshControl={
          <RefreshControl hideNative
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={DesignTokens.colors.primary.main}
            colors={[DesignTokens.colors.primary.main]}
          />
        }
        ListEmptyComponent={renderEmptyState}
        />
<RefreshRing ring={refreshRing} />
      </View>

      {!isSelectedToday ? (
        <View style={fabStyles.wrap} pointerEvents="box-none">
          <UIButton
            title={i18n.t('auto.screens__News__EconomicCalendarTab.s17')}
            variant="secondary"
            icon="today-outline"
            iconPosition="right"
            onPress={goToToday}
            haptic={false}
          />
        </View>
      ) : null}
      <EconomicMonthSheet
        visible={monthOpen}
        onClose={() => setMonthOpen(false)}
        selectedDate={selectedDate}
        dayEvents={monthDayEvents}
        onSelectDate={(d) => setSelectedDate(d)}
      />
      <ShareDestinationSheet
        visible={!!shareAttachment}
        attachment={shareAttachment}
        onClose={() => setShareEvent(null)}
      />
    </View>
  );
}
