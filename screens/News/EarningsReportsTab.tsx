import { ROOT_DIR, UI_DIR, dirIcon } from '../../lib/i18n/direction';
import { GlassBackdrop, glassBg } from '../../components/ui/GlassBackdrop';
import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
import { legacyAlert } from '../../utils/appDialog';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, Pressable, Animated, StyleSheet } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { Ionicons } from '@expo/vector-icons';
import { Clock, Sun, Moon, ChevronUp } from '../../components/ui/icons';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { EarningsReportsListSkeleton } from '../../components/ui/SkeletonLoader';
import EarningsService, { EarningsReport, earningsMarketCap } from '../../services/earningsService';
import { supabase } from '../../lib/supabase';
import { queryClient } from '../../lib/queryClient';
import { appQueryKeys } from '../../lib/appQueryKeys';

const EARNINGS_QUERY_KEY = appQueryKeys.earningsList('window');
type ReportsByDate = Record<string, EarningsReport[]>;
import UICard from '../../components/ui/UICard';
import UIButton from '../../components/ui/UIButton';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import { DayNavBlurButton } from '../../components/ui/DayNavBlurButton';
import { TickerLogo } from '../../components/ui/TickerLogo';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { APP_TYPE } from '../../components/ui/appType';
import ShareDestinationSheet from '../../components/share/ShareDestinationSheet';
import EarningsDetailSheet from './EarningsDetailSheet';
import { buildEarningsAttachment } from '../../types/shareableEntity';
import EarningsWeeklyView, { WeekDay, getSymbolDisplay as getWeeklySymbolDisplay } from './EarningsWeeklyView';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import { sessionPillColors, type TradingSession, SESSION_ACCENT } from './sessionPillColors';
import { useTheme } from '../../context/ThemeContext';
import { EmptyState } from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';

export type EarningsViewMode = 'daily' | 'weekly';

type EarningsReportsTabProps = {
  /** תצוגה יומית/שבועית — נשלטת מהכותרת (ברירת מחדל: יומי) */
  viewMode?: EarningsViewMode;
  /** פתיחה מהתראת Push */
  openReportId?: string | null;
  openTicker?: string | null;
  openReportDate?: string | null;
  onOpenReportConsumed?: () => void;
};

/** «מכה» / «מפספסת» / «בקו הצפי» מול הצפי */
function verdictLabel(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return i18n.t('auto.screens__News__EarningsReportsTab.s1');
  if (Math.abs(pct) < 0.05) return i18n.t('auto.screens__News__EarningsReportsTab.s2');
  return pct > 0 ? i18n.t('auto.screens__News__EarningsReportsTab.s3') : i18n.t('auto.screens__News__EarningsReportsTab.s4');
}

const EarningsReportCard: React.FC<{
  report: EarningsReport;
  onPress: (report: EarningsReport) => void;
  /** לחיצה ארוכה — «העבר» לקבוצות צ׳אט */
  onLongPress?: (report: EarningsReport) => void;
  /** שיט הפירוט: «מכה» / «מפספסת» בצבע מתחת לערך במקום «(תוצאה)» */
  verdictCaptions?: boolean;
}> = ({ report, onPress, onLongPress, verdictCaptions = false }) => {
  const DesignTokens = useDesignTokens();
  
  // פונקציה לקבלת צבע לפי surprise
  const getSurpriseColor = (percent: number | null | undefined): string => {
    if (percent === null || percent === undefined) return DesignTokens.colors.text.secondary;
    if (percent > 0) return DesignTokens.colors.primary.main; // ירוק
    if (percent < 0) return DesignTokens.colors.danger.main; // אדום
    return DesignTokens.colors.text.secondary; // אפור (percent === 0)
  };

  // פונקציה לעיצוב Revenue (B, M, K)
  const formatRevenue = (value: number | string | null | undefined): string => {
    if (value === null || value === undefined || value === 0 || value === '0') return '$0';
    
    let num: number;
    if (typeof value === 'string') {
      // הסרת B, M, K אם יש
      let cleanValue = value.trim().toUpperCase();
      if (cleanValue.endsWith('B')) {
        num = parseFloat(cleanValue.slice(0, -1)) * 1_000_000_000;
      } else if (cleanValue.endsWith('M')) {
        num = parseFloat(cleanValue.slice(0, -1)) * 1_000_000;
      } else if (cleanValue.endsWith('K')) {
        num = parseFloat(cleanValue.slice(0, -1)) * 1_000;
      } else {
        num = parseFloat(cleanValue);
      }
    } else {
      num = value;
    }
    
    if (isNaN(num) || num === 0) return '$0';
    
    if (Math.abs(num) >= 1_000_000_000) {
      return `$${(num / 1_000_000_000).toFixed(2)}B`;
    } else if (Math.abs(num) >= 1_000_000) {
      return `$${(num / 1_000_000).toFixed(2)}M`;
    } else if (Math.abs(num) >= 1_000) {
      return `$${(num / 1_000).toFixed(2)}K`;
    } else {
      return `$${num.toFixed(2)}`;
    }
  };

  // מנרמל "BeforeMarket" / "Before Market" / "pre-market" / "BMO" / "Before" וכד' לערך אחד
  const normalizeMarketTiming = (value: string | null | undefined): 'BeforeMarket' | 'AfterMarket' | null => {
    if (!value) return null;
    const lower = String(value).toLowerCase();
    if (lower.includes('before') || lower.includes('pre-market') || lower.includes('premarket') || lower.includes('bmo')) {
      return 'BeforeMarket';
    }
    if (lower.includes('after') || lower.includes('post-market') || lower.includes('postmarket') || lower.includes('amc')) {
      return 'AfterMarket';
    }
    return null;
  };

  // פונקציה לעיצוב זמן
  const getTimeDisplay = (beforeAfterMarket: string | null): string => {
    const n = normalizeMarketTiming(beforeAfterMarket);
    if (n === 'BeforeMarket') return 'Pre Market';
    if (n === 'AfterMarket') return 'After Market';
    return beforeAfterMarket ? beforeAfterMarket : i18n.t('auto.screens__News__EarningsReportsTab.s5');
  };

  // פונקציה לקבלת אייקון וצבע לזמן
  const getTimeIcon = (beforeAfterMarket: string | null) => {
    const n = normalizeMarketTiming(beforeAfterMarket);
    if (n === 'BeforeMarket') {
      return { icon: Sun, color: SESSION_ACCENT.before, text: 'Pre Market' };
    }
    if (n === 'AfterMarket') {
      return { icon: Moon, color: SESSION_ACCENT.after, text: 'After Market' };
    }
    return { icon: Clock, color: DesignTokens.colors.text.secondary, text: beforeAfterMarket || i18n.t('auto.screens__News__EarningsReportsTab.s5') };
  };

  // פונקציה לעיצוב סימבול
  const getSymbolDisplay = (code: string): string => {
    // הסרת סיומת .US וכל סימנים מיותרים
    let cleanCode = code.replace('.US', '');
    
    // הסרת מינוס מהתחלה אם יש
    if (cleanCode.startsWith('-')) {
      cleanCode = cleanCode.substring(1);
    }
    
    // הסרת רווחים מיותרים
    cleanCode = cleanCode.trim();
    
    return cleanCode;
  };

  const screenPad = APP_LAYOUT.screenPaddingHorizontal;
  const cardRadius = UI_CARD_RADIUS;
  /** פס surprise — inset אנכי כדי שלא ייחתך ע״י corner radius / overflow של מעטפת הכרטיס */
  const accentWidth = 3;
  const accentInsetY = 10;
  const accentGap = 12;
  const companyLabel = (report.company_name || report.asset_name || '').trim();
  // חשוב: לא `{value && <View/>}` כש-value יכול להיות 0 — ב-RN זה מרנדר "0" כטקסט חשוף.
  const hasEpsBlock =
    report.estimate != null || report.actual != null || report.eps_estimate != null;
  const hasRevenueBlock =
    report.revenue_estimate != null ||
    report.revenue_estimate_avg != null ||
    report.revenue_actual != null;

  // The estimate each result is measured against — shown under the result instead of «(תוצאה)»
  const epsEstimate: number | null =
    typeof report.estimate === 'number'
      ? report.estimate
      : typeof report.eps_estimate === 'number'
        ? report.eps_estimate
        : typeof report.eps_estimate === 'string' && report.eps_estimate.trim() !== '' && Number.isFinite(parseFloat(report.eps_estimate))
          ? parseFloat(report.eps_estimate)
          : null;
  const revenueEstimate: number | null =
    typeof report.revenue_estimate === 'number'
      ? report.revenue_estimate
      : typeof report.revenue_estimate_avg === 'number'
        ? report.revenue_estimate_avg
        : null;
  const epsReported = report.actual != null && report.actual !== 0;
  const epsSurprise: number | null =
    report.percent ??
    (epsReported && epsEstimate != null && epsEstimate !== 0
      ? ((report.actual! - epsEstimate) / Math.abs(epsEstimate)) * 100
      : null);
  // One verdict line under the company — beat / miss / in line on EPS, the headline number of a report
  const verdict: { label: string; color: string; icon: keyof typeof Ionicons.glyphMap } | null =
    !verdictCaptions && epsReported && epsSurprise != null && Number.isFinite(epsSurprise)
      ? Math.abs(epsSurprise) < 1
        ? { label: i18n.t('auto.screens__News__EarningsReportsTab.vIn'), color: String(DesignTokens.colors.text.secondary), icon: 'remove' }
        : epsSurprise > 0
          ? { label: i18n.t('auto.screens__News__EarningsReportsTab.vBeat', { v0: `\u2066${Math.abs(epsSurprise).toFixed(1)}%\u2069` }), color: String(DesignTokens.colors.primary.main), icon: 'trending-up' }
          : { label: i18n.t('auto.screens__News__EarningsReportsTab.vMiss', { v0: `\u2066${Math.abs(epsSurprise).toFixed(1)}%\u2069` }), color: String(DesignTokens.colors.danger.main), icon: 'trending-down' }
      : null;
  return (
    <Pressable
      onPress={() => onPress(report)}
      onLongPress={onLongPress ? () => onLongPress(report) : undefined}
      delayLongPress={350}
      style={{ marginHorizontal: screenPad, marginBottom: APP_LAYOUT.cardStackGap }}
    >
      <UICard
        variant="soft"
        padding="lg"
        disableBlur
        style={{
          borderRadius: cardRadius,
        }}
        contentContainerStyle={{
          // מעטפת UICard גוזרת עם borderRadius מלא — חוסם clipping של לוגו/פס
          overflow: 'visible',
        }}
      >
        {/* פס צבע משמאל (surprise) — inset, לא flush לקצה המעוגל */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            top: accentInsetY,
            bottom: accentInsetY,
            width: accentWidth,
            borderRadius: accentWidth,
            backgroundColor: getSurpriseColor(report.percent),
          }}
        />

        {/* תוכן — ריווח ברור מהפס כדי שהלוגו לא ייחתך / יידבק */}
        <View style={{ flex: 1, alignItems: 'flex-start', paddingLeft: accentWidth + accentGap }}>
        {/* שורה עליונה - לוגו + טיקר + badge לפני/אחרי מסחר */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%' }}>
          {/* לוגו + טיקר + שם חברה */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', flex: 1, marginRight: 8 }}>
            <View>
              <TickerLogo symbol={getSymbolDisplay(report.code)} size={40} />
            </View>
            <View style={{ flex: 1, justifyContent: 'flex-start', marginLeft: APP_LAYOUT.cardTitleToBodyGap }}>
              <Text style={{ 
                ...APP_TYPE.cardTitle,
                color: DesignTokens.colors.text.primary,
              }}>
                {getSymbolDisplay(report.code)}
              </Text>
              {companyLabel ? (
                <Text 
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={{ 
                    ...APP_TYPE.cardSubtitle,
                    color: DesignTokens.colors.text.secondary,
                    marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
                  }}>
                  {companyLabel}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Badge לפני/אחרי מסחר (השעה המדויקת רק בפירוט) */}
          {(() => {
            const timeInfo = getTimeIcon(report.before_after_market);
            const IconComponent = timeInfo.icon;
            
            return (
              <View style={{ 
                flexDirection: 'row', 
                alignItems: 'center',
                backgroundColor: glassBg(DesignTokens.colors.background.primary),
                paddingHorizontal: 10,
                height: 24,
                borderRadius: DesignTokens.borderRadius.full,
                overflow: 'hidden',
              }}>
                {/* iOS Liquid Glass in the badge's own surface colour */}
                <GlassBackdrop radius={12} />
                <IconComponent 
                  size={11} 
                  color={timeInfo.color || DesignTokens.colors.primary.main} 
                  strokeWidth={2} 
                  style={{ marginRight: 4 }}
                />
                <Text style={{
                  ...APP_TYPE.caption,
                  color: timeInfo.color || DesignTokens.colors.text.secondary,
                }}>
                  {timeInfo.text}
                </Text>
              </View>
            );
          })()}
        </View>

        {verdict ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              marginTop: APP_LAYOUT.cardTitleToBodyGap,
              height: 28,
              paddingHorizontal: 12,
              borderRadius: 14,
              overflow: 'hidden',
              backgroundColor: glassBg(`${verdict.color}26`),
            }}
          >
            <GlassBackdrop radius={14} tint={`${verdict.color}33`} />
            <Ionicons name={verdict.icon} size={14} color={verdict.color} />
            <Text style={{ ...APP_TYPE.caption, fontWeight: '700', color: verdict.color }}>{verdict.label}</Text>
          </View>
        ) : null}

        {/* בלוק ערכים - EPS מימין, Revenue משמאל, בשורה אחת */}
        {hasEpsBlock || hasRevenueBlock ? (
          <View style={{ marginTop: APP_LAYOUT.cardTitleToBodyGap, width: '100%' }}>
            <View
              style={{
                height: 1,
                backgroundColor: DesignTokens.colors.border.divider,
                marginBottom: APP_LAYOUT.cardTitleToBodyGap,
              }}
            />
            
            <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', justifyContent: 'space-between' }}>
              {/* Revenue - משמאל */}
              {hasRevenueBlock ? (
                <View style={{ flex: 1, alignItems: 'center', paddingRight: 8 }}>
                  <Text style={{ ...APP_TYPE.cardMetricLabel, color: DesignTokens.colors.text.secondary, marginBottom: APP_LAYOUT.cardTitleToSubtitleGap, textAlign: 'center' }}>{i18n.t('auto.screens__News__EarningsReportsTab.s6')}</Text>
                  {report.revenue_actual !== null && report.revenue_actual !== 0 ? (
                    (() => {
                      // חישוב surprise אם אין
                      let surprisePercent = report.revenue_surprise_percent;
                      if (surprisePercent === null && report.revenue_actual && (report.revenue_estimate || report.revenue_estimate_avg)) {
                        const estimate = typeof report.revenue_estimate === 'number' ? report.revenue_estimate :
                                       typeof report.revenue_estimate_avg === 'number' ? report.revenue_estimate_avg : null;
                        if (estimate !== null && estimate !== 0) {
                          surprisePercent = ((report.revenue_actual - estimate) / Math.abs(estimate)) * 100;
                        }
                      }
                      
                      return (
                        <View style={{ alignItems: 'center' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', flexWrap: 'wrap' }}>
                            {surprisePercent !== null && surprisePercent !== undefined ? (
                              <Text style={{ ...APP_TYPE.caption, color: getSurpriseColor(surprisePercent), marginRight: 6 }}>
                                {surprisePercent > 0 ? '+' : ''}{surprisePercent.toFixed(1)}%
                              </Text>
                            ) : null}
                            <Text style={{ ...APP_TYPE.cardBody, fontWeight: APP_TYPE.cardTitle.fontWeight, fontVariant: ['tabular-nums'], color: getSurpriseColor(surprisePercent ?? null), textAlign: 'center' }}>
                              {formatRevenue(report.revenue_actual)}
                            </Text>
                          </View>
                          <Text
                            style={{
                              ...APP_TYPE.caption,
                              color: verdictCaptions ? getSurpriseColor(surprisePercent ?? null) : DesignTokens.colors.text.secondary,
                              marginTop: 2,
                              textAlign: 'center',
                            }}
                          >
                            {verdictCaptions ? verdictLabel(surprisePercent) : revenueEstimate != null ? i18n.t('auto.screens__News__EarningsReportsTab.vsEst', { v0: formatRevenue(revenueEstimate) }) : i18n.t('auto.screens__News__EarningsReportsTab.s7')}
                          </Text>
                        </View>
                      );
                    })()
                  ) : (report.revenue_estimate || report.revenue_estimate_avg) ? (
                    <View style={{ alignItems: 'center' }}>
                      <Text style={{ ...APP_TYPE.cardBody, fontWeight: APP_TYPE.cardTitle.fontWeight, fontVariant: ['tabular-nums'], color: DesignTokens.colors.text.primary, textAlign: 'center' }}>
                        {formatRevenue(report.revenue_estimate || report.revenue_estimate_avg || 0)}
                      </Text>
                      <Text style={{ ...APP_TYPE.caption, color: DesignTokens.colors.text.secondary, marginTop: 2, textAlign: 'center' }}>{i18n.t('auto.screens__News__EarningsReportsTab.s8')}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* פס הפרדה אנכי */}
              {hasEpsBlock && hasRevenueBlock ? (
                <View
                  style={{
                    width: 1,
                    height: 48,
                    backgroundColor: DesignTokens.colors.border.divider,
                    marginHorizontal: 8,
                  }}
                />
              ) : null}

              {/* EPS - מימין */}
              {hasEpsBlock ? (
                <View style={{ flex: 1, alignItems: 'center', paddingLeft: 8 }}>
                  <Text style={{ ...APP_TYPE.cardMetricLabel, color: DesignTokens.colors.text.secondary, marginBottom: APP_LAYOUT.cardTitleToSubtitleGap, textAlign: 'center' }}>{i18n.t('auto.screens__News__EarningsReportsTab.s9')}</Text>
                  {report.actual !== null && report.actual !== 0 ? (
                    (() => {
                      // חישוב surprise אם אין
                      let surprisePercent = report.percent;
                      if (surprisePercent === null && report.actual && (report.estimate || report.eps_estimate)) {
                        const estimate = typeof report.estimate === 'number' ? report.estimate : 
                                       typeof report.eps_estimate === 'number' ? report.eps_estimate :
                                       typeof report.eps_estimate === 'string' ? parseFloat(report.eps_estimate) : null;
                        if (estimate !== null && estimate !== 0) {
                          surprisePercent = ((report.actual - estimate) / Math.abs(estimate)) * 100;
                        }
                      }
                      
                      return (
                        <View style={{ alignItems: 'center' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', flexWrap: 'wrap' }}>
                            {surprisePercent !== null ? (
                              <Text style={{ ...APP_TYPE.caption, color: getSurpriseColor(surprisePercent), marginRight: 6 }}>
                                {surprisePercent > 0 ? '+' : ''}{surprisePercent.toFixed(1)}%
                              </Text>
                            ) : null}
                            <Text style={{ ...APP_TYPE.cardBody, fontWeight: APP_TYPE.cardTitle.fontWeight, fontVariant: ['tabular-nums'], color: getSurpriseColor(surprisePercent), textAlign: 'center' }}>
                              ${report.actual.toFixed(2)}
                            </Text>
                          </View>
                          <Text
                            style={{
                              ...APP_TYPE.caption,
                              color: verdictCaptions ? getSurpriseColor(surprisePercent ?? null) : DesignTokens.colors.text.secondary,
                              marginTop: 2,
                              textAlign: 'center',
                            }}
                          >
                            {verdictCaptions ? verdictLabel(surprisePercent) : epsEstimate != null ? i18n.t('auto.screens__News__EarningsReportsTab.vsEst', { v0: `$${epsEstimate.toFixed(2)}` }) : i18n.t('auto.screens__News__EarningsReportsTab.s7')}
                          </Text>
                        </View>
                      );
                    })()
                  ) : (report.estimate || report.eps_estimate) ? (
                    <View style={{ alignItems: 'center' }}>
                      <Text style={{ ...APP_TYPE.cardBody, fontWeight: APP_TYPE.cardTitle.fontWeight, fontVariant: ['tabular-nums'], color: DesignTokens.colors.text.primary, textAlign: 'center' }}>
                        ${typeof report.estimate === 'number' ? report.estimate.toFixed(2) :
                          typeof report.eps_estimate === 'number' ? report.eps_estimate.toFixed(2) :
                          typeof report.eps_estimate === 'string' ? parseFloat(report.eps_estimate).toFixed(2) : '0.00'}
                      </Text>
                      <Text style={{ ...APP_TYPE.caption, color: DesignTokens.colors.text.secondary, marginTop: 2, textAlign: 'center' }}>{i18n.t('auto.screens__News__EarningsReportsTab.s8')}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>
        ) : null}
        </View>
      </UICard>
    </Pressable>
  );
};

// Helper: מנרמל "BeforeMarket" / "Before Market" / "pre-market" / "BMO" / "Before" וכד' לערך אחד.
// שימוש ב-module-level כדי למנוע recreate בכל render של הקומפוננטה.
const normalizeTiming = (value: string | null | undefined): 'BeforeMarket' | 'AfterMarket' | null => {
  if (!value) return null;
  const lower = String(value).toLowerCase();
  if (lower.includes('before') || lower.includes('pre-market') || lower.includes('premarket') || lower.includes('bmo')) return 'BeforeMarket';
  if (lower.includes('after') || lower.includes('post-market') || lower.includes('postmarket') || lower.includes('amc')) return 'AfterMarket';
  return null;
};

/** שעת סיום חלון BMO בישראל (אחרי פתיחת מסחר ארה"ב ~16:30) — 17:00 Asia/Jerusalem */
const PRE_MARKET_DONE_MINUTES_IL = 17 * 60;

/** דקות מהחצות לפי שעון ישראל */
function getIsraelMinutesNow(now: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  let hours = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);
  const minutes = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
  if (hours === 24) hours = 0; // חלק ממנועים מחזירים 24 בחצות
  return hours * 60 + minutes;
}

/**
 * האם חלון מסחר מוקדם נגמר ליום הנבחר — רק להיום.
 * יוריסטיקה: אחרי 17:00 ישראל, או שכל דיווחי BMO כבר עם actual.
 */
function isPreMarketOverForDay(
  reports: EarningsReport[],
  selectedIsToday: boolean,
): boolean {
  if (!selectedIsToday) return false;
  if (getIsraelMinutesNow() >= PRE_MARKET_DONE_MINUTES_IL) return true;
  const beforeReports = reports.filter(r => normalizeTiming(r.before_after_market) === 'BeforeMarket');
  if (beforeReports.length === 0) return false;
  return beforeReports.every(r => r.actual != null);
}

// תווית קבוצה מחוץ לכרטיס — מסחר מוקדם / מאוחר, ממורכזת בין שני קווים
/** מרווח סביב דיבידרי מסחר מוקדם/מאוחר — קצת יותר אוויר מהכרטיסים */
// הכרטיס שמעל כבר תורם cardStackGap (12) — 4 + 12 = 16 מעל, 16 מתחת: הדיבידר במרכז
const DIVIDER_GAP_TOP = 4;
const DIVIDER_GAP_BOTTOM = 16;
const DIVIDER_GAP_BETWEEN_SESSIONS = 4;

const SectionDivider: React.FC<{
  label: string;
  icon?: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number; style?: object }>;
  session: TradingSession;
  marginTop?: number;
}> = ({ label, icon: Icon, session, marginTop = DIVIDER_GAP_TOP }) => {
  const DesignTokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const c = sessionPillColors(session, isDarkMode);
  return (
    <View
      style={{
        marginTop,
        marginBottom: DIVIDER_GAP_BOTTOM,
        marginHorizontal: APP_LAYOUT.screenPaddingHorizontal,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          height: 32,
          paddingHorizontal: 14,
          borderRadius: DesignTokens.borderRadius.full,
          backgroundColor: glassBg(c.background),
          overflow: 'hidden',
        }}
      >
        {/* Glass tinted in the session colour (yellow / blue) — white text stays legible */}
        <GlassBackdrop radius={16} tint={`${c.background}CC`} />
        {Icon ? <Icon size={14} color={c.icon} strokeWidth={2.2} /> : null}
        <Text style={{ ...APP_TYPE.groupLabel, fontWeight: '600', color: c.text, textAlign: 'center' }}>
          {label}
        </Text>
      </View>
    </View>
  );
};

// ימים לפני/אחרי התאריך הנבחר שנטעין מראש כדי שניווט יום קדימה/אחורה יהיה מיידי.
const WINDOW_DAYS_BEFORE = 3;
const WINDOW_DAYS_AFTER = 7;

/** YYYY-MM-DD לפי יום מקומי — לא UTC (חשוב לניווט יומי בישראל). */
function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// מחזיר את יום שני (12:00 מקומי) של שבוע המסחר שמכיל את התאריך הנתון.
function startOfWeekMonday(d: Date): Date {
  const date = new Date(d);
  date.setHours(12, 0, 0, 0);
  const day = date.getDay(); // 0=ראשון..6=שבת
  const diff = day === 0 ? -6 : 1 - day; // הזזה ליום שני
  date.setDate(date.getDate() + diff);
  return date;
}

export default function EarningsReportsTab({
  viewMode = 'daily',
  openReportId = null,
  openTicker = null,
  openReportDate = null,
  onOpenReportConsumed,
}: EarningsReportsTabProps) {
  const refreshRing = useRefreshRing();
  const DesignTokens = useDesignTokens();
  const screenPad = APP_LAYOUT.screenPaddingHorizontal;
  // Map of date string → reports for that day. נטען הדרגתית.
  // זריעה אופטימית מה-cache (נטען מהדיסק בהפעלה קרה) — רינדור מיידי
  const [reportsByDate, setReportsByDate] = useState<ReportsByDate>(
    () => queryClient.getQueryData<ReportsByDate>(EARNINGS_QUERY_KEY) ?? {}
  );
  // tracking של אילו ימים כבר נטענו, כדי למנוע קריאות כפולות.
  const loadedDatesRef = useRef<Set<string>>(new Set());
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(
    () => Object.keys(queryClient.getQueryData<ReportsByDate>(EARNINGS_QUERY_KEY) ?? {}).length === 0
  );
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  // יום שני של השבוע המוצג בתצוגה השבועית
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeekMonday(new Date()));
  
  // Refs וstate לכפתור גלילה לראש
  const flatListRef = useRef<FlashListRef<any>>(null);
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const scrollButtonOpacity = useRef(new Animated.Value(0)).current;
  /** מפתח תאריך שעבורו כבר בוצעה גלילה אוטומטית ל-AfterMarket (פעם אחת ליום) */
  const autoScrolledToAfterDateKeyRef = useRef<string | null>(null);
  /** גבהי פריטים למדידת offset מדויק (המנווט קבוע מחוץ ל-FlatList) */
  const itemHeightByIndexRef = useRef<Map<number, number>>(new Map());
  const LIST_CONTENT_PADDING_TOP = 6;

  // פונקציה לגלילה לראש הרשימה
  const scrollToTop = useCallback(() => {
    if (flatListRef.current) {
      flatListRef.current.scrollToOffset({ offset: 0, animated: true });
    }
  }, []);

  /** גלילה כך שראש פריט האינדקס (כולל דיביידר AfterMarket) צמוד לראש ה-viewport */
  // הרשימה והיום המוצגים כרגע — לגלילות מתוזמנות (setTimeout) שלא יפעלו על רשימה אחרת
  const listLengthRef = useRef(0);
  const selectedDateKeyRef = useRef('');
  const scrollItemToTop = useCallback((index: number, animated: boolean) => {
    // הרשימה יכולה להתחלף בין התזמון לביצוע (מעבר יום / פוש) — אינדקס מחוץ לטווח מקריס את FlatList
    const len = listLengthRef.current;
    if (index < 0 || index >= len) return;
    const heights = itemHeightByIndexRef.current;
    let offset = LIST_CONTENT_PADDING_TOP;
    let measured = true;
    for (let i = 0; i < index; i++) {
      const h = heights.get(i);
      if (h == null) {
        measured = false;
        break;
      }
      offset += h;
    }
    if (measured) {
      flatListRef.current?.scrollToOffset({ offset, animated });
      return;
    }
    try {
      flatListRef.current?.scrollToIndex({
        index,
        animated,
        viewPosition: 0,
      });
    } catch {
      // onScrollToIndexFailed / טווח — מתעלמים; הגלילה האוטומטית לא קריטית
    }
  }, []);

  // טיפול באירוע גלילה
  const handleScroll = useCallback((event: any) => {
    const offsetY = event.nativeEvent.contentOffset.y;
    const shouldShow = offsetY > 300; // הצג כפתור אחרי גלילה של 300px
    
    if (shouldShow !== showScrollToTop) {
      setShowScrollToTop(shouldShow);
      Animated.timing(scrollButtonOpacity, {
        toValue: shouldShow ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [showScrollToTop, scrollButtonOpacity]);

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
    setSelectedDate(new Date());
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  const isSelectedToday = selectedDate.toDateString() === new Date().toDateString();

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

  // טעינת חלון ימים סביב תאריך נתון (ברירת מחדל: selectedDate).
  // שליפה בודדת לטווח קטן (~11 ימים) → ~100-300 רשומות בלבד → טעינה מהירה מאוד.
  // שליפות חוזרות על ימים שכבר נטענו נחסמות ב-cache ברמת ה-service.
  const loadWindowAround = useCallback(async (centerDate: Date, opts: { forceReload?: boolean } = {}) => {
    try {
      const t0 = Date.now();
      const reports = await EarningsService.getDateWindow(centerDate, WINDOW_DAYS_BEFORE, WINDOW_DAYS_AFTER);

      // בונים map לפי תאריך ומסמנים את הימים כטעונים
      const byDate: Record<string, EarningsReport[]> = {};
      for (const r of reports) {
        (byDate[r.report_date] = byDate[r.report_date] || []).push(r);
      }
      // מוודאים שגם ימים ללא דיווחים בחלון יסומנו כ"טעונים"
      const centerStr = toDateKey(centerDate);
      for (let i = -WINDOW_DAYS_BEFORE; i <= WINDOW_DAYS_AFTER; i++) {
        const d = new Date(centerDate);
        d.setDate(d.getDate() + i);
        const key = toDateKey(d);
        if (!(key in byDate)) byDate[key] = [];
        loadedDatesRef.current.add(key);
      }

      const prevCached = queryClient.getQueryData<ReportsByDate>(EARNINGS_QUERY_KEY) ?? {};
      const merged = opts.forceReload ? byDate : { ...prevCached, ...byDate };
      queryClient.setQueryData(EARNINGS_QUERY_KEY, merged);
      setReportsByDate(prev => (opts.forceReload ? byDate : { ...prev, ...byDate }));
      setLoadFailed(false);

      if (__DEV__) {
        console.log(`[EarningsReportsTab] window around ${centerStr}: ${reports.length} rows in ${Date.now() - t0}ms`);
      }
    } catch (error) {
      console.error('[EarningsReportsTab] load window failed:', error instanceof Error ? error.message : error);
      setLoadFailed(true); // ErrorState עם «נסה שוב» במקום Alert
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // טעינת שבוע מסחר שלם (שני..ראשון) בשליפה בודדת דרך getDateWindow.
  // ממזג לאותו reportsByDate/cache של התצוגה היומית כדי לחלוק realtime.
  const loadWeek = useCallback(async (weekMonday: Date) => {
    try {
      const reports = await EarningsService.getDateWindow(weekMonday, 0, 6);
      const byDate: Record<string, EarningsReport[]> = {};
      for (const r of reports) {
        (byDate[r.report_date] = byDate[r.report_date] || []).push(r);
      }
      // מסמנים את כל ימי השבוע כ"טעונים" (כולל ימים ללא דיווחים)
      for (let i = 0; i <= 6; i++) {
        const d = new Date(weekMonday);
        d.setDate(weekMonday.getDate() + i);
        const key = toDateKey(d);
        if (!(key in byDate)) byDate[key] = [];
        loadedDatesRef.current.add(key);
      }
      const prevCached = queryClient.getQueryData<ReportsByDate>(EARNINGS_QUERY_KEY) ?? {};
      queryClient.setQueryData(EARNINGS_QUERY_KEY, { ...prevCached, ...byDate });
      setReportsByDate(prev => ({ ...prev, ...byDate }));
      setLoadFailed(false);
    } catch (error) {
      console.error('[EarningsReportsTab] load week failed:', error instanceof Error ? error.message : error);
      setLoadFailed(true); // ErrorState עם «נסה שוב» במקום Alert
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // בתצוגה שבועית — טוען את השבוע המוצג אם עדיין לא נטען.
  useEffect(() => {
    if (viewMode !== 'weekly') return;
    const monday = startOfWeekMonday(weekStart);
    let needLoad = false;
    for (let i = 0; i < 5; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      if (!loadedDatesRef.current.has(toDateKey(d))) {
        needLoad = true;
        break;
      }
    }
    if (needLoad) void loadWeek(monday);
  }, [viewMode, weekStart, loadWeek]);

  // טעינה ראשונית: לפני שמטעינים, בודקים אם היום יש דיווחים. אם אין — קופצים לתאריך הקרוב.
  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    (async () => {
      const todayStr = toDateKey(new Date());
      // שליפה זעירה (LIMIT 1) כדי למצוא את התאריך הקרוב ביותר עם דיווחים
      const nextDate = await EarningsService.getNextDateWithReports(todayStr);
      const center = nextDate && nextDate !== todayStr
        ? new Date(nextDate + 'T12:00:00')
        : new Date();
      if (nextDate && nextDate !== todayStr) {
        setSelectedDate(center);
      }
      await loadWindowAround(center);
    })();
  }, [loadWindowAround]);

  // בכל שינוי של selectedDate — טוען חלון סביב התאריך אם הוא לא כבר טעון.
  useEffect(() => {
    const key = toDateKey(selectedDate);
    if (loadedDatesRef.current.has(key)) return; // כבר טעון
    loadWindowAround(selectedDate);
  }, [selectedDate, loadWindowAround]);

  // סינון + מיון לוקאלי — רץ מיידית בכל שינוי תאריך (ללא רשת).
  const filteredReports = useMemo(() => {
    const key = toDateKey(selectedDate);
    const dateReports = reportsByDate[key];
    if (!dateReports || dateReports.length === 0) return [];

    const getPriority = (type: string | null): number => {
      const n = normalizeTiming(type);
      if (n === 'BeforeMarket') return 1;
      if (n === 'AfterMarket') return 2;
      return 3;
    };

    const getTimeInIsrael = (report: EarningsReport): number => {
      const n = normalizeTiming(report.before_after_market);
      if (!report.earnings_date_time) {
        if (n === 'BeforeMarket') return 8 * 60;
        if (n === 'AfterMarket') return 16 * 60;
        return 0;
      }
      try {
        const date = new Date(report.earnings_date_time);
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Jerusalem',
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
        });
        const parts = formatter.formatToParts(date);
        const hours = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);
        const minutes = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
        return hours * 60 + minutes;
      } catch {
        if (n === 'BeforeMarket') return 8 * 60;
        if (n === 'AfterMarket') return 16 * 60;
        return 0;
      }
    };

    // מוקדם / מאוחר נשארים בקבוצות; בתוך כל קבוצה — שווי שוק מהגבוה לנמוך
    return [...dateReports].sort((a, b) => {
      const pa = getPriority(a.before_after_market);
      const pb = getPriority(b.before_after_market);
      if (pa !== pb) return pa - pb;
      return (
        earningsMarketCap(b) - earningsMarketCap(a) ||
        getTimeInIsrael(a) - getTimeInIsrael(b)
      );
    });
  }, [reportsByDate, selectedDate]);
  listLengthRef.current = filteredReports.length;
  selectedDateKeyRef.current = toDateKey(selectedDate);

  // איפוס דגל גלילה אוטומטית + מדידות גובה כשמשנים תאריך
  useEffect(() => {
    autoScrolledToAfterDateKeyRef.current = null;
    itemHeightByIndexRef.current = new Map();
  }, [selectedDate]);

  // בתצוגה יומית: אחרי שמסחר מוקדם נגמר — גלילה חד־פעמית למפריד "מסחר מאוחר"
  useEffect(() => {
    if (viewMode !== 'daily') return;
    if (filteredReports.length === 0) return;

    const dateKey = toDateKey(selectedDate);
    if (autoScrolledToAfterDateKeyRef.current === dateKey) return;

    const firstAfterIdx = filteredReports.findIndex(
      r => normalizeTiming(r.before_after_market) === 'AfterMarket',
    );
    // אין AfterMarket, או שהוא כבר בראש (אין BeforeMarket לפניו)
    if (firstAfterIdx <= 0) return;

    const hasBefore = filteredReports.some(
      r => normalizeTiming(r.before_after_market) === 'BeforeMarket',
    );
    if (!hasBefore) return;

    if (!isPreMarketOverForDay(filteredReports, isSelectedToday)) return;

    // מסמנים מיד — פעם אחת ליום; טיימר בלי cleanup כדי שרענון נתונים לא יבטל
    autoScrolledToAfterDateKeyRef.current = dateKey;
    const scheduledFor = dateKey;
    const idx = firstAfterIdx;
    setTimeout(() => {
      // אם עברנו תאריך בינתיים — הדגל אופס / השתנה
      if (autoScrolledToAfterDateKeyRef.current !== scheduledFor) return;
      if (selectedDateKeyRef.current !== scheduledFor) return;
      // מעדיפים offset ממדידות onLayout; אחרת scrollToIndex עם viewPosition: 0
      scrollItemToTop(idx, true);
    }, 160);
  }, [viewMode, filteredReports, selectedDate, isSelectedToday, scrollItemToTop]);

  // בניית נתוני השבוע (שני..שישי) לתצוגה השבועית — פיצול לפי מוקדם/מאוחר.
  const weekDays = useMemo<WeekDay[]>(() => {
    const monday = startOfWeekMonday(weekStart);
    const todayStr = new Date().toDateString();
    // שווי שוק מהגבוה לנמוך (כמו בתצוגה היומית)
    const sortByImportance = (a: EarningsReport, b: EarningsReport) =>
      earningsMarketCap(b) - earningsMarketCap(a) ||
      getWeeklySymbolDisplay(a.code).localeCompare(getWeeklySymbolDisplay(b.code));

    const days: WeekDay[] = [];
    for (let i = 0; i < 5; i++) {
      const date = new Date(monday);
      date.setDate(monday.getDate() + i);
      const dateKey = toDateKey(date);
      const list = reportsByDate[dateKey] ?? [];
      const before: EarningsReport[] = [];
      const after: EarningsReport[] = [];
      for (const r of list) {
        const n = normalizeTiming(r.before_after_market);
        if (n === 'AfterMarket') after.push(r);
        else before.push(r); // BeforeMarket או לא ידוע → מוקדם
      }
      before.sort(sortByImportance);
      after.sort(sortByImportance);
      days.push({
        dateKey,
        date,
        dayLabel: date.toLocaleDateString(appLocale(), { weekday: 'long' }),
        dateLabel: date.toLocaleDateString(appLocale(), { day: 'numeric', month: 'long' }),
        before,
        after,
        isToday: date.toDateString() === todayStr,
        // מפתח קיים (גם מערך ריק) = נשלף; חסר = עוד בטעינה
        loaded: dateKey in reportsByDate,
      });
    }
    return days;
  }, [reportsByDate, weekStart]);

  const weekLabel = useMemo(() => {
    const monday = startOfWeekMonday(weekStart);
    const friday = new Date(monday);
    friday.setDate(monday.getDate() + 4);
    const startDay = monday.getDate();
    const endDay = friday.getDate();
    const endMonth = friday.toLocaleDateString(appLocale(), { month: 'long' });
    const year = friday.getFullYear();
    if (monday.getMonth() === friday.getMonth()) {
      return i18n.t('auto.screens__News__EarningsReportsTab.s12', { v0: startDay, v1: endDay, v2: endMonth, v3: year });
    }
    const startMonth = monday.toLocaleDateString(appLocale(), { month: 'long' });
    return i18n.t('auto.screens__News__EarningsReportsTab.s13', { v0: startDay, v1: startMonth, v2: endDay, v3: endMonth, v4: year });
  }, [weekStart]);

  const isCurrentWeek = useMemo(
    () => startOfWeekMonday(weekStart).toDateString() === startOfWeekMonday(new Date()).toDateString(),
    [weekStart],
  );

  const goToPreviousWeek = useCallback(() => {
    void HapticFeedback.impactLight();
    setWeekStart(prev => {
      const d = startOfWeekMonday(prev);
      d.setDate(d.getDate() - 7);
      return d;
    });
  }, []);

  const goToNextWeek = useCallback(() => {
    void HapticFeedback.impactLight();
    setWeekStart(prev => {
      const d = startOfWeekMonday(prev);
      d.setDate(d.getDate() + 7);
      return d;
    });
  }, []);

  const goToCurrentWeek = useCallback(() => {
    void HapticFeedback.medium();
    setWeekStart(startOfWeekMonday(new Date()));
  }, []);

  // Realtime subscription — patch נקודתי ב-state במקום refetch. זול וחלק.
  useEffect(() => {
    // שם ייחודי לכל mount: supabase-js מחזיר ערוץ קיים לפי שם, ו-on() אחרי subscribe() זורק
    const channel = supabase
      .channel(`earnings_calendar_${Date.now()}_${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'earnings_calendar' },
        (payload) => {
          const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
          if (eventType === 'DELETE') {
            const oldRow = (payload.old ?? {}) as Partial<EarningsReport>;
            if (!oldRow.id) return;
            const oldDate = oldRow.report_date;
            EarningsService.removeReport(oldRow.id, oldDate);
            if (oldDate && loadedDatesRef.current.has(oldDate)) {
              setReportsByDate(prev => {
                const list = prev[oldDate];
                if (!list) return prev;
                const next = list.filter(r => r.id !== oldRow.id);
                if (next.length === list.length) return prev;
                return { ...prev, [oldDate]: next };
              });
            }
            return;
          }

          const row = (payload.new ?? {}) as EarningsReport;
          if (!row.id || !row.report_date) return;
          // מעדכנים גם את ה-cache ברמת ה-service
          EarningsService.patchReport(row);

          // מעדכנים state רק אם היום כבר ב-window הטעון
          if (!loadedDatesRef.current.has(row.report_date)) return;
          setReportsByDate(prev => {
            const list = prev[row.report_date] ?? [];
            const idx = list.findIndex(r => r.id === row.id);
            const nextList = idx >= 0
              ? [...list.slice(0, idx), row, ...list.slice(idx + 1)]
              : [...list, row];
            return { ...prev, [row.report_date]: nextList };
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  // רענון ידני (pull-to-refresh) — מאפס cache וטוען את החלון הנוכחי מחדש.
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      EarningsService.clearCache();
      loadedDatesRef.current.clear();
      if (viewMode === 'weekly') {
        await loadWeek(startOfWeekMonday(weekStart));
      } else {
        await loadWindowAround(selectedDate, { forceReload: true });
      }
    } finally {
      void HapticFeedback.impactLight();
    }
  }, [viewMode, weekStart, selectedDate, loadWeek, loadWindowAround]);

  // לחיצה על דוח → שיט פירוט (תוצאות, גרף בטיים־פריים נמוך, פרטים)
  const [detailReport, setDetailReport] = useState<EarningsReport | null>(null);
  const handleReportPress = useCallback((report: EarningsReport) => {
    void HapticFeedback.selection();
    setDetailReport(report);
  }, []);

  // לחיצה ארוכה על דוח → שיט שיתוף (כמו חדשה)
  const [shareReport, setShareReport] = useState<EarningsReport | null>(null);
  const handleReportLongPress = useCallback((report: EarningsReport) => {
    void HapticFeedback.impactMedium();
    setShareReport(report);
  }, []);
  // כמו שיתוף חדשה: ShareDestinationSheet עם כרטיס (צ׳אט / ציוצים)
  const shareAttachment = useMemo(
    () => (shareReport ? buildEarningsAttachment(shareReport as unknown as Parameters<typeof buildEarningsAttachment>[0]) : null),
    [shareReport],
  );


  const openedReportFromPushRef = useRef<string | null>(null);
  const reportsByDateRef = useRef(reportsByDate);
  reportsByDateRef.current = reportsByDate;

  // פתיחה מהתראת Push (earnings_report_id / ticker+date)
  useEffect(() => {
    const pushKey = `${openReportId || ''}|${openTicker || ''}|${openReportDate || ''}`;
    if (!openReportId && !openTicker) {
      openedReportFromPushRef.current = null;
      return;
    }
    if (openedReportFromPushRef.current === pushKey) return;
    let cancelled = false;

    const findInLoaded = (): EarningsReport | null => {
      const loaded = reportsByDateRef.current;
      if (openReportId) {
        for (const list of Object.values(loaded)) {
          const hit = list.find((r) => r.id === openReportId);
          if (hit) return hit;
        }
      }
      if (openTicker && openReportDate) {
        const dayList = loaded[openReportDate] || [];
        const tickerUpper = openTicker.toUpperCase();
        return (
          dayList.find(
            (r) =>
              (r.ticker || r.code || '').toUpperCase() === tickerUpper ||
              (r.code || '').toUpperCase().replace(/\.US$/i, '') ===
                tickerUpper.replace(/\.US$/i, ''),
          ) || null
        );
      }
      return null;
    };

    const openFromParams = async () => {
      // מפוש: תמיד שורה טרייה מהשרת קודם — הפוש נשלח אחרי שהתוצאות נכתבו, אבל הרשימה
      // הטעונה (cache / state מלפני) עוד בלי actual → השיט נפתח ריק עד רענון ידני.
      // הרשימה הטעונה רק כגיבוי (רשת נכשלה).
      let report: EarningsReport | null = null;
      if (openReportId) {
        report = await EarningsService.getById(openReportId);
      }
      if (!report && openTicker) {
        const bySymbol = await EarningsService.getBySymbol(openTicker);
        if (openReportDate) {
          report =
            bySymbol.find((r) => (r.report_date || r.date) === openReportDate) ||
            null;
        } else {
          report = bySymbol[0] || null;
        }
      }
      if (cancelled) return;
      if (report?.id && report.report_date) {
        // גם הרשימה וה-cache מתעדכנים — אחרי סגירת השיט רואים את אותן תוצאות
        const fresh = report;
        EarningsService.patchReport(fresh);
        if (loadedDatesRef.current.has(fresh.report_date)) {
          setReportsByDate((prev) => {
            const list = prev[fresh.report_date] ?? [];
            const idx = list.findIndex((r) => r.id === fresh.id);
            const nextList =
              idx >= 0 ? [...list.slice(0, idx), fresh, ...list.slice(idx + 1)] : [...list, fresh];
            return { ...prev, [fresh.report_date]: nextList };
          });
        }
      }
      if (!report) report = findInLoaded();
      if (!report) {
        openedReportFromPushRef.current = pushKey;
        onOpenReportConsumed?.();
        return;
      }
      openedReportFromPushRef.current = pushKey;
      const dateStr = report.report_date || report.date;
      if (dateStr) {
        setSelectedDate(new Date(`${dateStr}T12:00:00`));
      }
      handleReportPress(report);
      onOpenReportConsumed?.();
    };

    void openFromParams();
    return () => {
      cancelled = true;
    };
  }, [
    openReportId,
    openTicker,
    openReportDate,
    handleReportPress,
    onOpenReportConsumed,
  ]);

  // שיט פתוח מחזיק עותק של הדוח — מסונכרן לשורה העדכנית ברשימה (realtime / רענון),
  // כך שתוצאות שנכתבות בזמן שהשיט פתוח מופיעות בו מיד
  useEffect(() => {
    if (!detailReport?.id) return;
    const date = detailReport.report_date;
    const list = date ? reportsByDate[date] : undefined;
    const latest = list?.find((r) => r.id === detailReport.id);
    if (latest && latest !== detailReport) setDetailReport(latest);
  }, [reportsByDate, detailReport]);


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
          <DayNavBlurButton onPress={goToPreviousDay} style={{ backgroundColor: DesignTokens.colors.background.primary }}>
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
              >{i18n.t('auto.screens__News__EarningsReportsTab.s14')}</Text>
            )}
          </View>

          <DayNavBlurButton onPress={goToNextDay} style={{ backgroundColor: DesignTokens.colors.background.primary }}>
            <Ionicons name={dirIcon('chevron-back')} size={20} color={DesignTokens.colors.text.primary} />
          </DayNavBlurButton>
        </View>
      </UICard>
    </View>
  );

  // רינדור דיווח עם מרווח בין סוגים
  const renderReport = ({ item, index }: { item: EarningsReport; index: number }) => {
    const reports = filteredReports;
    const currentType = normalizeTiming(item.before_after_market);
    const prevType = index > 0 ? normalizeTiming(reports[index - 1].before_after_market) : null;
    
    // בדיקה אם זה הפריט הראשון של BeforeMarket
    const isFirstBeforeMarket = currentType === 'BeforeMarket' && (index === 0 || prevType !== 'BeforeMarket');
    const isListHead = index === 0;
    
    // מפריד "מסחר מאוחר" בפעם הראשונה שמופיע AfterMarket
    const isFirstAfterMarket =
      currentType === 'AfterMarket' &&
      (index === 0 || prevType !== 'AfterMarket');
    
    // עטיפת View יחידה (לא Fragment) — חובה למדידת גובה תקינה ב-FlatList/scrollToIndex
    return (
      <View
        onLayout={(e) => {
          itemHeightByIndexRef.current.set(index, e.nativeEvent.layout.height);
        }}
      >
        {isFirstBeforeMarket && (
          <SectionDivider
            label={i18n.t('auto.screens__News__EarningsReportsTab.s15')}
            icon={Sun}
            session="before"
            marginTop={isListHead ? 0 : DIVIDER_GAP_TOP}
          />
        )}
        {isFirstAfterMarket && (
          <SectionDivider label={i18n.t('auto.screens__News__EarningsReportsTab.s16')} icon={Moon} session="after" marginTop={DIVIDER_GAP_BETWEEN_SESSIONS} />
        )}
        <View style={undefined}>
          <EarningsReportCard
            report={item}
            onPress={handleReportPress}
            onLongPress={handleReportLongPress}
          />
        </View>
      </View>
    );
  };

  // רינדור רשימה ריקה
  const renderEmptyState = () => {
    if (loadFailed) return <ErrorState onRetry={() => void handleRefresh()} />;
    const isToday = selectedDate.toDateString() === new Date().toDateString();
    const dateStr = selectedDate.toLocaleDateString(appLocale(), { 
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });
    
    // מציאת הדיווחים הקרובים ביותר מתוך החלון הטעון
    const selectedDateStr = toDateKey(selectedDate);
    const closestReports = Object.entries(reportsByDate)
      .filter(([date]) => date >= selectedDateStr)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([, list]) => list)
      .slice(0, 3);
    
    const hasClosestReports = closestReports.length > 0;
    const closestDate = hasClosestReports ? new Date(closestReports[0].report_date) : null;
    // יום שנטען בהצלחה ואין בו דיווחים — בלי כפתור רענון. כשל טעינה (היום לא במפה) שומר רענון כניסיון חוזר.
    const dayReports = reportsByDate[selectedDateStr];
    const isSuccessfulEmptyDay = Array.isArray(dayReports) && dayReports.length === 0;
    const daysUntilClosest = closestDate 
      ? Math.ceil((closestDate.getTime() - selectedDate.getTime()) / (1000 * 60 * 60 * 24))
      : null;

    return (
      <EmptyState icon="notifications-outline" title={isToday ? i18n.t('auto.screens__News__EarningsReportsTab.s17') : i18n.t('auto.screens__News__EarningsReportsTab.s18', { v0: dateStr })} subtitle={isToday 
            ? i18n.t('auto.screens__News__EarningsReportsTab.s19')
            : i18n.t('auto.screens__News__EarningsReportsTab.s20', { v0: dateStr })}>
        {hasClosestReports && closestDate && (
          <UIButton
            title={i18n.t('auto.screens__News__EarningsReportsTab.s21', { v0: closestDate.toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' }) })}
            variant="primary"
            onPress={() => setSelectedDate(closestDate)}
            style={{ marginTop: APP_LAYOUT.componentGap }}
          />
        )}
        {!isSuccessfulEmptyDay && (
          <UIButton
            title={i18n.t('auto.screens__News__EarningsReportsTab.s22')}
            variant="secondary"
            onPress={handleRefresh}
            style={{ marginTop: APP_LAYOUT.cardStackGap }}
          />
        )}
      </EmptyState>
    );
  };

  const hasCachedReports = Object.keys(reportsByDate).length > 0;
  if (loading && !hasCachedReports) {
    return (
      <View style={{ flex: 1 }}>
        {viewMode === 'daily' ? renderDateNavigator() : null}
        <View style={{ flex: 1, paddingTop: LIST_CONTENT_PADDING_TOP }}>
          <EarningsReportsListSkeleton />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {viewMode === 'weekly' ? (
        <EarningsWeeklyView
          weekDays={weekDays}
          weekLabel={weekLabel}
          isCurrentWeek={isCurrentWeek}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          onReportPress={handleReportPress}
          onPrevWeek={goToPreviousWeek}
          onNextWeek={goToNextWeek}
          onGoToCurrentWeek={goToCurrentWeek}
          bottomPad={isCurrentWeek ? DesignTokens.spacing.lg : DesignTokens.spacing.lg + 84}
        />
      ) : (
        <>
          <View style={{ flex: 1, minHeight: 0 }}>
            {renderDateNavigator()}
            <FlashList onLayout={refreshRing.onLayout}
              ref={flatListRef}
              data={filteredReports}
              keyExtractor={(item, index) => `${item.id}-${index}`}
              renderItem={({ item, index }) => renderReport({ item, index })}
              style={{ flex: 1 }}
            refreshControl={
              <RefreshControl hideNative
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={DesignTokens.colors.success.main}
                colors={[DesignTokens.colors.success.main]}
              />
            }
            ListEmptyComponent={renderEmptyState}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, paddingTop: LIST_CONTENT_PADDING_TOP, paddingBottom: listBottomPad }}
            onScroll={chainRing(refreshRing.onScroll, handleScroll)}
            scrollEventThrottle={16}
            />
<RefreshRing ring={refreshRing} />
          </View>

          {!isSelectedToday ? (
            <View style={fabStyles.wrap} pointerEvents="box-none">
              <UIButton
                title={i18n.t('auto.screens__News__EarningsReportsTab.s23')}
                variant="secondary"
                icon="today-outline"
                iconPosition="right"
                onPress={goToToday}
                haptic={false}
              />
            </View>
          ) : null}
        </>
      )}

      {/* כפתור גלילה לראש — מיקום כמו צ'אט (ימין תחתון), זכוכית UICard glass/light, גודל 44 */}
      {viewMode === 'daily' && showScrollToTop && (
        <Animated.View
          style={{
            position: 'absolute',
            bottom: isSelectedToday ? fabBottomInset : fabBottomInset + 72,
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
              accessibilityLabel={i18n.t('auto.screens__News__EarningsReportsTab.s24')}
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

      <EarningsDetailSheet
        visible={!!detailReport}
        report={detailReport}
        onClose={() => setDetailReport(null)}
      />
      <ShareDestinationSheet
        visible={!!shareAttachment}
        attachment={shareAttachment}
        onClose={() => setShareReport(null)}
      />
    </View>
  );
}
