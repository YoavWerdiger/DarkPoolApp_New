import i18n from '../../lib/i18n';
/**
 * The earnings sheet is three cards with one job each, all built the same way
 * (group label above, white card, card padding inside):
 *   ResultsCard — the two numbers that matter. Each half: label, the figure (the biggest thing on the
 *     sheet), and under it one quiet line — a beat / miss tag with the surprise %, and the estimate.
 *     Before the report: the estimates, and when it comes.
 *   HistoryCard — the last quarters on one small chart: hollow dot = estimate, filled = actual
 *     (green beat / red miss), the quarter («Q3 26») under each; the line above it says «מכה ב-X מתוך Y».
 *   (the price chart stays in the sheet)
 *   EPS and revenue are two cards side by side, not one split card.
 * Physical layout (row-reverse = from the right), like the rest of the sheet.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import UICard from '../../components/ui/UICard';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';

const K = 'auto.screens__News__EarningsDetailSheet.';
const FLAT = 0.05; // |surprise %| under this reads as «בקו הצפי»

export type Metric = {
  label: string;
  actual: number | null;
  estimate: number | null;
  pct: number | null;
  format: (n: number | null) => string;
};

export type HistoryPoint = { date: string; actual: number | null; estimate: number | null };

const pctText = (pct: number) => `⁦${pct > 0 ? '+' : ''}${pct.toFixed(1)}%⁩`;

function daysUntil(iso: string | null | undefined): number | null {
  const d = (iso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const now = new Date();
  const t0 = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, day] = d.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, day) - t0) / 86400000);
}

/**
 * «Q3 26» — the quarter the report covers. Reports come out in the month(s) after the quarter ends,
 * so a report in Oct–Dec covers Q3, Jan–Mar covers Q4 of the year before (calendar quarters; a
 * company with a shifted fiscal year still reads in the familiar calendar terms).
 */
function quarterLabel(iso: string): string {
  const d = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  const [y, m] = d.split('-').map(Number);
  const covered = Math.floor((m - 1) / 3); // 0 → Q4 of last year
  const q = covered === 0 ? 4 : covered;
  const yy = String((covered === 0 ? y - 1 : y) % 100).padStart(2, '0');
  return `\u2066Q${q} ${yy}\u2069`;
}

function useSurpriseColor() {
  const tokens = useDesignTokens();
  return (pct: number | null): string =>
    pct == null || Math.abs(pct) < FLAT
      ? tokens.colors.text.secondary
      : pct > 0
        ? tokens.colors.primary.main
        : tokens.colors.danger.main;
}

export function ResultsCard({
  reported,
  reportDate,
  eps,
  revenue,
}: {
  reported: boolean;
  reportDate?: string | null;
  eps: Metric;
  revenue: Metric;
}) {
  const styles = useStyles();
  const days = reported ? null : daysUntil(reportDate);
  const when =
    days == null || days < 0 ? null : days === 0 ? i18n.t(`${K}today`) : i18n.t(`${K}inDays`, { v0: days });
  return (
    // Two cards side by side — the page colour between them is the separator
    <View style={styles.cells}>
      <UICard variant="soft" glassIntensity="subtle" padding="none" style={styles.cellCard}>
        <MetricCell m={eps} reported={reported} when={when} />
      </UICard>
      <UICard variant="soft" glassIntensity="subtle" padding="none" style={styles.cellCard}>
        <MetricCell m={revenue} reported={reported} when={when} />
      </UICard>
    </View>
  );
}

function MetricCell({ m, reported, when }: { m: Metric; reported: boolean; when: string | null }) {
  const tokens = useDesignTokens();
  const styles = useStyles();
  const surpriseColor = useSurpriseColor();
  const value = reported ? m.actual : m.estimate;
  const sColor = surpriseColor(m.pct);
  const flat = m.pct == null || Math.abs(m.pct) < FLAT;
  const tag = !reported
    ? null
    : m.pct == null
      ? null
      : flat
        ? i18n.t(`${K}s1`)
        : `${m.pct > 0 ? i18n.t(`${K}s2`) : i18n.t(`${K}s3`)} ${pctText(m.pct)}`;

  return (
    <View style={styles.cell}>
      <Text style={styles.cellLabel}>{m.label}</Text>
      <Text style={styles.cellValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {m.format(value)}
      </Text>
      {tag ? (
        <View style={[styles.tag, { backgroundColor: flat ? tokens.colors.background.primary : `${sColor}1F` }]}>
          <Text style={[styles.tagText, { color: sColor }]}>{tag}</Text>
        </View>
      ) : null}
      <Text style={styles.cellSub} numberOfLines={1}>
        {reported ? i18n.t(`${K}estLine`, { v0: m.format(m.estimate) }) : when ?? i18n.t(`${K}vUpcoming`)}
      </Text>
    </View>
  );
}

const PLOT_H = 96;
const R = 6;

export function HistoryCard({ points }: { points: HistoryPoint[] }) {
  const tokens = useDesignTokens();
  const styles = useStyles();
  const [w, setW] = useState(0);

  const model = useMemo(() => {
    const vals = points.flatMap((p) => [p.actual, p.estimate]).filter((v): v is number => v != null);
    if (vals.length < 2) return null;
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const span = hi - lo || Math.abs(hi) || 1;
    const pad = R + 2;
    const y = (v: number) => pad + (1 - (v - lo) / span) * (PLOT_H - pad * 2);
    const done = points.filter((p) => p.actual != null && p.estimate != null);
    const beats = done.filter((p) => (p.actual as number) > (p.estimate as number)).length;
    return { y, beats, total: done.length };
  }, [points]);

  if (!model) return null;
  const n = points.length;
  // Oldest on the right — time runs in reading direction
  const x = (i: number) => (w * (n - i - 0.5)) / n;

  return (
    <UICard variant="soft" glassIntensity="subtle" padding="none">
      <View style={styles.histBody}>
        <View style={styles.histHead}>
          {model.total > 0 ? (
            <Text style={styles.histSummary}>{i18n.t(`${K}beatCount`, { v0: model.beats, v1: model.total })}</Text>
          ) : (
            <View />
          )}
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: tokens.colors.text.primary }]} />
              <Text style={styles.legendText}>{i18n.t(`${K}actual`)}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendHollow, { borderColor: tokens.colors.text.tertiary }]} />
              <Text style={styles.legendText}>{i18n.t(`${K}s13`)}</Text>
            </View>
          </View>
        </View>

        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: PLOT_H }}>
          {w > 0 ? (
            <Svg width={w} height={PLOT_H}>
              {/* Three quiet guide lines */}
              {[0.15, 0.5, 0.85].map((f) => (
                <Line
                  key={f}
                  x1={0}
                  x2={w}
                  y1={PLOT_H * f}
                  y2={PLOT_H * f}
                  stroke={tokens.colors.border.divider}
                  strokeWidth={1}
                />
              ))}
              {points.map((p, i) => {
                const beat = p.actual != null && p.estimate != null ? p.actual - p.estimate : null;
                const fill =
                  beat == null || Math.abs(beat) < 1e-9
                    ? tokens.colors.text.primary
                    : beat > 0
                      ? tokens.colors.primary.main
                      : tokens.colors.danger.main;
                return (
                  <React.Fragment key={p.date}>
                    {p.estimate != null ? (
                      <Circle
                        cx={x(i)}
                        cy={model.y(p.estimate)}
                        r={R}
                        fill={tokens.colors.background.cardSolid}
                        stroke={tokens.colors.text.tertiary}
                        strokeWidth={2}
                      />
                    ) : null}
                    {p.actual != null ? <Circle cx={x(i)} cy={model.y(p.actual)} r={R} fill={fill} /> : null}
                  </React.Fragment>
                );
              })}
            </Svg>
          ) : null}
        </View>

        <View style={styles.axis}>
          {points.map((p) => (
            <Text key={p.date} style={styles.axisLabel} numberOfLines={1}>
              {quarterLabel(p.date)}
            </Text>
          ))}
        </View>
      </View>
    </UICard>
  );
}

function useStyles() {
  const tokens = useDesignTokens();
  return useMemo(
    () =>
      StyleSheet.create({
        cells: { flexDirection: 'row-reverse', gap: APP_LAYOUT.cardStackGap },
        cellCard: { flex: 1 },
        cell: { padding: APP_LAYOUT.cardPadding, alignItems: 'flex-end' },
        cellLabel: { ...APP_TYPE.cardSubtitle, color: tokens.colors.text.secondary },
        cellValue: {
          ...APP_TYPE.cardMetricValue,
          color: tokens.colors.text.primary,
          marginTop: 4,
          fontVariant: ['tabular-nums'],
          writingDirection: 'ltr',
          alignSelf: 'stretch',
          textAlign: 'right',
        },
        tag: { marginTop: 10, height: 24, paddingHorizontal: 8, borderRadius: 999, justifyContent: 'center' },
        tagText: { ...APP_TYPE.caption, fontWeight: '600', fontVariant: ['tabular-nums'] },
        cellSub: { ...APP_TYPE.cardSubtitle, color: tokens.colors.text.secondary, marginTop: 6, fontVariant: ['tabular-nums'] },

        histBody: { padding: APP_LAYOUT.cardPadding },
        histHead: {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
        },
        histSummary: { ...APP_TYPE.cardTitle, color: tokens.colors.text.primary },
        legend: { flexDirection: 'row-reverse', gap: 12 },
        legendItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
        legendDot: { width: 8, height: 8, borderRadius: 4 },
        legendHollow: { backgroundColor: 'transparent', borderWidth: 1.5 },
        legendText: { ...APP_TYPE.caption, color: tokens.colors.text.secondary },
        axis: { flexDirection: 'row-reverse', marginTop: 8 },
        axisLabel: { flex: 1, textAlign: 'center', ...APP_TYPE.caption, color: tokens.colors.text.tertiary },
      }),
    [tokens],
  );
}
