import { ROOT_DIR, UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
/**
 * שיט פירוט דוח רווח — לפי הטופו:
 * כרטיס ראשי (פס צבע לפי ההפתעה): לוגו / $TICKER / חברה + תגית מועד·תאריך·רבעון,
 * ושתי עמודות — רווח למניה | הכנסות: ערך בצבע עם אחוז, ו«מכה» / «מפספסת» מתחת.
 * «מועד הדיווח» — שורות עם אייקונים (תאריך, מועד, רבעון),
 * ו«תנועת המניה» — TradingView בטיים־פריים נמוך עם מסחר מורחב.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import UICard from '../../components/ui/UICard';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import {
  APP_TYPE,
  appPhysicalRightText,
  appCardBodyStyle,
  appCardTitleStyle,
  appGroupLabelStyle,
  appPhysicalLeftText,
  appSheetTitleStyle,
} from '../../components/ui/appType';
import { DayNavBlurButton, HEADER_BACK_BTN_SIZE } from '../../components/ui/DayNavBlurButton';
import { TickerLogo } from '../../components/ui/TickerLogo';
import { MarketsTradingView } from '../Markets/components/MarketsTradingView';
import { getTradingViewEarningsChartHTML } from '../Markets/embeds/tradingViewEmbeds';
import { useTheme } from '../../context/ThemeContext';
import { HapticFeedback } from '../../utils/hapticFeedback';
import EarningsService, { type EarningsReport } from '../../services/earningsService';
import { HistoryCard, ResultsCard, type HistoryPoint } from './EarningsResultsViz';
import ShareDestinationSheet from '../../components/share/ShareDestinationSheet';
import { buildEarningsAttachment } from '../../types/shareableEntity';
import { SESSION_ACCENT } from './sessionPillColors';

type IonName = React.ComponentProps<typeof Ionicons>['name'];

const SHEET_SNAP = 0.92;
const CHART_HEIGHT = 560; // ×2 — the chart is the point of this sheet

type Props = {
  visible: boolean;
  report: EarningsReport | null;
  onClose: () => void;
};

function toNum(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().toUpperCase().replace(/[$,]/g, '');
  let mult = 1;
  if (s.endsWith('B')) { mult = 1e9; s = s.slice(0, -1); }
  else if (s.endsWith('M')) { mult = 1e6; s = s.slice(0, -1); }
  else if (s.endsWith('K')) { mult = 1e3; s = s.slice(0, -1); }
  const n = Number(s) * mult;
  return Number.isFinite(n) ? n : null;
}

const fmtEps = (n: number | null) => (n == null ? '—' : `$${n.toFixed(2)}`);
function fmtRevenue(n: number | null): string {
  if (n == null) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
}
function surprisePct(actual: number | null, est: number | null): number | null {
  if (actual == null || est == null || est === 0) return null;
  return ((actual - est) / Math.abs(est)) * 100;
}
function symbolOf(report: EarningsReport): string {
  return (report.ticker || (report.code || '').replace(/\.US$/i, '') || '').trim().toUpperCase();
}
function timingOf(report: EarningsReport): { label: string; icon: IonName; color: string } | null {
  const t = `${report.before_after_market ?? ''} ${report.report_time ?? ''}`.toLowerCase();
  if (t.includes('before') || t.includes('bmo')) return { label: i18n.t('auto.screens__News__EarningsDetailSheet.s4'), icon: 'sunny-outline', color: SESSION_ACCENT.before };
  if (t.includes('after') || t.includes('amc')) return { label: i18n.t('auto.screens__News__EarningsDetailSheet.s5'), icon: 'moon-outline', color: SESSION_ACCENT.after };
  return null;
}
function dateLabel(iso?: string | null): string {
  const d = (iso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '—';
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
}

export default function EarningsDetailSheet({ visible, report, onClose }: Props) {
  const tokens = useDesignTokens();
  return (
    <BottomSheet
      isOpen={visible && !!report}
      onClose={onClose}
      snapPoints={[SHEET_SNAP]}
      fitContent
      edgeToEdge
      showHandle
      enablePanDownToClose
      useModal
      showBrandBackground={false}
      showBrandWatermark={false}
      backgroundColor={tokens.colors.background.primary}
      topCornerRadius={tokens.borderRadius.xl}
      contentPaddingBottom={0}
    >
      {report ? <Body report={report} onClose={onClose} /> : null}
    </BottomSheet>
  );
}

function Body({ report, onClose }: { report: EarningsReport; onClose: () => void }) {
  // שיט השיתוף נפתח מעל השיט הזה (לא אחרי סגירה — שני מודלים ברצף ב-iOS הקפיאו את המסך)
  const [shareOpen, setShareOpen] = React.useState(false);
  const shareAttachment = useMemo(
    () => buildEarningsAttachment(report as unknown as Parameters<typeof buildEarningsAttachment>[0]),
    [report],
  );
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useStyles();

  const symbol = symbolOf(report);
  const company = (report.company_name || report.asset_name || '').trim();
  const timing = timingOf(report);
  const epsActual = toNum(report.actual);
  const epsEst = toNum(report.estimate ?? report.eps_estimate);
  const revActual = toNum(report.revenue_actual);
  const revEst = toNum(report.revenue_estimate ?? report.revenue_estimate_avg);
  const epsPct = toNum(report.percent) ?? surprisePct(epsActual, epsEst);
  const revPct = toNum(report.revenue_surprise_percent) ?? surprisePct(revActual, revEst);
  const reported = epsActual != null || revActual != null;
  const quarter =
    report.period || report.period_year ? [report.period, report.period_year].filter(Boolean).join(' ') : null;


  // Last quarters of the same company (EPS), up to and including this report
  const [history, setHistory] = React.useState<HistoryPoint[]>([]);
  React.useEffect(() => {
    const code = report.code || (symbol ? `${symbol}.US` : '');
    if (!code) return;
    let cancelled = false;
    void EarningsService.getBySymbol(code).then((rows) => {
      if (cancelled) return;
      const upTo = (report.report_date ?? '').slice(0, 10);
      const pts = rows
        .filter((r) => (r.report_date ?? '').slice(0, 10) <= upTo)
        .slice(0, 5)
        .map((r) => ({
          date: (r.report_date ?? '').slice(0, 10),
          actual: toNum(r.actual),
          estimate: toNum(r.estimate ?? r.eps_estimate),
        }))
        .filter((p) => p.actual != null || p.estimate != null)
        .reverse();
      setHistory(pts);
    });
    return () => {
      cancelled = true;
    };
  }, [report.code, report.report_date, symbol]);

  const chartHtml = useMemo(
    () => getTradingViewEarningsChartHTML(symbol, report.report_date, isDarkMode),
    [symbol, report.report_date, isDarkMode],
  );

  return (
    <View style={styles.container}>
      {/* ראש כמו בשיט הטיקר ברשימת המעקב: שורת כפתורים, ומתחת זהות (לוגו / טיקר / חברה) מול המועד */}
      <View style={styles.header}>
        <View style={styles.topBar}>
          {/* Sheet title, centred on the sheet regardless of which buttons are present */}
          <View style={styles.titleWrap} pointerEvents="none">
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {i18n.t('auto.screens__News__EarningsDetailSheet.title')}
            </Text>
          </View>
          <View style={styles.closeSlot}>
            <DayNavBlurButton glass glassIntensity="light" onPress={onClose} size={HEADER_BACK_BTN_SIZE} accessibilityLabel={i18n.t('auto.screens__News__EarningsDetailSheet.s10')}>
              <Ionicons name={dirIcon('chevron-forward')} size={22} color={tokens.colors.text.primary} />
            </DayNavBlurButton>
          </View>
          <View style={styles.topSpacer} />
          {shareAttachment ? (
            <View style={styles.closeSlot}>
              <DayNavBlurButton
                glass
                glassIntensity="light"
                onPress={() => {
                  void HapticFeedback.selection();
                  setShareOpen(true);
                }}
                size={HEADER_BACK_BTN_SIZE}
                accessibilityLabel={i18n.t('auto.screens__News__EarningsDetailSheet.s11')}
              >
                <Ionicons name="share-outline" size={20} color={tokens.colors.text.primary} />
              </DayNavBlurButton>
            </View>
          ) : null}
        </View>

        <View style={styles.heroBlock}>
          <View style={styles.priceRow}>
            <View style={styles.identityRow}>
              <TickerLogo symbol={symbol} size={48} borderRadius={24} />
              <View style={styles.identityText}>
                <Text style={styles.identityTicker} numberOfLines={1}>{`\u2066$${symbol}\u2069`}</Text>
                {company ? (
                  <Text style={styles.companyName} numberOfLines={1}>
                    {company}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
          {/* When it reports, right under who — timing in its session colour, then date and quarter */}
          <View style={styles.chipsRow}>
            {timing ? (
              <View style={styles.chip}>
                <Ionicons name={timing.icon} size={15} color={timing.color} />
                <Text style={styles.chipText}>{timing.label}</Text>
              </View>
            ) : null}
            <View style={styles.chip}>
              <Ionicons name="calendar-outline" size={15} color={tokens.colors.text.secondary} />
              <Text style={[styles.chipText, styles.chipNum]}>{dateLabel(report.report_date)}</Text>
            </View>
            {quarter ? (
              <View style={styles.chip}>
                <Text style={[styles.chipText, styles.chipNum]}>{quarter}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Every section the same: group label, then one card */}
        <View>
          <Text style={styles.groupHeading}>{reported ? i18n.t('auto.screens__News__EarningsDetailSheet.s12') : i18n.t('auto.screens__News__EarningsDetailSheet.s13')}</Text>
          <ResultsCard
            reported={reported}
            reportDate={report.report_date}
            eps={{ label: i18n.t('auto.screens__News__EarningsDetailSheet.s14'), actual: epsActual, estimate: epsEst, pct: epsPct, format: fmtEps }}
            revenue={{ label: i18n.t('auto.screens__News__EarningsDetailSheet.s15'), actual: revActual, estimate: revEst, pct: revPct, format: fmtRevenue }}
          />
        </View>

        {history.length >= 2 ? (
          <View>
            <Text style={styles.groupHeading}>{i18n.t('auto.screens__News__EarningsDetailSheet.history')}</Text>
            <HistoryCard points={history} />
          </View>
        ) : null}

        <View>
          <Text style={styles.groupHeading}>{i18n.t('auto.screens__News__EarningsDetailSheet.s16')}</Text>
          <UICard variant="soft" glassIntensity="subtle" padding="none" style={styles.chartCard}>
            <MarketsTradingView
              html={chartHtml}
              instanceKey={`earnings-sheet-${symbol}-${report.id}`}
              height={CHART_HEIGHT}
              loadingBackgroundColor="transparent"
            />
          </UICard>
        </View>

      </ScrollView>

      <ShareDestinationSheet
        visible={shareOpen}
        attachment={shareAttachment}
        onClose={() => setShareOpen(false)}
        // אחרי שיתוף בפועל (מנווט לצ׳אט / לציוצים) — סוגרים גם את שיט הפירוט
        onShared={onClose}
      />
    </View>
  );
}

function useStyles() {
  const tokens = useDesignTokens();
  return useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, minHeight: 0 },
        header: {
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          paddingTop: 10,
          paddingBottom: APP_LAYOUT.stackGapSmall,
          gap: APP_LAYOUT.cardTitleToBodyGap,
        },
        topBar: {
          direction: UI_DIR,
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: HEADER_BACK_BTN_SIZE,
        },
        closeSlot: {
          width: HEADER_BACK_BTN_SIZE,
          height: HEADER_BACK_BTN_SIZE,
          overflow: 'visible',
          flexShrink: 0,
        },
        topSpacer: { flex: 1 },
        titleWrap: {
          position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: HEADER_BACK_BTN_SIZE + 12,
        },
        // The app's sheet title (same as the other sheets), centred between the round buttons
        sheetTitle: {
          ...appSheetTitleStyle,
          width: undefined,
          textAlign: 'center',
          color: tokens.colors.text.primary,
        },
        heroBlock: { marginBottom: APP_LAYOUT.stackGapSmall },
        priceRow: {
          direction: UI_DIR,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: APP_LAYOUT.componentGap,
        },
        priceCol: { flexShrink: 0, alignItems: 'flex-end' },
        heroDate: {
          ...appPhysicalLeftText,
          fontSize: APP_TYPE.cardTitle.fontSize,
          lineHeight: APP_TYPE.cardTitle.lineHeight,
          fontWeight: APP_TYPE.cardTitle.fontWeight,
          color: tokens.colors.text.primary,
          writingDirection: 'ltr',
          fontVariant: ['tabular-nums'],
        },
        heroMeta: {
          ...appPhysicalLeftText,
          marginTop: APP_LAYOUT.cardMetricLabelToValueGap,
          fontSize: APP_TYPE.cardSubtitle.fontSize,
          lineHeight: APP_TYPE.cardSubtitle.lineHeight,
          color: tokens.colors.text.secondary,
        },
        identityRow: {
          flex: 1,
          minWidth: 0,
          direction: ROOT_DIR,
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: APP_LAYOUT.cardTitleToBodyGap,
        },
        identityText: { flex: 1, minWidth: 0, alignItems: 'flex-end' },
        identityTicker: {
          fontSize: APP_TYPE.sectionTitle.fontSize,
          lineHeight: APP_TYPE.sectionTitle.lineHeight,
          fontWeight: APP_TYPE.sectionTitle.fontWeight,
          letterSpacing: APP_TYPE.sectionTitle.letterSpacing,
          color: tokens.colors.text.primary,
          writingDirection: 'ltr',
          textAlign: 'right',
        },
        companyName: {
          ...appPhysicalRightText,
          marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
          fontSize: APP_TYPE.cardSubtitle.fontSize,
          lineHeight: APP_TYPE.cardSubtitle.lineHeight,
          fontWeight: APP_TYPE.cardSubtitle.fontWeight,
          color: tokens.colors.text.secondary,
        },
        scroll: { flex: 1, minHeight: 0 },
        scrollContent: {
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          gap: APP_LAYOUT.cardStackGap,
        },
        ticker: {
          fontSize: APP_TYPE.cardTitle.fontSize + 1,
          lineHeight: APP_TYPE.cardTitle.lineHeight,
          fontWeight: '700',
          color: tokens.colors.text.primary,
          textAlign: 'right',
        },
        company: {
          ...appPhysicalLeftText,
          textAlign: 'right',
          fontSize: APP_TYPE.cardSubtitle.fontSize,
          lineHeight: APP_TYPE.cardSubtitle.lineHeight,
          fontWeight: APP_TYPE.cardSubtitle.fontWeight,
          color: tokens.colors.text.secondary,
        },
        metaLine: {
          ...APP_TYPE.cardSubtitle,
          color: tokens.colors.text.secondary,
          textAlign: 'center',
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          marginBottom: APP_LAYOUT.stackGapSmall + 4,
          writingDirection: TEXT_DIR,
          fontVariant: ['tabular-nums'],
        },
        // ערך ותגית באותה שורה — שורה אחת בגובה רגיל
        // בקריאה מימין: קודם התוצאה, אחריה התגית «מכה»
        resultValueCol: {
          direction: 'ltr',
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: 8,
        },
        resultValue: {
          ...appCardBodyStyle,
          width: undefined,
          fontWeight: APP_TYPE.cardTitle.fontWeight,
          fontVariant: ['tabular-nums'],
          writingDirection: 'ltr',
          textAlign: 'left',
        },
        verdictPill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
        verdictText: { ...APP_TYPE.caption, fontWeight: '600', fontVariant: ['tabular-nums'] },
        // Chips sit on the page-coloured sheet in card colour; reading order from the right
        chipsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 14 },
        chip: {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: 6,
          height: 32,
          paddingHorizontal: 12,
          borderRadius: 999,
          backgroundColor: tokens.colors.background.cardSolid,
        },
        chipText: { ...APP_TYPE.cardSubtitle, fontWeight: '500', color: tokens.colors.text.primary, writingDirection: TEXT_DIR },
        chipNum: { fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
        resultStack: { maxWidth: '64%', alignItems: 'flex-start', gap: 2 },
        resultSub: { ...APP_TYPE.cardSubtitle, color: tokens.colors.text.secondary, fontVariant: ['tabular-nums'] },
        resultCards: { direction: UI_DIR, flexDirection: 'row', gap: APP_LAYOUT.cardStackGap },
        resultCard: { flex: 1, overflow: 'hidden', borderRadius: tokens.borderRadius.xl },
        accentBar: {
          position: 'absolute',
          right: 0,
          top: 14,
          bottom: 14,
          width: 3,
          borderTopLeftRadius: 2,
          borderBottomLeftRadius: 2,
          zIndex: 1,
        },
        resultInner: { padding: APP_LAYOUT.cardPadding, gap: 6, alignItems: 'flex-start' },
        resultHead: { direction: UI_DIR, flexDirection: 'row', alignItems: 'center', gap: 6 },
        resultFoot: { direction: UI_DIR, flexDirection: 'row', alignItems: 'center', gap: 8 },
        colLabel: { ...APP_TYPE.cardMetricLabel, color: tokens.colors.text.secondary },
        colPct: { ...APP_TYPE.caption, fontVariant: ['tabular-nums'] },
        colValue: {
          ...appCardBodyStyle,
          width: undefined,
          fontSize: APP_TYPE.cardTitle.fontSize + 4,
          lineHeight: APP_TYPE.cardTitle.lineHeight + 4,
          fontWeight: APP_TYPE.cardTitle.fontWeight,
          fontVariant: ['tabular-nums'],
          writingDirection: 'ltr',
          alignSelf: 'stretch',
          textAlign: 'right',
        },
        colVerdict: { ...APP_TYPE.caption, fontWeight: '600' },
        chartCard: { overflow: 'hidden', borderRadius: tokens.borderRadius.xl },
        groupHeading: { ...appGroupLabelStyle, color: tokens.colors.text.secondary },
        row: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 15,
          paddingHorizontal: APP_LAYOUT.cardPadding,
        },
        rowLabelCol: { flex: 1, minWidth: 0 },
        rowLabel: { ...appCardTitleStyle, color: tokens.colors.text.primary },
        rowIcon: { marginLeft: 12, alignItems: 'center', justifyContent: 'center' },
        rowValue: {
          ...appCardBodyStyle,
          width: undefined,
          flexShrink: 1,
          maxWidth: '46%',
          color: tokens.colors.text.primary,
          fontVariant: ['tabular-nums'],
          writingDirection: 'ltr',
          textAlign: 'left',
        },
        rowDivider: {
          height: 1,
          backgroundColor: tokens.colors.border.divider,
          marginHorizontal: APP_LAYOUT.cardPadding,
        },
      }),
    [tokens],
  );
}
