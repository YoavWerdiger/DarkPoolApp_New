/**
 * Registration — one small interaction per question instead of a list of cards:
 *  • trading style  → a market scenario («SPY −2% at the open — what do you do?»): each answer is a style (multi)
 *  • markets        → a live heatmap: tile size = market size, tap a tile to add it (multi)
 *  • goal           → a progress path toward «independent trader»: each goal is a station that lights up (multi)
 *  • how you heard  → sources (real logos) turning around the DarkPool logo: each pick draws a line in (multi)
 * Geometry is laid out LTR and mirrored by hand where it matters; the text keeps the language's direction.
 */
import React, { useEffect, useState } from 'react';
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

/** Tile sizes follow the market's size (a treemap, like a market heatmap) — fractions of the area */
const HEAT_TILES: Record<string, { x: number; y: number; w: number; h: number; sym: string; vol: number }> = {
  us_stocks: { x: 0, y: 0, w: 0.58, h: 1, sym: 'S&P 500', vol: 0.08 },
  options: { x: 0.58, y: 0, w: 0.42, h: 0.5, sym: 'SPY 0DTE', vol: 0.35 },
  crypto: { x: 0.58, y: 0.5, w: 0.42, h: 0.28, sym: 'BTC', vol: 0.25 },
  tase: { x: 0.58, y: 0.78, w: 0.42, h: 0.22, sym: 'TA-125', vol: 0.06 },
};
const HEAT_START: Record<string, number> = { us_stocks: 0.84, options: 3.2, crypto: -1.4, tase: 0.37 };

function HeatTile({ option, selected, chg, box, onPress }: {
  option: PickerOption;
  selected: boolean;
  chg: number;
  box: { left: number; top: number; width: number; height: number };
  onPress: () => void;
}) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const meta = HEAT_TILES[option.value];
  const up = chg >= 0;
  const big = box.width * box.height > 30000;
  const small = box.height < 76;
  // unselected: a faint heat wash (green up / red down) — the heatmap read; selected: the brand glass
  const heat = up ? tokens.colors.status.success : tokens.colors.status.danger;
  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.heatCell, box]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={option.label}
    >
      <View style={[styles.heatTile, { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }]}>
        <GlassBackdrop interactive radius={16} tint={selected ? green : undefined} />
        {selected ? null : <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: heat, opacity: Math.min(0.22, 0.06 + Math.abs(chg) * 0.04) }]} />}
        <View pointerEvents="none" style={[styles.heatBody, small && styles.heatBodySmall]}>
          <Text style={[big ? styles.heatSymBig : styles.heatSym, { color: ink }]} numberOfLines={1}>
            {meta?.sym ?? option.label}
          </Text>
          {small ? null : (
            <Text style={[styles.heatName, { color: selected ? 'rgba(255,255,255,0.8)' : tokens.colors.text.secondary }]} numberOfLines={1}>
              {option.label}
            </Text>
          )}
          <Text style={[big ? styles.heatChgBig : styles.heatChg, { color: selected ? '#FFFFFF' : heat }]}>
            {`⁦${up ? '+' : ''}${chg.toFixed(2)}%⁩`}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export function MarketHeatmap({ options, selected, onToggle }: MultiProps) {
  const [w, onLayout] = useWidth();
  const H = 300;
  const GAP = 6;
  const [chg, setChg] = useState<Record<string, number>>(HEAT_START);
  // the board is live — small moves every ~1.2s (illustrative, not real quotes)
  useEffect(() => {
    const id = setInterval(() => {
      setChg((prev) => {
        const next: Record<string, number> = {};
        for (const k of Object.keys(prev)) next[k] = prev[k] + (Math.random() - 0.5) * (HEAT_TILES[k]?.vol ?? 0.1);
        return next;
      });
    }, 1200);
    return () => clearInterval(id);
  }, []);
  return (
    <View style={[styles.ltr, { height: H }]} onLayout={onLayout}>
      {w > 0
        ? options.map((o) => {
            const t = HEAT_TILES[o.value];
            if (!t) return null;
            // the big tile sits on the reading side (right in Hebrew / Arabic)
            const x = IS_RTL_UI ? 1 - t.x - t.w : t.x;
            return (
              <HeatTile
                key={o.value}
                option={o}
                selected={selected.includes(o.value)}
                chg={chg[o.value] ?? 0}
                box={{ left: x * w + GAP / 2, top: t.y * H + GAP / 2, width: t.w * w - GAP, height: t.h * H - GAP }}
                onPress={() => {
                  void HapticFeedback.selection();
                  onToggle(o.value);
                }}
              />
            );
          })
        : null}
    </View>
  );
}

// ─────────────────────────────── goal: a progress path ───────────────────────────────

/** Stations zig-zag down the path, toward «independent trader» */
const PATH_X = [0.26, 0.74, 0.3, 0.7];

export function GoalPath({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const [w, onLayout] = useWidth();
  const STEP = 96;
  const TOP = 34;
  const n = options.length;
  const H = TOP + STEP * n + 44;
  const pts = options.map((_, i) => ({ x: (IS_RTL_UI ? 1 - PATH_X[i % 4] : PATH_X[i % 4]) * w, y: TOP + STEP * i + STEP / 2 }));
  const start = { x: w / 2, y: 8 };
  const end = { x: w / 2, y: H - 14 };
  const chain = [start, ...pts, end];
  const seg = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const my = (a.y + b.y) / 2;
    return `M${a.x} ${a.y} C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
  };
  const ring = tokens.colors.text.primary;
  return (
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
                  key={i}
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
          <View pointerEvents="none" style={[styles.pathEnd, { left: end.x - 90, top: end.y - 22 }]}>
            <Ionicons name="flag" size={16} color={selected.length ? SoftUI.brand : tokens.colors.text.secondary} />
            <Text style={[styles.pathEndText, { color: selected.length ? tokens.colors.text.primary : tokens.colors.text.secondary }]}>{G('path_end')}</Text>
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
                style={[styles.station, { left: p.x - 26, top: p.y - 26 }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={o.label}
              >
                <View style={[styles.stationDisc, { backgroundColor: on ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }]}>
                  <GlassBackdrop interactive radius={999} tint={on ? green : undefined} />
                  <Ionicons pointerEvents="none" name={o.icon ?? 'ellipse-outline'} size={22} color={on ? '#FFFFFF' : tokens.colors.text.primary} />
                </View>
                <View pointerEvents="none" style={[styles.stationLabelBox, labelOnLeft ? { right: 64 } : { left: 64 }]}>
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
  heatTile: { flex: 1, borderRadius: 16, overflow: 'hidden' },
  heatBody: { flex: 1, padding: 14, justifyContent: 'flex-end', gap: 2 },
  heatBodySmall: { paddingVertical: 8, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 },
  heatSymBig: { fontSize: 26, lineHeight: 31, fontWeight: '600', writingDirection: 'ltr', textAlign: 'right' },
  heatSym: { fontSize: 17, lineHeight: 22, fontWeight: '600', writingDirection: 'ltr', textAlign: 'right' },
  heatName: { fontSize: 12.5, lineHeight: 17, textAlign: 'right', writingDirection: TEXT_DIR },
  heatChgBig: { fontSize: 18, lineHeight: 24, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'right' },
  heatChg: { fontSize: 14, lineHeight: 19, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'right' },
  station: { position: 'absolute', width: 52, height: 52 },
  stationDisc: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  stationLabelBox: { position: 'absolute', top: 0, height: 52, width: 150, justifyContent: 'center' },
  stationLabel: { fontSize: 15, lineHeight: 20, writingDirection: TEXT_DIR },
  pathEnd: { position: 'absolute', width: 180, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pathEndText: { fontSize: 14, fontWeight: '600', writingDirection: TEXT_DIR },
  node: { position: 'absolute', left: 0, top: 0, width: NODE, alignItems: 'center' },
  orbitLogo: { position: 'absolute', alignItems: 'center' },
  nodeLogoFill: { position: 'absolute', top: 0, left: 0, width: NODE, height: NODE, borderRadius: NODE / 2 },
  nodeLogoPicked: { borderWidth: 3, borderColor: SoftUI.brand },
  nodeHit: { alignItems: 'center', width: 80, marginHorizontal: -11 },
  nodeDisc: { width: 58, height: 58, borderRadius: 29, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  nodeLabel: { fontSize: 12, lineHeight: 16, marginTop: 4, fontWeight: '500', writingDirection: TEXT_DIR },
});
