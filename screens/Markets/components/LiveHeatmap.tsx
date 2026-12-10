/**
 * Our own live heatmap (≈420 largest US stocks, UW real-time), built to behave like the TradingView map:
 * area = market cap, colour = % change today, grouped by sector, biggest at the reading start.
 * Pinch / drag / double-tap to zoom, tap a sector title to fly into it, tap a stock for its tooltip.
 * After every zoom the map re-renders at that scale, so labels stay sharp and smaller tiles get theirs.
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator } from '../../../components/ui/AppSpinner';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import i18n from '../../../lib/i18n';
import { IS_RTL_UI } from '../../../lib/i18n/direction';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { useIsDarkCanvas } from '../../../components/ui/GlassBackdrop';
import { TickerLogo } from '../../../components/ui/TickerLogo';
import { Image as ExpoImage } from 'expo-image';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import type { HeatmapRow, HeatmapSnapshot } from '../../../services/markets/liveHeatmap';
import { heatColor, squarify, type Rect } from './heatmapLayout';

const HEADER = 18;
const SECTOR_GAP = 3;
const TILE_GAP = 1.5;
const MAX_ZOOM = 8;
const FLY = { duration: 320, easing: Easing.out(Easing.cubic) };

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
  Crypto: 'crypto',
};

export function sectorLabel(s: string): string {
  const k = SECTOR_KEYS[s];
  return k ? i18n.t(`auto.screens__Markets__components__LiveHeatmap.${k}`) : s;
}

const pctText = (c: number) => `${c > 0 ? '+' : ''}${c.toFixed(2)}%`;

/** $1,234.56 · $12.34 · $0.004321 (coins under a dollar keep their digits) */
export function fmtPrice(p: number): string {
  if (p >= 1000) return `$${p.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
  if (p >= 1) return `$${p.toFixed(2)}`;
  return `$${p.toPrecision(4)}`;
}

/** the coin's own image when the feed has one (crypto), else the company logo */
export function MapLogo({ row, size }: { row: HeatmapRow; size: number }) {
  if (row.i) {
    return (
      <ExpoImage
        source={{ uri: row.i }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
        cachePolicy="memory-disk"
      />
    );
  }
  return <TickerLogo symbol={row.t} size={size} />;
}

type Tile = { row: HeatmapRow; rect: Rect };
type Sector = { name: string; rect: Rect; header: boolean; tiles: Tile[]; change: number };

/** layout at 1×; mirrored in RTL so the biggest names sit where the eye starts */
function layout(rows: HeatmapRow[], W: number, H: number): Sector[] {
  const flip = (r: Rect): Rect => (IS_RTL_UI ? { ...r, x: W - r.x - r.w } : r);
  const bySector = new Map<string, HeatmapRow[]>();
  for (const r of rows) {
    const list = bySector.get(r.s) ?? [];
    list.push(r);
    bySector.set(r.s, list);
  }
  const groups = [...bySector.entries()].map(([name, list]) => ({ name, list, sum: list.reduce((a, r) => a + r.m, 0) }));
  const single = groups.length === 1; // crypto: one group, no sector titles
  return squarify(groups, (g) => g.sum, { x: 0, y: 0, w: W, h: H }).map(({ item, rect }) => {
    const header = !single && rect.h > 40 && rect.w > 48;
    const top = header ? HEADER : 0;
    const inner = { x: rect.x + SECTOR_GAP / 2, y: rect.y + top, w: rect.w - SECTOR_GAP, h: rect.h - top - SECTOR_GAP };
    const tiles = squarify(item.list, (r) => r.m, inner).map(({ item: row, rect: tr }) => ({ row, rect: flip(tr) }));
    const change = item.list.reduce((a, r) => a + r.c * r.m, 0) / (item.sum || 1);
    return { name: item.name, rect: flip(rect), header, tiles, change };
  });
}

const TileView = memo(function TileView({
  tile,
  k,
  neutral,
  logo,
}: {
  tile: Tile;
  /** render scale — the map is drawn at k× so text stays crisp when zoomed */
  k: number;
  neutral: [number, number, number];
  logo: boolean;
}) {
  const { row, rect } = tile;
  const w = rect.w * k - TILE_GAP;
  const h = rect.h * k - TILE_GAP;
  if (w <= 0.5 || h <= 0.5) return null;
  const font = Math.min(26, (w - 6) / (Math.max(row.t.length, 3) * 0.72), h * 0.28);
  const showLabel = font >= 7;
  const showPct = showLabel && h > font * 2.6;
  const logoSize = Math.max(18, Math.min(44, Math.min(w, h) * 0.3));
  const showLogo = logo && showPct && h > font * 2.6 + logoSize + 6 && w > logoSize + 8;
  return (
    <View
      style={[
        styles.tile,
        {
          left: rect.x * k + TILE_GAP / 2,
          top: rect.y * k + TILE_GAP / 2,
          width: w,
          height: h,
          borderRadius: Math.min(4, w / 6, h / 6),
          backgroundColor: heatColor(row.c, neutral),
        },
      ]}
    >
      {showLogo ? (
        <View style={{ marginBottom: 4 }}>
          <MapLogo row={row} size={logoSize} />
        </View>
      ) : null}
      {showLabel ? (
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.ticker, { fontSize: font }]}>
          {row.t}
        </Text>
      ) : null}
      {showPct ? (
        <Text numberOfLines={1} style={[styles.pct, { fontSize: Math.max(7, font * 0.6) }]}>
          {pctText(row.c)}
        </Text>
      ) : null}
    </View>
  );
});

const SectorHead = memo(function SectorHead({ s, k, color, sub }: { s: Sector; k: number; color: string; sub: string }) {
  const w = s.rect.w * k - 10;
  if (!s.header || w < 30) return null;
  return (
    <View style={[styles.sectorHead, { left: s.rect.x * k + 5, top: s.rect.y * k, width: w, height: HEADER }]}>
      <Text numberOfLines={1} style={[styles.sectorName, { color }]}>
        {sectorLabel(s.name)}
      </Text>
      <Ionicons name={IS_RTL_UI ? 'chevron-back' : 'chevron-forward'} size={10} color={sub} />
      {w > 130 ? <Text style={[styles.sectorPct, { color: sub }]}>{pctText(s.change)}</Text> : null}
    </View>
  );
});

type Tip = { row: HeatmapRow; x: number; y: number };

export function LiveHeatmap({
  snapshot,
  onPressTicker,
}: {
  snapshot: HeatmapSnapshot | null;
  /** the tooltip's "chart" action */
  onPressTicker?: (r: HeatmapRow) => void;
}) {
  const tokens = useDesignTokens();
  const dark = useIsDarkCanvas();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [k, setK] = useState(1); // committed render scale
  const [zoomed, setZoomed] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  const sectors = useMemo(
    () => (snapshot && box ? layout(snapshot.rows, box.w, box.h) : []),
    [snapshot, box?.w, box?.h],
  );
  // logos only on tiles that are big at 1× (≈30 of them) — not one per tile when zoomed
  const logoSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of sectors) for (const t of s.tiles) if (t.rect.w >= 54 && t.rect.h >= 54) set.add(t.row.t);
    return set;
  }, [sectors]);
  const neutral: [number, number, number] = dark ? [62, 66, 80] : [134, 139, 152];
  const canvas = tokens.colors.background.cardSolid;

  // view transform (origin top-left): screen = t + p·s, p in 1× map units
  const s = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const s0 = useSharedValue(1);
  const tx0 = useSharedValue(0);
  const ty0 = useSharedValue(0);
  const W = box?.w ?? 0;
  const H = box?.h ?? 0;

  const settle = useCallback((scale: number) => {
    setZoomed(scale > 1.02);
    if (scale <= 1.02) setFocus(null);
    // re-render at the new scale (capped, rounded so tiny pinches don't re-render)
    setK(Math.min(MAX_ZOOM, Math.max(1, Math.round(scale * 2) / 2)));
  }, []);

  const flyTo = useCallback(
    (ns: number, ntx: number, nty: number) => {
      'worklet';
      const c = Math.max(1, Math.min(MAX_ZOOM, ns));
      s.value = withTiming(c, FLY);
      tx.value = withTiming(Math.min(0, Math.max(W - W * c, ntx)), FLY);
      ty.value = withTiming(Math.min(0, Math.max(H - H * c, nty)), FLY);
      runOnJS(settle)(c);
    },
    [W, H, s, tx, ty, settle],
  );

  // a new snapshot keeps the view; a new size resets it
  useEffect(() => {
    s.value = 1;
    tx.value = 0;
    ty.value = 0;
    setK(1);
    setZoomed(false);
    setFocus(null);
  }, [W, H, s, tx, ty]);

  const hit = useCallback(
    (x: number, y: number, sv: number, txv: number, tyv: number) => {
      const px = (x - txv) / sv;
      const py = (y - tyv) / sv;
      for (const sec of sectors) {
        const r = sec.rect;
        if (px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h) continue;
        if (sec.header && py <= r.y + HEADER) {
          // fly into the sector
          void HapticFeedback.selection();
          setTip(null);
          setFocus(sec.name);
          const ns = Math.min(MAX_ZOOM, W / r.w, H / r.h);
          flyTo(ns, W / 2 - (r.x + r.w / 2) * ns, H / 2 - (r.y + r.h / 2) * ns);
          return;
        }
        for (const t of sec.tiles) {
          const q = t.rect;
          if (px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h) {
            void HapticFeedback.selection();
            setTip((cur) => (cur?.row.t === t.row.t ? null : { row: t.row, x, y }));
            return;
          }
        }
      }
      setTip(null);
    },
    [sectors, W, H, flyTo],
  );

  const zoomAt = useCallback(
    (x: number, y: number, zoomedNow: boolean) => {
      setTip(null);
      if (zoomedNow) {
        flyTo(1, 0, 0);
        return;
      }
      const ns = 2.5;
      const px = (x - tx.value) / s.value;
      const py = (y - ty.value) / s.value;
      flyTo(ns, x - px * ns, y - py * ns);
    },
    [flyTo, s, tx, ty],
  );

  const pinch = Gesture.Pinch()
    .onStart(() => {
      s0.value = s.value;
      tx0.value = tx.value;
      ty0.value = ty.value;
      runOnJS(setTip)(null);
    })
    .onUpdate((e) => {
      const ns = Math.max(0.85, Math.min(MAX_ZOOM * 1.15, s0.value * e.scale));
      // keep the point under the fingers fixed
      const px = (e.focalX - tx0.value) / s0.value;
      const py = (e.focalY - ty0.value) / s0.value;
      s.value = ns;
      tx.value = e.focalX - px * ns;
      ty.value = e.focalY - py * ns;
    })
    .onEnd(() => {
      flyTo(s.value, tx.value, ty.value);
    });

  const pan = Gesture.Pan()
    .minDistance(6)
    .averageTouches(true)
    .onStart(() => {
      tx0.value = tx.value;
      ty0.value = ty.value;
      runOnJS(setTip)(null);
    })
    .onUpdate((e) => {
      tx.value = tx0.value + e.translationX;
      ty.value = ty0.value + e.translationY;
    })
    .onEnd((e) => {
      // a little momentum, then back inside the edges
      flyTo(s.value, tx.value + e.velocityX * 0.12, ty.value + e.velocityY * 0.12);
    });

  // taps fail as soon as the finger travels — a drag never opens a tooltip
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(260)
    .maxDistance(10)
    .onEnd((e, ok) => {
      if (ok) runOnJS(zoomAt)(e.x, e.y, s.value > 1.02);
    });

  const singleTap = Gesture.Tap()
    .maxDuration(260)
    .maxDistance(6)
    .onEnd((e, ok) => {
      if (ok) runOnJS(hit)(e.x, e.y, s.value, tx.value, ty.value);
    });

  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));

  const mapStyle = useAnimatedStyle(
    () => ({
      transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: s.value / k }],
    }),
    [k],
  );

  const reset = () => {
    void HapticFeedback.selection();
    setTip(null);
    flyTo(1, 0, 0);
  };

  return (
    <View
      style={[styles.fill, { backgroundColor: canvas }]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {!snapshot || !box ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={tokens.colors.primary.main} />
        </View>
      ) : (
        <>
          <GestureDetector gesture={gesture}>
            <View style={StyleSheet.absoluteFill} collapsable={false}>
              <Animated.View style={[{ width: W * k, height: H * k, transformOrigin: 'left top' }, mapStyle]}>
                {sectors.map((sec) => (
                  <React.Fragment key={sec.name}>
                    <SectorHead s={sec} k={k} color={tokens.colors.text.primary} sub={tokens.colors.text.secondary} />
                    {sec.tiles.map((t) => (
                      <TileView key={t.row.t} tile={t} k={k} neutral={neutral} logo={logoSet.has(t.row.t)} />
                    ))}
                  </React.Fragment>
                ))}
              </Animated.View>
            </View>
          </GestureDetector>

          {zoomed ? (
            // breadcrumb back to the whole market
            <Pressable onPress={reset} hitSlop={8} style={[styles.crumb, { backgroundColor: canvas, borderColor: tokens.colors.border.subtle }]}>
              <Text style={[styles.crumbText, { color: tokens.colors.text.secondary }]}>
                {i18n.t('auto.screens__Markets__components__LiveHeatmap.all')}
              </Text>
              {focus ? (
                <>
                  <Ionicons name={IS_RTL_UI ? 'chevron-back' : 'chevron-forward'} size={11} color={tokens.colors.text.tertiary} />
                  <Text style={[styles.crumbText, { color: tokens.colors.text.primary }]}>{sectorLabel(focus)}</Text>
                </>
              ) : null}
            </Pressable>
          ) : null}

          {tip ? <TipCard tip={tip} W={W} H={H} onOpen={onPressTicker} onClose={() => setTip(null)} /> : null}
        </>
      )}
    </View>
  );
}

/** the floating tooltip (like TradingView's): logo, ticker, sector, price and move — tap for the chart */
function TipCard({
  tip,
  W,
  H,
  onOpen,
  onClose,
}: {
  tip: Tip;
  W: number;
  H: number;
  onOpen?: (r: HeatmapRow) => void;
  onClose: () => void;
}) {
  const tokens = useDesignTokens();
  const CW = 200;
  const CH = 86;
  const left = Math.max(8, Math.min(W - CW - 8, tip.x - CW / 2));
  const top = tip.y - CH - 14 >= 8 ? tip.y - CH - 14 : Math.min(H - CH - 8, tip.y + 14);
  const up = tip.row.c >= 0;
  return (
    <Animated.View
      style={[
        styles.tip,
        { left, top, width: CW, backgroundColor: tokens.colors.background.cardSolid, borderColor: tokens.colors.border.subtle },
      ]}
    >
      <Pressable
        onPress={() => {
          onClose();
          onOpen?.(tip.row);
        }}
        style={styles.tipInner}
      >
        <MapLogo row={tip.row} size={34} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.tipRow}>
            <Text style={[styles.tipTicker, { color: tokens.colors.text.primary }]}>{tip.row.t}</Text>
            <Text style={[styles.tipPct, { color: up ? heatColor(3) : heatColor(-3) }]}>{pctText(tip.row.c)}</Text>
          </View>
          <View style={styles.tipRow}>
            <Text numberOfLines={1} style={[styles.tipSub, { color: tokens.colors.text.secondary, flexShrink: 1 }]}>
              {sectorLabel(tip.row.s)}
            </Text>
            <Text style={[styles.tipPrice, { color: tokens.colors.text.primary }]}>{fmtPrice(tip.row.p)}</Text>
          </View>
        </View>
        <Ionicons name={IS_RTL_UI ? 'chevron-back' : 'chevron-forward'} size={16} color={tokens.colors.text.tertiary} />
      </Pressable>
    </Animated.View>
  );
}

/** −3% … +3% scale under the map, like TradingView's */
export function HeatmapLegend() {
  const dark = useIsDarkCanvas();
  const neutral: [number, number, number] = dark ? [62, 66, 80] : [134, 139, 152];
  const steps = [-3, -2, -1, 0, 1, 2, 3];
  return (
    <View style={[styles.legend, { flexDirection: 'row', direction: 'ltr' }]}>
      {steps.map((v) => (
        <View key={v} style={[styles.legendCell, { backgroundColor: heatColor(v, neutral) }]}>
          <Text style={styles.legendText}>{`${v > 0 ? '+' : ''}${v}%`}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden' },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  tile: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', paddingHorizontal: 2 },
  ticker: { color: '#fff', fontWeight: '600', includeFontPadding: false },
  pct: { color: 'rgba(255,255,255,0.9)', fontWeight: '500', fontVariant: ['tabular-nums'], includeFontPadding: false, marginTop: 1 },
  sectorHead: { position: 'absolute', flexDirection: IS_RTL_UI ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 },
  sectorName: { fontSize: 11, fontWeight: '600', flexShrink: 1, textAlign: IS_RTL_UI ? 'right' : 'left' },
  sectorPct: { fontSize: 11, fontWeight: '500', fontVariant: ['tabular-nums'] },
  crumb: {
    position: 'absolute',
    top: 8,
    [IS_RTL_UI ? 'right' : 'left']: 8,
    flexDirection: IS_RTL_UI ? 'row-reverse' : 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  crumbText: { fontSize: 12, fontWeight: '600' },
  tip: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  tipInner: { flexDirection: IS_RTL_UI ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, padding: 10, minHeight: 56 },
  tipRow: { flexDirection: IS_RTL_UI ? 'row-reverse' : 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 },
  tipTicker: { fontSize: 16, fontWeight: '700' },
  tipPct: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  tipSub: { fontSize: 12 },
  tipPrice: { fontSize: 13, fontWeight: '500', fontVariant: ['tabular-nums'] },
  legend: { gap: 2, borderRadius: 6, overflow: 'hidden' },
  legendCell: { width: 34, height: 16, alignItems: 'center', justifyContent: 'center' },
  legendText: { color: '#fff', fontSize: 9, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
