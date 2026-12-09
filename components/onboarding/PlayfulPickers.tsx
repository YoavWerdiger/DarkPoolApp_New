/**
 * Registration — one small interaction per question instead of a list of cards:
 *  • trading style  → a market scenario («SPY −2% at the open — what do you do?»): each answer is a style (multi)
 *  • markets        → a heatmap of asset classes (stocks holds US / Israel / Europe), tap to add (multi)
 *  • goal           → a progress path toward «independent trader»: each goal is a station that lights up (multi)
 *  • how you heard  → sources (real logos) turning around the DarkPool logo: each pick draws a line in (multi)
 * Geometry is laid out LTR and mirrored by hand where it matters; the text keeps the language's direction.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import { GlassBackdrop, glassBg, useGlassBrand, useIsDarkCanvas } from '../ui/GlassBackdrop';
import { SoftUI } from '../ui/softUiPalette';
import { TEXT_DIR } from '../../lib/i18n/language';
import { IS_RTL_UI } from '../../lib/i18n/direction';
import { HapticFeedback } from '../../utils/hapticFeedback';
import i18n from '../../lib/i18n';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
export type PickerOption = { label: string; value: string; icon?: IconName; description?: string; logo?: string | number };
type MultiProps = { options: PickerOption[]; selected: string[]; onToggle: (v: string) => void };

const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const SPRING = { damping: 13, stiffness: 180, mass: 0.8 };
const G = (k: string) => i18n.t(`auto.constants__onboardingQuestionnaire.${k}`);

function useWidth() {
  const [w, setW] = useState(0);
  return [w, (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))] as const;
}

// ─────────────────────────────── trading style: a market scenario ───────────────────────────────

/** What you'd do when SPY drops 2% at the open — each answer is a trading style */
const SCENARIO: Record<string, { key: string; icon: IconName }> = {
  day_trading: { key: 'scn_day', icon: 'flash-outline' },
  swing: { key: 'scn_swing', icon: 'hourglass-outline' },
  long_term: { key: 'scn_long', icon: 'leaf-outline' },
  options: { key: 'scn_options', icon: 'shield-half-outline' },
};
/** the open: a steady morning, then the 2% gap down */
const DROP = 'M0 16 L12 14 L22 17 L32 12 L42 15 L50 13 L56 34 L62 30 L70 38 L78 33 L86 40 L94 36 L100 39';

function ScenarioAnswer({ option, selected, onPress }: { option: PickerOption; selected: boolean; onPress: () => void }) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const meta = SCENARIO[option.value];
  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  return (
    <Pressable
      onPressIn={() => (scale.value = withSpring(0.97, { damping: 15, stiffness: 400 }))}
      onPressOut={() => (scale.value = withSpring(1, SPRING))}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={option.label}
    >
      <Animated.View style={[styles.answer, { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }, style]}>
        <GlassBackdrop interactive radius={18} tint={selected ? green : undefined} />
        <Ionicons pointerEvents="none" name={meta?.icon ?? 'ellipse-outline'} size={20} color={ink} />
        <View pointerEvents="none" style={styles.answerText}>
          <Text style={[styles.answerTitle, { color: ink }]}>{meta ? G(meta.key) : option.label}</Text>
          {/* the style it maps to — small, so the answer reads first */}
          <Text style={[styles.answerTag, { color: selected ? 'rgba(255,255,255,0.8)' : tokens.colors.text.secondary }]} numberOfLines={1}>
            {option.label}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

export function StyleScenario({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const draw = useSharedValue(0);
  useEffect(() => {
    draw.value = withDelay(200, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }));
  }, [draw]);
  const LEN = 140;
  const lineProps = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - draw.value) }));
  const red = tokens.colors.status.danger;
  return (
    <View style={{ gap: 10 }}>
      <View style={[styles.scnCard, { backgroundColor: glassBg(tokens.colors.background.cardSolid) }]}>
        <GlassBackdrop radius={22} />
        <View style={styles.scnTop}>
          <View style={styles.scnQuote}>
            <Text style={[styles.scnSym, { color: tokens.colors.text.primary }]}>SPY</Text>
            <Text style={[styles.scnChg, { color: red }]}>{'⁦-2.1%⁩'}</Text>
          </View>
          <View style={styles.ltrInline}>
            <Svg width={120} height={44} viewBox="0 0 100 48" preserveAspectRatio="none">
              <AnimatedPath d={DROP} stroke={red} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={`${LEN} ${LEN}`} animatedProps={lineProps} />
            </Svg>
          </View>
        </View>
        <Text style={[styles.scnQ, { color: tokens.colors.text.primary }]}>{G('scn_question')}</Text>
      </View>
      {options.map((o) => (
        <ScenarioAnswer
          key={o.value}
          option={o}
          selected={selected.includes(o.value)}
          onPress={() => {
            void HapticFeedback.selection();
            onToggle(o.value);
          }}
        />
      ))}
    </View>
  );
}

// ─────────────────────────────── markets: a heatmap ───────────────────────────────

/** Asset-class tiles (a treemap, like a market heatmap) — fractions of the area, LTR. Stocks holds its exchanges. */
const STOCK_SUBS = [
  { value: 'us_stocks', key: 'cat_us' },
  { value: 'tase', key: 'cat_il' },
  { value: 'europe', key: 'cat_eu' },
];
const HEAT_TILES: { id: string; x: number; y: number; w: number; h: number; tickers: string }[] = [
  { id: 'stocks', x: 0, y: 0, w: 0.56, h: 0.62, tickers: 'NASDAQ · S&P 500 · TA-125' },
  { id: 'options', x: 0.56, y: 0, w: 0.44, h: 0.34, tickers: 'CALLS · PUTS · 0DTE' },
  { id: 'crypto', x: 0.56, y: 0.34, w: 0.44, h: 0.28, tickers: 'BTC · ETH · SOL' },
  { id: 'commodities', x: 0, y: 0.62, w: 0.56, h: 0.38, tickers: 'GOLD · SILVER · OIL' },
  { id: 'forex', x: 0.56, y: 0.62, w: 0.44, h: 0.38, tickers: 'USD/ILS · EUR/USD' },
];

function HeatTile({ title, tickers, selected, box, onPress, children }: {
  title: string;
  tickers: string;
  selected: boolean;
  box: { left: number; top: number; width: number; height: number };
  onPress: () => void;
  children?: React.ReactNode;
}) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const big = box.width * box.height > 26000;
  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.heatCell, box]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={title}
    >
      <View style={[styles.heatTile, { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }]}>
        <GlassBackdrop interactive radius={14} tint={selected ? green : undefined} />
        {/* a heatmap cell: the asset class + a few of its tickers */}
        <View pointerEvents="box-none" style={styles.heatBody}>
          <Text pointerEvents="none" style={[styles.heatTitle, big ? styles.heatTitleL : styles.heatTitleM, { color: ink }]} numberOfLines={1}>
            {title}
          </Text>
          <Text
            pointerEvents="none"
            style={[styles.heatTickers, { color: selected ? 'rgba(255,255,255,0.78)' : tokens.colors.text.secondary }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {tickers}
          </Text>
          {children}
        </View>
      </View>
    </Pressable>
  );
}

export function MarketHeatmap({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const [w, onLayout] = useWidth();
  const H = 330;
  const GAP = 4;
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const subsOn = STOCK_SUBS.filter((x) => selected.includes(x.value));
  const tap = (fn: () => void) => () => {
    void HapticFeedback.selection();
    fn();
  };
  return (
    <View style={[styles.ltr, { height: H }]} onLayout={onLayout}>
      {w > 0
        ? HEAT_TILES.map((t) => {
            // the big tile sits on the reading side (right in Hebrew / Arabic)
            const x = IS_RTL_UI ? 1 - t.x - t.w : t.x;
            const box = { left: x * w + GAP / 2, top: t.y * H + GAP / 2, width: t.w * w - GAP, height: t.h * H - GAP };
            if (t.id === 'stocks') {
              const on = subsOn.length > 0;
              return (
                <HeatTile
                  key={t.id}
                  title={G('cat_stocks')}
                  tickers={t.tickers}
                  selected={on}
                  box={box}
                  // the tile: on = US by default; off = clear every exchange
                  onPress={tap(() => (on ? subsOn.forEach((x) => onToggle(x.value)) : onToggle('us_stocks')))}
                >
                  {/* which exchanges — Israel lives here */}
                  <View style={styles.subRow}>
                    {STOCK_SUBS.map((sub) => {
                      const subOn = selected.includes(sub.value);
                      return (
                        <Pressable
                          key={sub.value}
                          onPress={tap(() => onToggle(sub.value))}
                          hitSlop={4}
                          style={[
                            styles.subChip,
                            subOn
                              ? { backgroundColor: '#FFFFFF' }
                              : { backgroundColor: on ? 'rgba(255,255,255,0.16)' : `${tokens.colors.text.primary}14` },
                          ]}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: subOn }}
                          accessibilityLabel={label(sub.value)}
                        >
                          <Text style={[styles.subChipText, { color: subOn ? SoftUI.brand : on ? '#FFFFFF' : tokens.colors.text.primary }]}>
                            {G(sub.key)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </HeatTile>
              );
            }
            return (
              <HeatTile
                key={t.id}
                title={label(t.id)}
                tickers={t.tickers}
                selected={selected.includes(t.id)}
                box={box}
                onPress={tap(() => onToggle(t.id))}
              />
            );
          })
        : null}
    </View>
  );
}

// ─────────────────────────────── goal: a progress path ───────────────────────────────

/** Stations wind down the path toward «independent trader»: each one crosses to the other side of the one before,
 *  but at its own distance from the centre — so no two share a column (a route, not a zig-zag) */
const PATH_X = [0.74, 0.3, 0.82, 0.22, 0.68, 0.36];
/** station disc */
const ST = 46;

export function GoalPath({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const [w, onLayout] = useWidth();
  // tighter rhythm with more stations, so six still fit the screen
  const STEP = options.length > 4 ? 62 : 84;
  const TOP = 16;
  const n = options.length;
  const H = TOP + STEP * n + 58;
  const pts = options.map((_, i) => ({ x: (IS_RTL_UI ? 1 - PATH_X[i % PATH_X.length] : PATH_X[i % PATH_X.length]) * w, y: TOP + STEP * i + STEP / 2 }));
  const start = { x: (IS_RTL_UI ? 1 - 0.55 : 0.55) * w, y: 4 };
  // the path runs into the top of the finish badge
  const end = { x: w / 2, y: H - 42 };

  // drag a finger down the path: every station it passes lights up (or, if the first one was lit, turns off) — a tick each
  const selRef = useRef(selected);
  selRef.current = selected;
  const ptsRef = useRef(pts);
  ptsRef.current = pts;
  const drag = useRef<{ mode: 'on' | 'off' | null; seen: Set<number> }>({ mode: null, seen: new Set() });
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(6)
        .onBegin(() => {
          drag.current = { mode: null, seen: new Set() };
        })
        .onUpdate((e) => {
          const hit = ptsRef.current.findIndex((p) => Math.hypot(p.x - e.x, p.y - e.y) < ST / 2 + 12);
          if (hit < 0 || drag.current.seen.has(hit)) return;
          drag.current.seen.add(hit);
          const v = options[hit].value;
          const isOn = selRef.current.includes(v);
          if (!drag.current.mode) drag.current.mode = isOn ? 'off' : 'on';
          if ((drag.current.mode === 'on') !== isOn) {
            void HapticFeedback.selection();
            onToggle(v);
          }
        }),
    [options, onToggle],
  );
  const chain = [start, ...pts, end];
  const seg = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const my = (a.y + b.y) / 2;
    return `M${a.x} ${a.y} C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
  };
  const ring = tokens.colors.text.primary;
  return (
    <GestureDetector gesture={pan}>
    <View style={[styles.ltr, { height: H }]} onLayout={onLayout}>
      {w > 0 ? (
        <>
          <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
            {chain.slice(1).map((b, i) => {
              const a = chain[i];
              // a segment lights up when the station it leads into is picked
              const lit = i < n && selected.includes(options[i].value);
              return (
                <Path
                  // keyed by state: the native path doesn't drop its dashes when the prop goes away
                  key={`${i}-${lit ? 1 : 0}`}
                  d={seg(a, b)}
                  stroke={lit ? SoftUI.brand : ring}
                  strokeOpacity={lit ? 1 : 0.16}
                  strokeWidth={lit ? 3 : 2}
                  strokeDasharray={lit ? undefined : '4 6'}
                  strokeLinecap="round"
                  fill="none"
                />
              );
            })}
            <Circle cx={start.x} cy={start.y} r={5} fill={ring} fillOpacity={0.35} />
          </Svg>
          {/* the finish — where the path leads */}
          {/* the finish — a badge the path leads into; lights up once the user has a goal */}
          <View pointerEvents="none" style={[styles.pathEndWrap, { left: end.x - 100, top: end.y }]}>
            <View style={[styles.pathEnd, { backgroundColor: glassBg(tokens.colors.background.cardSolid), borderColor: selected.length ? SoftUI.brand : 'transparent' }]}>
              <GlassBackdrop radius={999} />
              <View style={[styles.pathEndIcon, { backgroundColor: selected.length ? SoftUI.brand : `${tokens.colors.text.primary}14` }]}>
                <Ionicons name="trophy" size={15} color={selected.length ? '#FFFFFF' : tokens.colors.text.secondary} />
              </View>
              <Text style={[styles.pathEndText, { color: selected.length ? tokens.colors.text.primary : tokens.colors.text.secondary }]}>{G('path_end')}</Text>
            </View>
          </View>
          {options.map((o, i) => {
            const on = selected.includes(o.value);
            const p = pts[i];
            const labelOnLeft = p.x > w / 2;
            return (
              <Pressable
                key={o.value}
                onPress={() => {
                  void HapticFeedback.selection();
                  onToggle(o.value);
                }}
                hitSlop={8}
                style={[styles.station, { left: p.x - ST / 2, top: p.y - ST / 2 }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={o.label}
              >
                <View style={[styles.stationDisc, { backgroundColor: on ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }]}>
                  <GlassBackdrop interactive radius={999} tint={on ? green : undefined} />
                  <Ionicons pointerEvents="none" name={o.icon ?? 'ellipse-outline'} size={20} color={on ? '#FFFFFF' : tokens.colors.text.primary} />
                </View>
                <View pointerEvents="none" style={[styles.stationLabelBox, labelOnLeft ? { right: ST + 12 } : { left: ST + 12 }, { width: Math.max(110, (labelOnLeft ? p.x : w - p.x) - ST / 2 - 14) }]}>
                  <Text
                    style={[
                      styles.stationLabel,
                      { textAlign: labelOnLeft ? 'right' : 'left' },
                      { color: on ? tokens.colors.text.primary : tokens.colors.text.secondary, fontWeight: on ? '600' : '500' },
                    ]}
                    numberOfLines={2}
                  >
                    {o.label}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </>
      ) : null}
    </View>
    </GestureDetector>
  );
}

// ─────────────────────────────── how you heard: orbit ───────────────────────────────

const LOGO_DARK = require('../../assets/branding/darkpool-logo-full-dark.png');
const LOGO_LIGHT = require('../../assets/branding/darkpool-logo-full-light.png');
/** one slow turn of the orbit */
const ORBIT_MS = 90000;
const NODE = 58;

type OrbitGeo = { cx: number; cy: number; R: number; base: number };

function OrbitNode({ option, selected, geo, rot, onPress }: {
  option: PickerOption;
  selected: boolean;
  geo: OrbitGeo;
  rot: SharedValue<number>;
  onPress: () => void;
}) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const s = useSharedValue(1);
  useEffect(() => {
    // a quiet acknowledgement — the colour change carries the selection
    s.value = withTiming(selected ? 1.06 : 1, { duration: 180, easing: Easing.out(Easing.cubic) });
  }, [selected, s]);
  const style = useAnimatedStyle(() => {
    const a = geo.base + rot.value;
    return {
      transform: [
        { translateX: geo.cx + Math.cos(a) * geo.R - NODE / 2 },
        { translateY: geo.cy + Math.sin(a) * geo.R - NODE / 2 },
        { scale: s.value },
      ],
    };
  });
  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  return (
    <Animated.View style={[styles.node, style]}>
      <Pressable
        onPress={onPress}
        style={styles.nodeHit}
        hitSlop={6}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={option.label}
      >
        <View
          style={[
            styles.nodeDisc,
            { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) },
          ]}
        >
          {option.logo ? null : <GlassBackdrop interactive radius={999} tint={selected ? green : undefined} />}
          {option.logo ? (
            // the network's own logo fills the button; picked = a green ring around it
            <Image
              pointerEvents="none"
              source={typeof option.logo === 'string' ? { uri: option.logo } : option.logo}
              style={[styles.nodeLogoFill, selected && styles.nodeLogoPicked]}
              resizeMode="cover"
            />
          ) : (
            <Ionicons pointerEvents="none" name={option.icon ?? 'ellipsis-horizontal'} size={22} color={ink} />
          )}
        </View>
        <Text
          pointerEvents="none"
          style={[styles.nodeLabel, { color: selected ? tokens.colors.text.primary : tokens.colors.text.secondary, fontWeight: selected ? '600' : '500' }]}
          numberOfLines={1}
        >
          {option.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/** the line from a picked source into the logo — follows the orbit, draws itself in */
/** Distance along a ray from the logo's centre to where its drawing ends — the logo is two boxes:
 *  the bull/bear mark (narrow, top) and the wordmark + tagline (wide, bottom). Measured from the PNG. */
function logoEdge(ox: number, oy: number, lw: number, lh: number) {
  'worklet';
  const exitBox = (x0: number, x1: number, y0: number, y1: number) => {
    // slab method: [enter, exit] of the ray within the box, or null
    let tIn = 0;
    let tOut = 1e9;
    if (Math.abs(ox) < 1e-6) {
      if (x0 > 0 || x1 < 0) return null;
    } else {
      const a = x0 / ox;
      const b = x1 / ox;
      tIn = Math.max(tIn, Math.min(a, b));
      tOut = Math.min(tOut, Math.max(a, b));
    }
    if (Math.abs(oy) < 1e-6) {
      if (y0 > 0 || y1 < 0) return null;
    } else {
      const a = y0 / oy;
      const b = y1 / oy;
      tIn = Math.max(tIn, Math.min(a, b));
      tOut = Math.min(tOut, Math.max(a, b));
    }
    return tOut >= tIn ? [tIn, tOut] : null;
  };
  const mark = exitBox(-0.2 * lw, 0.2 * lw, -0.52 * lh, 0.1 * lh);
  const band = exitBox(-0.52 * lw, 0.52 * lw, 0.06 * lh, 0.54 * lh);
  let t = mark ? mark[1] : 0;
  if (band && band[0] <= t + 2) t = Math.max(t, band[1]);
  return t;
}

function OrbitLine({ selected, geo, rot, lw, lh }: { selected: boolean; geo: OrbitGeo; rot: SharedValue<number>; lw: number; lh: number }) {
  const draw = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    draw.value = withTiming(selected ? 1 : 0, { duration: selected ? 420 : 200, easing: Easing.out(Easing.cubic) });
  }, [selected, draw]);
  const props = useAnimatedProps(() => {
    const a = geo.base + rot.value;
    const ox = Math.cos(a);
    const oy = Math.sin(a);
    // from the node's edge to the logo's edge
    const x1 = geo.cx + ox * (geo.R - NODE / 2 - 2);
    const y1 = geo.cy + oy * (geo.R - NODE / 2 - 2);
    // ends a clear step off the logo's own drawing (not its bounding box — that left the line in empty air)
    const inner = logoEdge(ox, oy, lw, lh) + 14;
    const x2 = geo.cx + ox * inner;
    const y2 = geo.cy + oy * inner;
    return {
      x1,
      y1,
      x2: x1 + (x2 - x1) * draw.value,
      y2: y1 + (y2 - y1) * draw.value,
      strokeOpacity: draw.value,
    };
  });
  return <AnimatedLine stroke={SoftUI.brand} strokeWidth={2.5} strokeLinecap="round" animatedProps={props} />;
}

export function ReferralOrbit({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const dark = useIsDarkCanvas();
  const [w, onLayout] = useWidth();
  const H = Math.min(w, 360);
  const R = H / 2 - 38;
  const cx = w / 2;
  const cy = H / 2;
  const logoW = Math.min(150, R * 1.25);
  const logoH = logoW / (1306 / 571);
  const rot = useSharedValue(0);
  useEffect(() => {
    // the sources turn slowly around the logo
    rot.value = withRepeat(withTiming(Math.PI * 2, { duration: ORBIT_MS, easing: Easing.linear }), -1, false);
  }, [rot]);
  const geo = (i: number): OrbitGeo => ({ cx, cy, R, base: -Math.PI / 2 + (i * 2 * Math.PI) / options.length });

  return (
    <View style={[styles.ltr, { height: H || 340 }]} onLayout={onLayout}>
      {w > 0 ? (
        <>
          <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
            <Circle cx={cx} cy={cy} r={R} stroke={tokens.colors.text.primary} strokeOpacity={0.1} strokeDasharray="2 6" fill="none" />
            {options.map((o, i) => (
              <OrbitLine key={o.value} selected={selected.includes(o.value)} geo={geo(i)} rot={rot} lw={logoW} lh={logoH} />
            ))}
          </Svg>
          {/* the full logo — «DarkPool · Israel's traders community» */}
          <View pointerEvents="none" style={[styles.orbitLogo, { left: cx - logoW / 2, top: cy - logoH / 2, width: logoW }]}>
            <Image source={dark ? LOGO_DARK : LOGO_LIGHT} style={{ width: logoW, height: logoH }} resizeMode="contain" />
          </View>
          {options.map((o, i) => (
            <OrbitNode
              key={o.value}
              option={o}
              selected={selected.includes(o.value)}
              geo={geo(i)}
              rot={rot}
              onPress={() => {
                void HapticFeedback.selection();
                onToggle(o.value);
              }}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ltr: { direction: 'ltr', width: '100%', marginTop: 8 },
  center: { alignItems: 'center', justifyContent: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    overflow: 'hidden',
  },
  pillDot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontSize: 15, fontWeight: '600', writingDirection: TEXT_DIR },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 24 },
  ltrInline: { direction: 'ltr' },
  scnCard: { borderRadius: 22, overflow: 'hidden', padding: 16, gap: 10, marginBottom: 4 },
  scnTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scnQuote: { gap: 2 },
  scnSym: { fontSize: 22, lineHeight: 26, fontWeight: '600', writingDirection: 'ltr', textAlign: 'right' },
  scnChg: { fontSize: 15, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'right' },
  scnQ: { fontSize: 17, lineHeight: 23, fontWeight: '600', textAlign: 'right', writingDirection: TEXT_DIR },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, overflow: 'hidden' },
  answerText: { flex: 1, gap: 2 },
  answerTitle: { fontSize: 15.5, lineHeight: 21, fontWeight: '600', textAlign: 'right', writingDirection: TEXT_DIR },
  answerTag: { fontSize: 12.5, lineHeight: 17, textAlign: 'right', writingDirection: TEXT_DIR },
  heatCell: { position: 'absolute' },
  heatTile: { flex: 1, borderRadius: 14, overflow: 'hidden' },
  heatBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, gap: 3 },
  heatTitle: { fontWeight: '700', textAlign: 'center', writingDirection: TEXT_DIR },
  heatTitleL: { fontSize: 24, lineHeight: 30 },
  heatTitleM: { fontSize: 18, lineHeight: 23 },
  heatTickers: { fontSize: 11.5, lineHeight: 15, fontWeight: '600', letterSpacing: 0.4, textAlign: 'center', writingDirection: 'ltr' },
  subRow: { flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center' },
  subChip: { height: 30, paddingHorizontal: 12, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  subChipText: { fontSize: 13, fontWeight: '600', writingDirection: TEXT_DIR },
  station: { position: 'absolute', width: ST, height: ST },
  stationDisc: { width: ST, height: ST, borderRadius: ST / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  stationLabelBox: { position: 'absolute', top: -6, height: ST + 12, justifyContent: 'center' },
  stationLabel: { fontSize: 15, lineHeight: 20, writingDirection: TEXT_DIR },
  pathEndWrap: { position: 'absolute', width: 200, alignItems: 'center' },
  pathEnd: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingStart: 5, paddingEnd: 16, borderRadius: 20, borderWidth: 1.5, overflow: 'hidden' },
  pathEndIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pathEndText: { fontSize: 15, fontWeight: '700', writingDirection: TEXT_DIR },
  node: { position: 'absolute', left: 0, top: 0, width: NODE, alignItems: 'center' },
  orbitLogo: { position: 'absolute', alignItems: 'center' },
  nodeLogoFill: { position: 'absolute', top: 0, left: 0, width: NODE, height: NODE, borderRadius: NODE / 2 },
  nodeLogoPicked: { borderWidth: 3, borderColor: SoftUI.brand },
  nodeHit: { alignItems: 'center', width: 80, marginHorizontal: -11 },
  nodeDisc: { width: 58, height: 58, borderRadius: 29, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  nodeLabel: { fontSize: 12, lineHeight: 16, marginTop: 4, fontWeight: '500', writingDirection: TEXT_DIR },
});
