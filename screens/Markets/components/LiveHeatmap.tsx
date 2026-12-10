/**
 * Our own live heatmap (≈420 largest US stocks, UW real-time): area = market cap, colour = % change today,
 * grouped by sector — largest at the reading start (top-right in Hebrew/Arabic). Tap a sector title to focus it,
 * tap a tile for the symbol. Full screen wraps it in a pinch-zoom ScrollView.
 */
import React, { memo, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import i18n from '../../../lib/i18n';
import { IS_RTL_UI } from '../../../lib/i18n/direction';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { useIsDarkCanvas } from '../../../components/ui/GlassBackdrop';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import type { HeatmapRow, HeatmapSnapshot } from '../../../services/markets/liveHeatmap';
import { heatColor, squarify, type Rect } from './heatmapLayout';

const HEADER = 20;
const SECTOR_GAP = 3;
const TILE_GAP = 1.5;

const SECTOR_KEYS: Record<string, string> = {
  Technology: 'tech',
  'Financial Services': 'fin',
  Healthcare: 'health',
  'Consumer Cyclical': 'cyclical',
  'Consumer Defensive': 'defensive',
  'Communication Services': 'comm',
  Industrials: 'industrials',
  Energy: 'energy',
  'Basic Materials': 'materials',
  Utilities: 'utilities',
  'Real Estate': 'realEstate',
};

export function sectorLabel(s: string): string {
  const k = SECTOR_KEYS[s];
  return k ? i18n.t(`auto.screens__Markets__components__LiveHeatmap.${k}`) : s;
}

type Tile = { row: HeatmapRow; rect: Rect };
type Sector = { name: string; rect: Rect; header: boolean; tiles: Tile[]; change: number };

/** mirror for RTL so the biggest names sit where the eye starts */
const flipX = (r: Rect, W: number): Rect => (IS_RTL_UI ? { ...r, x: W - r.x - r.w } : r);

function layout(rows: HeatmapRow[], W: number, H: number): Sector[] {
  const bySector = new Map<string, HeatmapRow[]>();
  for (const r of rows) {
    const list = bySector.get(r.s) ?? [];
    list.push(r);
    bySector.set(r.s, list);
  }
  const groups = [...bySector.entries()].map(([name, list]) => ({ name, list, sum: list.reduce((a, r) => a + r.m, 0) }));
  return squarify(groups, (g) => g.sum, { x: 0, y: 0, w: W, h: H }).map(({ item, rect }) => {
    const header = rect.h > 56 && rect.w > 64;
    const top = header ? HEADER : 0;
    const inner = { x: rect.x + SECTOR_GAP / 2, y: rect.y + top, w: rect.w - SECTOR_GAP, h: rect.h - top - SECTOR_GAP };
    const tiles = squarify(item.list, (r) => r.m, inner).map(({ item: row, rect: tr }) => ({ row, rect: flipX(tr, W) }));
    // the sector's own move, weighted by size
    const change = item.list.reduce((a, r) => a + r.c * r.m, 0) / (item.sum || 1);
    return { name: item.name, rect: flipX(rect, W), header, tiles, change };
  });
}

const TileView = memo(function TileView({
  tile,
  minFont,
  neutral,
  onPress,
}: {
  tile: Tile;
  minFont: number;
  neutral: [number, number, number];
  onPress?: (r: HeatmapRow) => void;
}) {
  const { row, rect } = tile;
  const w = rect.w - TILE_GAP;
  const h = rect.h - TILE_GAP;
  if (w <= 0.5 || h <= 0.5) return null;
  // text scales with the tile; tiles too small stay blank until zoomed in
  const font = Math.min(24, (w - 6) / (Math.max(row.t.length, 3) * 0.72), h * 0.3);
  const showPct = font >= minFont && h > font * 2.5;
  const pct = `${row.c > 0 ? '+' : ''}${row.c.toFixed(2)}%`;
  return (
    <Pressable
      onPress={onPress ? () => onPress(row) : undefined}
      style={[
        styles.tile,
        {
          left: rect.x + TILE_GAP / 2,
          top: rect.y + TILE_GAP / 2,
          width: w,
          height: h,
          borderRadius: Math.min(4, w / 6, h / 6),
          backgroundColor: heatColor(row.c, neutral),
        },
      ]}
    >
      {font >= minFont ? (
        <>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.ticker, { fontSize: font }]}>
            {row.t}
          </Text>
          {showPct ? (
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.pct, { fontSize: Math.max(minFont, font * 0.6) }]}>
              {pct}
            </Text>
          ) : null}
        </>
      ) : null}
    </Pressable>
  );
});

export function LiveHeatmap({
  snapshot,
  onPressTicker,
  dense = false,
  size,
}: {
  snapshot: HeatmapSnapshot | null;
  onPressTicker?: (r: HeatmapRow) => void;
  /** full screen (zoomable): label smaller tiles too */
  dense?: boolean;
  /** fixed canvas (full screen); otherwise fills its parent */
  size?: { w: number; h: number };
}) {
  const tokens = useDesignTokens();
  const dark = useIsDarkCanvas();
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const box = size ?? measured;
  const rows = useMemo(
    () => (snapshot ? (focus ? snapshot.rows.filter((r) => r.s === focus) : snapshot.rows) : []),
    [snapshot, focus],
  );
  const focusTop = focus ? HEADER + 4 : 0;
  const sectors = useMemo(
    () => (box && rows.length ? layout(rows, box.w, box.h - focusTop) : []),
    [rows, box?.w, box?.h, focusTop],
  );
  const minFont = dense ? 5 : 8;
  // flat tiles: a dark slate on dark, a mid grey on light — white labels read on both
  const neutral: [number, number, number] = dark ? [62, 66, 80] : [134, 139, 152];
  const canvas = tokens.colors.background.cardSolid;

  const toggleSector = (name: string) => {
    void HapticFeedback.selection();
    setFocus((f) => (f ? null : name));
  };

  return (
    <View
      style={[size ? { width: size.w, height: size.h } : styles.fill, { backgroundColor: canvas }]}
      onLayout={size ? undefined : (e) => setMeasured({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {!snapshot ? (
        <View style={styles.loading}>
          <ActivityIndicator color={tokens.colors.text.secondary} />
        </View>
      ) : (
        <Animated.View key={focus ?? 'all'} entering={FadeIn.duration(180)} style={StyleSheet.absoluteFill}>
          {focus ? (
            // focused sector: a back chip to the whole market
            <Pressable onPress={() => toggleSector(focus)} hitSlop={8} style={[styles.focusBar, { height: HEADER }]}>
              <Ionicons name={IS_RTL_UI ? 'chevron-forward' : 'chevron-back'} size={14} color={tokens.colors.text.secondary} />
              <Text style={[styles.focusText, { color: tokens.colors.text.secondary }]}>
                {i18n.t('auto.screens__Markets__components__LiveHeatmap.all')}
              </Text>
              <Text style={[styles.focusText, { color: tokens.colors.text.primary }]}>· {sectorLabel(focus)}</Text>
            </Pressable>
          ) : null}
          <View style={{ flex: 1, marginTop: focusTop }}>
            {sectors.map((s) => (
              <React.Fragment key={s.name}>
                {s.header ? (
                  <Pressable
                    onPress={() => toggleSector(s.name)}
                    style={[styles.sectorHead, { left: s.rect.x + 4, top: s.rect.y, width: s.rect.w - 8, height: HEADER }]}
                  >
                    <Text numberOfLines={1} style={[styles.sectorName, { color: tokens.colors.text.primary }]}>
                      {sectorLabel(s.name)}
                    </Text>
                    {s.rect.w > 120 ? (
                      <Text style={[styles.sectorPct, { color: tokens.colors.text.secondary }]}>
                        {`${s.change > 0 ? '+' : ''}${s.change.toFixed(2)}%`}
                      </Text>
                    ) : null}
                  </Pressable>
                ) : null}
                {s.tiles.map((t) => (
                  <TileView key={t.row.t} tile={t} minFont={minFont} neutral={neutral} onPress={onPressTicker} />
                ))}
              </React.Fragment>
            ))}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  tile: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', paddingHorizontal: 2 },
  ticker: { color: '#fff', fontWeight: '600', includeFontPadding: false },
  pct: { color: 'rgba(255,255,255,0.9)', fontWeight: '500', fontVariant: ['tabular-nums'], includeFontPadding: false, marginTop: 1 },
  sectorHead: {
    position: 'absolute',
    flexDirection: IS_RTL_UI ? 'row-reverse' : 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectorName: { fontSize: 11, fontWeight: '600', flexShrink: 1 },
  sectorPct: { fontSize: 11, fontWeight: '500', fontVariant: ['tabular-nums'] },
  focusBar: {
    position: 'absolute',
    top: 0,
    left: 6,
    right: 6,
    flexDirection: IS_RTL_UI ? 'row-reverse' : 'row',
    alignItems: 'center',
    gap: 4,
  },
  focusText: { fontSize: 12, fontWeight: '600' },
});
