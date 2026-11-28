import { ROOT_DIR, UI_DIR } from '../../../lib/i18n/direction';
import { SkeletonLine } from '../../../components/ui/SkeletonLoader';
import i18n from '../../../lib/i18n';
/**
 * לוח הבקרה של יומן המסחר (בסקירה, מתחת לגרף וחלוקת הנכסים) — באותה שפה כמו תיק האינסיידרים:
 * כותרת סקשן על רקע המסך, ומתחתיה פאנל רשימה בלי ריפוד עם שורות ברוחב מלא וקווים מפרידים.
 * • פוזיציות פתוחות — כמו «אחזקות» באינסיידרים: שווי, תשואה לא ממומשת, נקודת צבע כמו בעוגה
 * • עסקאות אחרונות — חמש האחרונות שנסגרו, עם רווח/הפסד ותשואה
 * • סטטיסטיקה — כרטיס כמו בהגדרות, שורה לכל נתון: אחוז הצלחה, עסקאות, רווח/הפסד ממוצע, היחס, רווח ממומש
 * הכל מנתונים שהסקירה כבר טוענת (פוזיציות + מחירים חיים, עסקאות סגורות) — בלי קריאות שרת נוספות.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ArrowLeftRight, PieChart, Scale, TrendingDown, TrendingUp, Wallet, type LucideIcon } from '../../../components/ui/icons';
import UICard from '../../../components/ui/UICard';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { UI_CARD_RADIUS } from '../../../components/ui/appLayout';
import { TickerLogo } from './TickerLogo';
import { formatNumber, formatPercent, getCurrencySymbol } from '../utils/format';
import { toDataIsland } from '../../DarkPool/utils/bidi';
import { HoldingsListRow, useHoldingsPieColors } from '../../DarkPool/components/HoldingsPieSection';
import {
  JOURNAL_LAYOUT,
  JOURNAL_TYPE,
  journalCardTitleStyle,
  journalPhysicalRightText,
  journalSectionTitleStyle,
} from '../../Journal/journalLayout';
import type { PortfolioHolding, Trade } from '../portfolioTypes';

type Tokens = ReturnType<typeof useDesignTokens>;
type Styles = ReturnType<typeof createStyles>;

/** +$736.60 / -$12.00 — סמל צמוד למספר, כמו בכותרת «שווי תיק» */
const signed = (v: number, currency: string) =>
  `${v < 0 ? '-' : '+'}${getCurrencySymbol(currency)}${formatNumber(Math.abs(v), 2)}`;
const money = (v: number, currency: string) => `${getCurrencySymbol(currency)}${formatNumber(v, 2)}`;
const toneColor = (v: number, t: Tokens) =>
  v > 0 ? t.colors.primary.main : v < 0 ? t.colors.text.danger : t.colors.text.secondary;

/* ── פוזיציות פתוחות ── */
export function JournalOpenPositionsCard({
  holdings,
  currency,
  onPressPosition,
}: {
  holdings: PortfolioHolding[];
  currency: string;
  /** לחיצה על שורה → הפוזיציה בטאב הפוזיציות */
  onPressPosition?: (symbol: string) => void;
}) {
  const t = useDesignTokens();
  const s = useMemo(() => createStyles(t), [t]);
  const { rows, alloc } = useMemo(() => {
    // כמה עסקאות פתוחות באותו טיקר = שורה אחת (סכום שווי ורווח; תשואה לפי העלות המשותפת)
    const bySymbol = new Map<string, PortfolioHolding>();
    for (const h of holdings) {
      const prev = bySymbol.get(h.symbol);
      if (!prev) {
        bySymbol.set(h.symbol, { ...h });
        continue;
      }
      const value = prev.value + h.value;
      const gain = prev.unrealized_gain + h.unrealized_gain;
      const cost = value - gain;
      bySymbol.set(h.symbol, {
        ...prev,
        quantity: prev.quantity + h.quantity,
        value,
        unrealized_gain: gain,
        unrealized_gain_pct: cost !== 0 ? (gain / Math.abs(cost)) * 100 : 0,
      });
    }
    const sorted = [...bySymbol.values()].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    const total = sorted.reduce((sum, h) => sum + Math.abs(h.value), 0);
    return {
      rows: sorted,
      alloc: sorted.map((h) => ({
        ticker: h.symbol,
        allocation_pct: total > 0 ? (Math.abs(h.value) / total) * 100 : 0,
        market_value: Math.abs(h.value),
      })),
    };
  }, [holdings]);
  const colorByTicker = useHoldingsPieColors(alloc);
  if (!rows.length) return null;
  return (
    <Section s={s} title={i18n.t('auto.screens__Portfolios__components__JournalDashboard.s1')}>
      <Panel s={s}>
        {rows.map((h, i) => (
          <React.Fragment key={h.symbol}>
            <TouchableOpacity
              activeOpacity={onPressPosition ? 0.7 : 1}
              disabled={!onPressPosition}
              onPress={() => onPressPosition?.(h.symbol)}
              accessibilityRole={onPressPosition ? 'button' : undefined}
            >
              <HoldingsListRow
                ticker={h.symbol}
                allocationLabel={`${alloc[i].allocation_pct.toFixed(1)}%`}
                valueLabel={money(h.value, currency)}
                returnLabel={formatPercent(h.unrealized_gain_pct)}
                returnPct={h.unrealized_gain_pct}
                colorByTicker={colorByTicker}
              />
            </TouchableOpacity>
            {i < rows.length - 1 ? <View style={s.divider} /> : null}
          </React.Fragment>
        ))}
      </Panel>
    </Section>
  );
}

/* ── עסקאות אחרונות ── */
export function JournalRecentTradesCard({ trades, currency }: { trades: Trade[]; currency: string }) {
  const t = useDesignTokens();
  const s = useMemo(() => createStyles(t), [t]);
  const recent = useMemo(
    () =>
      trades
        .filter((x) => x.profit_loss != null)
        .sort((a, b) => String(b.exit_date ?? '').localeCompare(String(a.exit_date ?? '')))
        .slice(0, 5),
    [trades]
  );
  if (!recent.length) return null;
  return (
    <Section s={s} title={i18n.t('auto.screens__Portfolios__components__JournalDashboard.s2')}>
      <Panel s={s}>
        {recent.map((x, i) => (
          <Row
            key={`${x.id ?? x.symbol}-${i}`}
            s={s}
            last={i === recent.length - 1}
            symbol={x.symbol}
            title={x.symbol}
            badge={
              x.direction === 'short'
                ? { label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s3'), color: t.colors.text.danger }
                : { label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s4'), color: t.colors.primary.main }
            }
            // נטו: טיקר, לונג/שורט ורווח/הפסד — בלי מחירים, תאריך או תשואה
            value={signed(x.profit_loss ?? 0, currency)}
            color={toneColor(x.profit_loss ?? 0, t)}
          />
        ))}
      </Panel>
    </Section>
  );
}

/* ── סטטיסטיקה ── */
export type StatCell = {
  icon: LucideIcon;
  label: string;
  value: string;
  color: string;
};

export function JournalStatsCard({ trades, currency }: { trades: Trade[]; currency: string }) {
  const t = useDesignTokens();
  const cells = useMemo<StatCell[] | null>(() => {
    const pnl = trades.filter((x) => x.profit_loss != null).map((x) => x.profit_loss ?? 0);
    if (pnl.length < 2) return null;
    const wins = pnl.filter((v) => v > 0);
    const losses = pnl.filter((v) => v < 0);
    const avgWin = wins.length ? wins.reduce((a, b) => a + b, 0) / wins.length : null;
    const avgLoss = losses.length ? losses.reduce((a, b) => a + b, 0) / losses.length : null;
    const total = pnl.reduce((a, b) => a + b, 0);
    // כמה רווח ממוצע על כל דולר הפסד ממוצע
    const ratio = avgWin != null && avgLoss != null && avgLoss < 0 ? avgWin / Math.abs(avgLoss) : null;
    const primary = t.colors.text.primary;
    return [
      { icon: PieChart, label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s5'), value: `${Math.round((wins.length / pnl.length) * 100)}%`, color: primary },
      { icon: ArrowLeftRight, label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s6'), value: String(pnl.length), color: primary },
      {
        icon: TrendingUp,
        label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s7'),
        value: avgWin != null ? signed(avgWin, currency) : '—',
        color: avgWin != null ? t.colors.primary.main : t.colors.text.secondary,
      },
      {
        icon: TrendingDown,
        label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s8'),
        value: avgLoss != null ? signed(avgLoss, currency) : '—',
        color: avgLoss != null ? t.colors.text.danger : t.colors.text.secondary,
      },
      { icon: Scale, label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s9'), value: ratio != null ? ratio.toFixed(2) : '—', color: primary },
      { icon: Wallet, label: i18n.t('auto.screens__Portfolios__components__JournalDashboard.s10'), value: signed(total, currency), color: toneColor(total, t) },
    ];
  }, [trades, currency, t]);
  if (!cells) return null;
  return <JournalStatsList title={i18n.t('auto.screens__Portfolios__components__JournalDashboard.s11')} cells={cells} />;
}

/**
 * סטטיסטיקה ככרטיס הגדרות (הטופו — «שורת תפריט»): שורה לכל נתון, אייקון 20 ב-text.primary מימין,
 * 12 עד הכותרת, הערך בצד שמאל, ריפוד 15/16 וקווים מפרידים — בלי רשת ובלי עיגולי אייקון.
 * משותף לסקירה ולסטטיסטיקות החודש בלוח השנה.
 */
export function JournalStatsList({
  title,
  cells,
  style,
  loading = false,
}: {
  title: string;
  cells: StatCell[];
  style?: ViewStyle;
  /** טעינה: הכותרות והאייקונים אמיתיים, רק הערכים בשלד */
  loading?: boolean;
}) {
  const t = useDesignTokens();
  const s = useMemo(() => createStyles(t), [t]);
  return (
    <Section s={s} title={title} style={style}>
      <Panel s={s}>
        {cells.map((c, i) => {
          const Icon = c.icon;
          return (
            <React.Fragment key={c.label}>
              {/* LTR פיזי כמו בהגדרות: ערך משמאל · כותרת · אייקון מימין */}
              <View style={s.statRow}>
                {loading ? (
                  <SkeletonLine lineHeight={JOURNAL_TYPE.cardTitle.lineHeight} width={56} box={14} style={{ marginRight: 12 }} />
                ) : (
                  <Text style={[s.statValue, { color: c.color }]} numberOfLines={1}>
                    {toDataIsland(c.value)}
                  </Text>
                )}
                <Text style={s.statTitle} numberOfLines={1}>{c.label}</Text>
                <View style={s.statIcon}>
                  <Icon size={20} color={t.colors.text.primary} strokeWidth={2} />
                </View>
              </View>
              {i < cells.length - 1 ? <View style={s.divider} /> : null}
            </React.Fragment>
          );
        })}
      </Panel>
    </Section>
  );
}

function Section({
  s,
  title,
  style,
  children,
}: {
  s: Styles;
  title: string;
  style?: ViewStyle;
  children: React.ReactNode;
}) {
  return (
    <View style={[s.section, style]}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

/** פאנל רשימה כמו באינסיידרים — בלי ריפוד, השורות ברוחב מלא */
function Panel({ s, children }: { s: Styles; children: React.ReactNode }) {
  return (
    <UICard variant="soft" glassIntensity="light" padding="none" style={s.panel} contentContainerStyle={s.panelInner}>
      {children}
    </UICard>
  );
}

/**
 * שורה RTL כמו «עסקאות אחרונות» באינסיידרים:
 *   [לוגו/אייקון] כותרת              +$סכום
 *                 פירוט              תשואה
 */
function Row({
  s,
  symbol,
  icon,
  iconColor,
  title,
  badge,
  meta,
  value,
  valueSub,
  color,
  last,
}: {
  s: Styles;
  symbol?: string;
  /** תגית ליד הכותרת — למשל לונג / שורט */
  badge?: { label: string; color: string };
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  iconColor?: string;
  title: string;
  meta?: string;
  value: string;
  valueSub?: string;
  color: string;
  last: boolean;
}) {
  return (
    <>
      <View style={s.row}>
        {symbol ? (
          <TickerLogo symbol={symbol} size={36} borderRadius={18} />
        ) : (
          <View style={s.iconBadge}>
            <Ionicons name={icon ?? 'ellipse-outline'} size={20} color={iconColor} />
          </View>
        )}
        <View style={s.rowGap} />
        <View style={s.rowText}>
          <View style={s.rowTitleLine}>
            <Text style={symbol ? s.rowTicker : s.rowTitle} numberOfLines={1}>
              {symbol ? toDataIsland(title) : title}
            </Text>
            {badge ? (
              <View style={[s.badge, { backgroundColor: `${badge.color}1F` }]}>
                <Text style={[s.badgeText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            ) : null}
          </View>
          {meta ? <Text style={s.rowMeta} numberOfLines={1}>{meta}</Text> : null}
        </View>
        <View style={s.rowValueCol}>
          <Text style={[s.rowValue, { color }]} numberOfLines={1}>{toDataIsland(value)}</Text>
          {valueSub ? (
            <Text style={[s.rowValueSub, { color }]} numberOfLines={1}>{toDataIsland(valueSub)}</Text>
          ) : null}
        </View>
      </View>
      {!last ? <View style={s.divider} /> : null}
    </>
  );
}

function createStyles(t: Tokens) {
  return StyleSheet.create({
    section: { marginBottom: JOURNAL_LAYOUT.sectionGap },
    sectionTitle: {
      ...journalSectionTitleStyle,
      color: t.colors.text.primary,
      marginBottom: JOURNAL_LAYOUT.sectionHeaderToContent,
    },
    panel: { borderRadius: UI_CARD_RADIUS, overflow: 'hidden', alignSelf: 'stretch', width: '100%' },
    panelInner: { width: '100%', alignSelf: 'stretch' },
    divider: {
      height: 1,
      backgroundColor: t.colors.border.divider,
      marginHorizontal: JOURNAL_LAYOUT.cardPadding,
      alignSelf: 'stretch',
    },

    /* שורות רשימה */
    row: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'stretch',
      width: '100%',
      paddingVertical: JOURNAL_LAYOUT.cardTitleToBodyGap,
      paddingHorizontal: JOURNAL_LAYOUT.cardPadding,
      minHeight: 56,
    },
    rowGap: { width: 12, flexShrink: 0 },
    rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, justifyContent: 'center' },
    // כותרת + תגית בשורה אחת, צמודות לימין
    rowTitleLine: { direction: UI_DIR, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
    badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
    badgeText: {
      fontSize: JOURNAL_TYPE.caption.fontSize - 1,
      lineHeight: JOURNAL_TYPE.caption.lineHeight - 2,
      fontWeight: '700',
    },
    rowTicker: {
      direction: ROOT_DIR,
      textAlign: 'right',
      writingDirection: 'ltr',
      fontSize: JOURNAL_TYPE.cardBody.fontSize,
      lineHeight: JOURNAL_TYPE.cardBody.lineHeight,
      fontWeight: JOURNAL_TYPE.cardTitle.fontWeight,
      fontVariant: ['tabular-nums'],
      color: t.colors.text.primary,
    },
    rowMeta: {
      ...journalPhysicalRightText,
      marginTop: JOURNAL_LAYOUT.cardTitleToSubtitleGap,
      fontSize: JOURNAL_TYPE.caption.fontSize,
      lineHeight: JOURNAL_TYPE.caption.lineHeight,
      fontWeight: JOURNAL_TYPE.caption.fontWeight,
      fontVariant: ['tabular-nums'],
      color: t.colors.text.secondary,
    },
    rowTitle: {
      ...journalPhysicalRightText,
      fontSize: JOURNAL_TYPE.cardBody.fontSize,
      lineHeight: JOURNAL_TYPE.cardBody.lineHeight,
      fontWeight: JOURNAL_TYPE.cardTitle.fontWeight,
      color: t.colors.text.primary,
    },
    iconBadge: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.colors.selection.subtle,
    },
    /* סטטיסטיקה — שורת תפריט כמו בהגדרות (ProfileSettingsUI menuRow) */
    statRow: {
      direction: 'ltr',
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'stretch',
      paddingVertical: 15,
      paddingHorizontal: JOURNAL_LAYOUT.cardPadding,
    },
    statValue: {
      ...journalCardTitleStyle,
      // cardTitle מגיע עם width:100% — בלי האיפוס הערך תופס את כל השורה ודוחף החוצה את התווית והאייקון
      width: 'auto',
      alignSelf: 'auto',
      flexShrink: 0,
      marginRight: 12,
      fontVariant: ['tabular-nums'],
      writingDirection: 'ltr',
      textAlign: 'left',
    },
    statTitle: {
      ...journalCardTitleStyle,
      ...journalPhysicalRightText,
      flex: 1,
      minWidth: 0,
      color: t.colors.text.primary,
    },
    statIcon: { marginLeft: 12, alignItems: 'center', justifyContent: 'center' },
    rowValueCol: { flexShrink: 0, marginStart: 12, alignItems: 'flex-start', direction: 'ltr' },
    rowValue: {
      fontSize: JOURNAL_TYPE.cardBody.fontSize,
      lineHeight: JOURNAL_TYPE.cardBody.lineHeight,
      fontWeight: JOURNAL_TYPE.cardTitle.fontWeight,
      fontVariant: ['tabular-nums'],
      writingDirection: 'ltr',
      textAlign: 'left',
    },
    rowValueSub: {
      marginTop: JOURNAL_LAYOUT.cardTitleToSubtitleGap,
      fontSize: JOURNAL_TYPE.caption.fontSize,
      lineHeight: JOURNAL_TYPE.caption.lineHeight,
      fontWeight: JOURNAL_TYPE.caption.fontWeight,
      fontVariant: ['tabular-nums'],
      writingDirection: 'ltr',
      textAlign: 'left',
    },
  });
}
