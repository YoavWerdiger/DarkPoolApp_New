import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
/**
 * The two pieces that carry the earnings sheet:
 * VerdictCard — «מכה / מפספסת את הצפי» as the headline, then EPS and revenue side by side, each with
 *   a meter: the bar is the actual, the tick is the analysts' estimate, so the surprise is seen not read.
 *   Before the report: the estimates, and how many days are left.
 * HistoryCard — the last quarters as dots: hollow = estimate, filled = actual (green beat / red miss),
 *   oldest on the right (reading order), with «מכה ב-X מתוך Y».
 * Layout is physical (row-reverse = from the right), like the rest of the sheet.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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

function useTone() {
  const tokens = useDesignTokens();
  return (pct: number | null) =>
    pct == null || Math.abs(pct) < FLAT
      ? tokens.colors.text.primary
      : pct > 0
        ? tokens.colors.primary.main
        : tokens.colors.danger.main;
}

const pctText = (pct: number) => `⁦${pct > 0 ? '+' : ''}${pct.toFixed(1)}%⁩`;

function daysUntil(iso: string | null | undefined): number | null {
  const d = (iso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const today = new Date();
  const t0 = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, day] = d.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, day) - t0) / 86400000);
}

export function VerdictCard({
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
  const tokens = useDesignTokens();
  const styles = useStyles();
  const tone = useTone();

  const lead = eps.pct ?? revenue.pct;
  let headline: string;
  let headColor: string = tokens.colors.text.primary;
  if (reported) {
    headline =
      lead == null || Math.abs(lead) < FLAT
        ? i18n.t(`${K}vInline`)
        : lead > 0
          ? i18n.t(`${K}vBeat`)
          : i18n.t(`${K}vMiss`);
    headColor = tone(lead);
  } else {
    headline = i18n.t(`${K}vUpcoming`);
  }
  const days = reported ? null : daysUntil(reportDate);
  const when =
    days == null || days < 0 ? null : days === 0 ? i18n.t(`${K}today`) : i18n.t(`${K}inDays`, { v0: days });

  return (
    <UICard variant="soft" glassIntensity="subtle" padding="none">
      <View style={styles.verdictHead}>
        <Text style={[styles.headline, { color: headColor }]}>{headline}</Text>
        {when ? <Text style={styles.when}>{when}</Text> : null}
      </View>
      <View style={styles.cells}>
        <MetricCell m={eps} reported={reported} />
        <View style={styles.cellDivider} />
        <MetricCell m={revenue} reported={reported} />
      </View>
    </UICard>
  );
}

function MetricCell({ m, reported }: { m: Metric; reported: boolean }) {
  const tokens = useDesignTokens();
  const styles = useStyles();
  const tone = useTone();
  const color = reported ? tone(m.pct) : tokens.colors.text.primary;
  const value = reported ? m.actual : m.estimate;

  // Meter: both on one scale (0 … the larger of the two); only for positive figures
  const meter =
    reported && m.actual != null && m.estimate != null && m.actual > 0 && m.estimate > 0
      ? (() => {
          const max = Math.max(m.actual, m.estimate) * 1.08;
          return { bar: m.actual / max, tick: m.estimate / max };
        })()
      : null;

  return (
    <View style={styles.cell}>
      <Text style={styles.cellLabel}>{m.label}</Text>
      <Text style={[styles.cellValue, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {m.format(value)}
      </Text>
      {meter ? (
        <View style={[styles.track, { backgroundColor: tokens.colors.border.divider }]}>
          <View style={[styles.bar, { width: `${meter.bar * 100}%`, backgroundColor: color }]} />
          {/* The estimate as a tick across the track */}
          <View style={[styles.tick, { right: `${meter.tick * 100}%`, backgroundColor: tokens.colors.text.primary }]} />
        </View>
      ) : null}
      {reported ? (
        <Text style={styles.cellSub} numberOfLines={1}>
          {i18n.t(`${K}estLine`, { v0: m.format(m.estimate) })}
          {m.pct != null ? (
            <Text style={{ color: tone(m.pct), fontWeight: '600' }}>{`  ${pctText(m.pct)}`}</Text>
          ) : null}
        </Text>
      ) : (
        <Text style={styles.cellSub}>{i18n.t(`${K}s13`)}</Text>
      )}
    </View>
  );
}

const PLOT_H = 112;
const DOT = 14;

export function HistoryCard({ points, format }: { points: HistoryPoint[]; format: (n: number | null) => string }) {
  const tokens = useDesignTokens();
  const styles = useStyles();

  const view = useMemo(() => {
    const vals = points.flatMap((p) => [p.actual, p.estimate]).filter((v): v is number => v != null);
    if (vals.length < 2) return null;
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const span = hi - lo || Math.abs(hi) || 1;
    const y = (v: number) => (1 - (v - lo) / span) * (PLOT_H - DOT);
    const done = points.filter((p) => p.actual != null && p.estimate != null);
    const beats = done.filter((p) => (p.actual as number) > (p.estimate as number)).length;
    return { y, beats, total: done.length };
  }, [points]);

  if (!view) return null;

  return (
    <UICard variant="soft" glassIntensity="subtle" padding="none">
      <View style={styles.histBody}>
        <View style={styles.histHead}>
          {view.total > 0 ? (
            <Text style={styles.histSummary}>{i18n.t(`${K}beatCount`, { v0: view.beats, v1: view.total })}</Text>
          ) : null}
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: tokens.colors.primary.main }]} />
              <Text style={styles.legendText}>{i18n.t(`${K}actual`)}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.hollow, { borderColor: tokens.colors.text.tertiary }]} />
              <Text style={styles.legendText}>{i18n.t(`${K}s13`)}</Text>
            </View>
          </View>
        </View>

        {/* Oldest on the right — time runs in reading direction */}
        <View style={styles.plot}>
          {points.map((p) => {
            const beat = p.actual != null && p.estimate != null ? p.actual - p.estimate : null;
            const color =
              beat == null || Math.abs(beat) < 1e-9
                ? tokens.colors.text.primary
                : beat > 0
                  ? tokens.colors.primary.main
                  : tokens.colors.danger.main;
            const pct = beat != null && p.estimate ? (beat / Math.abs(p.estimate)) * 100 : null;
            const d = new Date(`${p.date.slice(0, 10)}T12:00:00Z`);
            const label = Number.isNaN(d.getTime())
              ? ''
              : d.toLocaleDateString(appLocale(), { month: 'short', year: '2-digit' });
            return (
              <View key={p.date} style={styles.col}>
                <View style={styles.colPlot}>
                  {p.estimate != null ? (
                    <View
                      style={[
                        styles.dot,
                        styles.hollow,
                        { top: view.y(p.estimate), borderColor: tokens.colors.text.tertiary },
                      ]}
                    />
                  ) : null}
                  {p.actual != null ? (
                    <View style={[styles.dot, { top: view.y(p.actual), backgroundColor: color }]} />
                  ) : null}
                </View>
                <Text style={styles.colValue} numberOfLines={1}>
                  {format(p.actual ?? p.estimate)}
                </Text>
                <Text style={[styles.colPct, { color: pct == null ? tokens.colors.text.tertiary : color }]} numberOfLines={1}>
                  {pct == null ? i18n.t(`${K}s13`) : pctText(pct)}
                </Text>
                <Text style={styles.colDate} numberOfLines={1}>
                  {label}
                </Text>
              </View>
            );
          })}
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
        verdictHead: {
          flexDirection: 'row-reverse',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          paddingHorizontal: APP_LAYOUT.cardPadding,
          paddingTop: APP_LAYOUT.cardPadding,
        },
        headline: { ...APP_TYPE.sectionTitle, textAlign: 'right' },
        when: { ...APP_TYPE.cardSubtitle, color: tokens.colors.text.secondary },
        cells: {
          flexDirection: 'row-reverse',
          paddingVertical: APP_LAYOUT.cardPadding,
        },
        cell: { flex: 1, paddingHorizontal: APP_LAYOUT.cardPadding, alignItems: 'flex-end', gap: 6 },
        cellDivider: { width: StyleSheet.hairlineWidth, backgroundColor: tokens.colors.border.divider },
        cellLabel: { ...APP_TYPE.cardMetricLabel, color: tokens.colors.text.secondary },
        cellValue: {
          ...APP_TYPE.cardMetricValueSecondary,
          fontVariant: ['tabular-nums'],
          writingDirection: 'ltr',
          alignSelf: 'stretch',
          textAlign: 'right',
        },
        // Fills from the right, in reading direction
        track: { alignSelf: 'stretch', height: 6, borderRadius: 3, flexDirection: 'row-reverse', marginTop: 2 },
        bar: { height: '100%', borderRadius: 3 },
        tick: { position: 'absolute', top: -3, width: 2, height: 12, borderRadius: 1, marginRight: -1 },
        cellSub: { ...APP_TYPE.caption, color: tokens.colors.text.secondary, fontVariant: ['tabular-nums'] },

        histBody: { padding: APP_LAYOUT.cardPadding, gap: 16 },
        histHead: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
        histSummary: { ...APP_TYPE.cardTitle, color: tokens.colors.text.primary },
        legend: { flexDirection: 'row-reverse', gap: 12 },
        legendItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
        legendDot: { width: 8, height: 8, borderRadius: 4 },
        legendText: { ...APP_TYPE.caption, color: tokens.colors.text.secondary },
        plot: { flexDirection: 'row-reverse' },
        col: { flex: 1, alignItems: 'center', gap: 2 },
        colPlot: { height: PLOT_H, width: DOT, marginBottom: 8 },
        dot: { position: 'absolute', left: 0, width: DOT, height: DOT, borderRadius: DOT / 2 },
        hollow: { backgroundColor: 'transparent', borderWidth: 2 },
        colValue: { ...APP_TYPE.caption, fontWeight: '600', color: tokens.colors.text.primary, fontVariant: ['tabular-nums'] },
        colPct: { ...APP_TYPE.caption, fontVariant: ['tabular-nums'] },
        colDate: { ...APP_TYPE.caption, color: tokens.colors.text.tertiary },
      }),
    [tokens],
  );
}
