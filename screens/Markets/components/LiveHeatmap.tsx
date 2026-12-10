/**
 * Our own live heatmap (500 largest US stocks, UW real-time): size = market cap, colour = % change today,
 * grouped by sector. Tap a tile to open the symbol. Full screen wraps it in a pinch-zoom ScrollView.
 */
import React, { memo, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import i18n from '../../../lib/i18n';
import type { HeatmapRow, HeatmapSnapshot } from '../../../services/markets/liveHeatmap';
import { heatColor, squarify, type Rect } from './heatmapLayout';

const SECTOR_HEADER = 15;
const GAP = 1;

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
type Sector = { name: string; rect: Rect; tiles: Tile[] };

function layout(rows: HeatmapRow[], w: number, h: number): Sector[] {
  const bySector = new Map<string, HeatmapRow[]>();
  for (const r of rows) {
    const list = bySector.get(r.s) ?? [];
    list.push(r);
    bySector.set(r.s, list);
  }
  const groups = [...bySector.entries()].map(([name, list]) => ({ name, list, sum: list.reduce((a, r) => a + r.m, 0) }));
  return squarify(groups, (g) => g.sum, { x: 0, y: 0, w, h }).map(({ item, rect }) => {
    const header = rect.h > 46 && rect.w > 56 ? SECTOR_HEADER : 0;
    const inner = { x: rect.x + GAP, y: rect.y + header + GAP, w: rect.w - GAP * 2, h: rect.h - header - GAP * 2 };
    const tiles = squarify(item.list, (r) => r.m, inner).map(({ item: row, rect: tr }) => ({ row, rect: tr }));
    return { name: item.name, rect, tiles };
  });
}

const TileView = memo(function TileView({
  tile,
  minFont,
  onPress,
}: {
  tile: Tile;
  minFont: number;
  onPress?: (r: HeatmapRow) => void;
}) {
  const { row, rect } = tile;
  const w = rect.w - GAP;
  const h = rect.h - GAP;
  // text scales with the tile; too-small tiles stay blank (zoom in to read them)
  const font = Math.min(22, (w - 6) / (Math.max(row.t.length, 3) * 0.72), h * 0.3);
  const showPct = font >= minFont && h > font * 2.6;
  const pct = `${row.c > 0 ? '+' : ''}${row.c.toFixed(2)}%`;
  return (
    <Pressable
      onPress={onPress ? () => onPress(row) : undefined}
      style={[styles.tile, { left: rect.x, top: rect.y, width: w, height: h, backgroundColor: heatColor(row.c) }]}
    >
      {font >= minFont ? (
        <>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.ticker, { fontSize: font }]}>{row.t}</Text>
          {showPct ? <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.pct, { fontSize: font * 0.62 }]}>{pct}</Text> : null}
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
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);
  const box = size ?? measured;
  const sectors = useMemo(
    () => (snapshot && box ? layout(snapshot.rows, box.w, box.h) : []),
    [snapshot, box?.w, box?.h],
  );
  const minFont = dense ? 5 : 8;

  return (
    <View
      style={size ? { width: size.w, height: size.h } : styles.fill}
      onLayout={size ? undefined : (e) => setMeasured({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {!snapshot ? (
        <View style={styles.loading}>
          <ActivityIndicator color="rgba(255,255,255,0.6)" />
        </View>
      ) : (
        sectors.map((s) => (
          <React.Fragment key={s.name}>
            {s.rect.h > 46 && s.rect.w > 56 ? (
              <Text
                numberOfLines={1}
                style={[styles.sector, { left: s.rect.x + 4, top: s.rect.y + 1, width: s.rect.w - 8 }]}
              >
                {sectorLabel(s.name)}
              </Text>
            ) : null}
            {s.tiles.map((t) => (
              <TileView key={t.row.t} tile={t} minFont={minFont} onPress={onPressTicker} />
            ))}
          </React.Fragment>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#14151a' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  tile: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', paddingHorizontal: 2 },
  ticker: { color: '#fff', fontWeight: '600', includeFontPadding: false },
  pct: { color: 'rgba(255,255,255,0.88)', fontWeight: '500', fontVariant: ['tabular-nums'], includeFontPadding: false, marginTop: 1 },
  sector: { position: 'absolute', height: SECTOR_HEADER - 1, fontSize: 10, fontWeight: '600', color: 'rgba(255,255,255,0.78)', textAlign: 'right', writingDirection: 'rtl' },
});
