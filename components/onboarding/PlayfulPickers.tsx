/**
 * Registration — one small interaction per question instead of a list of cards:
 *  • trading style  → a chart with timeframe buttons: the line morphs into the style's shape (multi)
 *  • markets        → a live watchlist: each market ticks with its own sparkline; tap to add it (multi)
 *  • goal           → «your feed»: each goal you pick adds a preview of what it brings (multi)
 *  • how you heard  → sources (real logos) turning around the DarkPool logo: each pick draws a line in (multi)
 * Layout is forced LTR (geometry is symmetric); the text keeps the language's direction.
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
  withTiming,
  type SharedValue,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import { GlassBackdrop, glassBg, useGlassBrand, useIsDarkCanvas } from '../ui/GlassBackdrop';
import { SoftUI } from '../ui/softUiPalette';
import { TEXT_DIR } from '../../lib/i18n/language';
import { HapticFeedback } from '../../utils/hapticFeedback';
import i18n from '../../lib/i18n';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
export type PickerOption = { label: string; value: string; icon?: IconName; description?: string; logo?: string | number };
type MultiProps = { options: PickerOption[]; selected: string[]; onToggle: (v: string) => void };

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const SPRING = { damping: 13, stiffness: 180, mass: 0.8 };
const G = (k: string) => i18n.t(`auto.constants__onboardingQuestionnaire.${k}`);

function useWidth() {
  const [w, setW] = useState(0);
  return [w, (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))] as const;
}

/** A glass pill label — neutral, or brand-green glass when picked */
function GlassPill({
  label,
  selected,
  onPress,
  dot,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  dot?: string;
  icon?: IconName;
}) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  return (
    <Pressable
      onPressIn={() => (scale.value = withSpring(0.94, { damping: 15, stiffness: 400 }))}
      onPressOut={() => (scale.value = withSpring(1, SPRING))}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
    >
      <Animated.View
        style={[
          styles.pill,
          { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) },
          style,
        ]}
      >
        <GlassBackdrop interactive radius={999} tint={selected ? green : undefined} />
        {dot ? <View pointerEvents="none" style={[styles.pillDot, { backgroundColor: dot }]} /> : null}
        {icon ? <Ionicons pointerEvents="none" name={icon} size={16} color={ink} /> : null}
        <Text pointerEvents="none" style={[styles.pillText, { color: ink }]} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

// ─────────────────────────────── trading style: a chart with timeframe buttons ───────────────────────────────

const PTS = 48;
/** deterministic noise (no Math.random — the same chart every time) */
const noise = (i: number, k: number) => Math.sin(i * 12.9898 * k + k * 78.233) * 0.5;
/** Each style's price shape, 0 (top) … 1 (bottom) */
const SHAPES: Record<string, number[]> = {
  // intraday: fast, jagged, small net move
  day_trading: Array.from({ length: PTS }, (_, i) => 0.55 - i * 0.003 + noise(i, 3.1) * 0.34 * (i % 2 ? 1 : -0.6)),
  // swing: a few waves of days/weeks, drifting up
  swing: Array.from({ length: PTS }, (_, i) => 0.62 - i * 0.006 + Math.sin((i / PTS) * Math.PI * 5) * 0.2 + noise(i, 1.7) * 0.04),
  // long term: a steady climb over years, small pull-backs
  long_term: Array.from({ length: PTS }, (_, i) => 0.9 - Math.pow(i / (PTS - 1), 1.35) * 0.78 + noise(i, 2.3) * 0.05),
  // options: the payoff «hockey stick» — flat until the strike, then leverage
  options: Array.from({ length: PTS }, (_, i) => (i < PTS * 0.55 ? 0.82 : 0.82 - ((i - PTS * 0.55) / (PTS * 0.45)) * 0.74)),
};
const FLAT = Array.from({ length: PTS }, (_, i) => 0.55 + noise(i, 0.9) * 0.05);

export function StyleChart({ options, selected, onToggle }: MultiProps & { options: (PickerOption & { description?: string })[] }) {
  const tokens = useDesignTokens();
  const [w, onLayout] = useWidth();
  const H = 170;
  const PAD = 10;
  // the chart shows the style picked last
  const active = selected.length ? selected[selected.length - 1] : '';
  const activeOpt = options.find((o) => o.value === active);
  const from = useSharedValue<number[]>(FLAT);
  const to = useSharedValue<number[]>(FLAT);
  const t = useSharedValue(1);
  const pulse = useSharedValue(0);

  useEffect(() => {
    // morph from wherever the line is now
    const k = t.value;
    from.value = from.value.map((v, i) => v + (to.value[i] - v) * k);
    to.value = SHAPES[active] ?? FLAT;
    t.value = 0;
    t.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false);
  }, [pulse]);

  const cw = Math.max(1, w - PAD * 2);
  const ys = () => {
    'worklet';
    const out: number[] = [];
    for (let i = 0; i < PTS; i++) out.push(PAD + (from.value[i] + (to.value[i] - from.value[i]) * t.value) * (H - PAD * 2));
    return out;
  };
  const lineProps = useAnimatedProps(() => {
    const y = ys();
    let d = '';
    for (let i = 0; i < PTS; i++) d += `${i ? 'L' : 'M'}${(PAD + (i / (PTS - 1)) * cw).toFixed(1)} ${y[i].toFixed(1)}`;
    return { d };
  });
  const areaProps = useAnimatedProps(() => {
    const y = ys();
    let d = `M${PAD} ${H}`;
    for (let i = 0; i < PTS; i++) d += `L${(PAD + (i / (PTS - 1)) * cw).toFixed(1)} ${y[i].toFixed(1)}`;
    return { d: `${d}L${PAD + cw} ${H}Z` };
  });
  const dotProps = useAnimatedProps(() => ({ cy: ys()[PTS - 1] }));
  const ringProps = useAnimatedProps(() => ({ cy: ys()[PTS - 1], r: 4 + pulse.value * 10, opacity: (1 - pulse.value) * 0.6 }));

  const on = !!active;
  const lineColor = on ? SoftUI.brand : tokens.colors.text.secondary;
  return (
    <View>
      <View style={[styles.chartPanel, { backgroundColor: glassBg(tokens.colors.background.cardSolid) }]}>
        <GlassBackdrop radius={22} />
        <View style={styles.chartHead}>
          <Text style={[styles.chartTitle, { color: tokens.colors.text.primary }]} numberOfLines={1}>
            {activeOpt?.label ?? G('style_chart_empty')}
          </Text>
          {activeOpt?.description ? (
            <Text style={[styles.chartSub, { color: tokens.colors.text.secondary }]} numberOfLines={1}>
              {activeOpt.description}
            </Text>
          ) : null}
        </View>
        <View style={styles.ltrBox} onLayout={onLayout}>
          {w > 0 ? (
            <Svg width={w} height={H}>
              <Defs>
                <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={lineColor} stopOpacity={on ? 0.28 : 0.1} />
                  <Stop offset="1" stopColor={lineColor} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <AnimatedPath animatedProps={areaProps} fill="url(#area)" />
              <AnimatedPath animatedProps={lineProps} stroke={lineColor} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              {on ? <AnimatedCircle cx={PAD + cw} fill={SoftUI.brand} animatedProps={ringProps} /> : null}
              <AnimatedCircle cx={PAD + cw} r={4} fill={lineColor} animatedProps={dotProps} />
            </Svg>
          ) : (
            <View style={{ height: H }} />
          )}
        </View>
      </View>
      {/* timeframe buttons — like the chart's own tabs; more than one is fine */}
      <View style={styles.pillWrap}>
        {options.map((o) => (
          <GlassPill
            key={o.value}
            label={o.label}
            selected={selected.includes(o.value)}
            onPress={() => {
              void HapticFeedback.selection();
              onToggle(o.value);
            }}
          />
        ))}
      </View>
    </View>
  );
}

// ─────────────────────────────── markets: a live watchlist ───────────────────────────────

const WATCH: Record<string, { sym: string; vol: number; drift: number }> = {
  us_stocks: { sym: 'SPX', vol: 0.012, drift: 0.0012 },
  options: { sym: 'SPY 0DTE', vol: 0.05, drift: 0.002 },
  tase: { sym: 'TA-125', vol: 0.009, drift: 0.0008 },
  crypto: { sym: 'BTC', vol: 0.03, drift: 0.0015 },
};
const SPARK = 28;

function seedSeries(k: number) {
  let v = 100;
  return Array.from({ length: SPARK }, (_, i) => (v *= 1 + Math.sin(i * 1.7 + k * 3.1) * 0.01 + 0.001));
}

function WatchRow({ option, series, selected, onPress }: { option: PickerOption; series: number[]; selected: boolean; onPress: () => void }) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const meta = WATCH[option.value] ?? { sym: option.value.toUpperCase() };
  const chg = ((series[series.length - 1] - series[0]) / series[0]) * 100;
  const up = chg >= 0;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const SW = 76;
  const SH = 28;
  const d = series
    .map((v, i) => `${i ? 'L' : 'M'}${((i / (SPARK - 1)) * SW).toFixed(1)} ${(SH - ((v - min) / (max - min || 1)) * SH).toFixed(1)}`)
    .join('');
  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  const sub = selected ? 'rgba(255,255,255,0.75)' : tokens.colors.text.secondary;
  const chgColor = selected ? '#FFFFFF' : up ? tokens.colors.status.success : tokens.colors.status.danger;
  return (
    <Pressable
      onPressIn={() => (scale.value = withSpring(0.97, { damping: 15, stiffness: 400 }))}
      onPressOut={() => (scale.value = withSpring(1, SPRING))}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={option.label}
    >
      <Animated.View style={[styles.watchRow, { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }, style]}>
        <GlassBackdrop radius={18} tint={selected ? green : undefined} />
        <View style={[styles.watchCheck, { borderColor: selected ? '#FFFFFF' : `${tokens.colors.text.primary}40`, backgroundColor: selected ? '#FFFFFF' : 'transparent' }]}>
          {selected ? <Ionicons name="checkmark" size={14} color={SoftUI.brand} /> : null}
        </View>
        <View style={styles.watchName}>
          <Text style={[styles.watchSym, { color: ink }]} numberOfLines={1}>{meta.sym}</Text>
          <Text style={[styles.watchLabel, { color: sub }]} numberOfLines={1}>{option.label}</Text>
        </View>
        <View style={styles.ltrInline}>
          <Svg width={SW} height={SH}>
            <Path d={d} stroke={selected ? '#FFFFFF' : up ? tokens.colors.status.success : tokens.colors.status.danger} strokeWidth={1.8} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          </Svg>
        </View>
        <Text style={[styles.watchChg, { color: chgColor }]}>{`⁦${up ? '+' : ''}${chg.toFixed(2)}%⁩`}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function MarketWatch({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const [series, setSeries] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(options.map((o, i) => [o.value, seedSeries(i + 1)])),
  );
  // the market ticks — a new point every ~0.9s (illustrative, not real quotes)
  useEffect(() => {
    const id = setInterval(() => {
      setSeries((prev) => {
        const next: Record<string, number[]> = {};
        for (const k of Object.keys(prev)) {
          const m = WATCH[k] ?? { vol: 0.01, drift: 0 };
          const last = prev[k][prev[k].length - 1];
          next[k] = [...prev[k].slice(1), last * (1 + m.drift + (Math.random() - 0.5) * m.vol)];
        }
        return next;
      });
    }, 900);
    return () => clearInterval(id);
  }, []);
  const count = options.filter((o) => selected.includes(o.value)).length;
  return (
    <View style={styles.watchList}>
      <Text style={[styles.watchHeader, { color: tokens.colors.text.secondary }]}>
        {G('watch_header')}
        {count ? ` · ${count}` : ''}
      </Text>
      {options.map((o) => (
        <WatchRow
          key={o.value}
          option={o}
          series={series[o.value] ?? seedSeries(1)}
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

// ─────────────────────────────── goal: your feed ───────────────────────────────

/** What each goal brings into the feed — a small preview of the real thing in the app */
function FeedItem({ value }: { value: string }) {
  const tokens = useDesignTokens();
  const ink = tokens.colors.text.primary;
  const sub = tokens.colors.text.secondary;
  const icon = (name: IconName, bg: string = tokens.colors.background.tertiary, color: string = ink) => (
    <View style={[styles.feedIcon, { backgroundColor: bg }]}>
      <Ionicons name={name} size={16} color={color} />
    </View>
  );
  let body: React.ReactNode;
  if (value === 'learn') {
    body = (
      <>
        {icon('play')}
        <View style={styles.feedText}>
          <Text style={[styles.feedTitle, { color: ink }]} numberOfLines={1}>{G('feed_learn_title')}</Text>
          <View style={[styles.feedBar, { backgroundColor: tokens.colors.background.tertiary }]}>
            <View style={[styles.feedBarFill, { backgroundColor: SoftUI.brand }]} />
          </View>
        </View>
      </>
    );
  } else if (value === 'ideas') {
    body = (
      <>
        {icon('trending-up', `${SoftUI.brand}26`, SoftUI.brand)}
        <View style={styles.feedText}>
          <Text style={[styles.feedTitle, { color: ink }]} numberOfLines={1}>{G('feed_ideas_title')}</Text>
          <Text style={[styles.feedSub, { color: sub }]} numberOfLines={1}>{G('feed_ideas_sub')}</Text>
        </View>
      </>
    );
  } else if (value === 'community') {
    body = (
      <>
        {icon('chatbubbles')}
        <View style={styles.feedText}>
          <Text style={[styles.feedTitle, { color: ink }]} numberOfLines={1}>{G('feed_community_title')}</Text>
          <Text style={[styles.feedSub, { color: sub }]} numberOfLines={1}>{G('feed_community_sub')}</Text>
        </View>
      </>
    );
  } else {
    body = (
      <>
        {icon('git-branch')}
        <View style={styles.feedText}>
          <Text style={[styles.feedTitle, { color: ink }]} numberOfLines={1}>{G('feed_options_title')}</Text>
          <Text style={[styles.feedSub, { color: sub }]} numberOfLines={1}>{G('feed_options_sub')}</Text>
        </View>
      </>
    );
  }
  return (
    <Animated.View
      entering={FadeInDown.springify().damping(16).stiffness(180)}
      exiting={FadeOut.duration(140)}
      layout={LinearTransition.springify().damping(18).stiffness(200)}
      style={[styles.feedRow, { backgroundColor: tokens.colors.background.cardSolid }]}
    >
      {body}
    </Animated.View>
  );
}

export function GoalFeed({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  // feed order follows the pick order (newest on top, like a real feed)
  const picked = [...selected].reverse().filter((v) => options.some((o) => o.value === v));
  return (
    <View>
      <View style={[styles.feedPanel, { backgroundColor: glassBg(tokens.colors.background.cardSolid) }]}>
        <GlassBackdrop radius={22} />
        <Text style={[styles.feedHeader, { color: tokens.colors.text.secondary }]}>{G('feed_header')}</Text>
        {picked.length === 0 ? (
          <Animated.View entering={FadeIn} exiting={FadeOut.duration(120)} style={[styles.feedEmpty, { borderColor: `${tokens.colors.text.primary}1F` }]}>
            <Text style={[styles.feedSub, { color: tokens.colors.text.secondary, textAlign: 'center' }]}>{G('feed_empty')}</Text>
          </Animated.View>
        ) : (
          picked.map((v) => <FeedItem key={v} value={v} />)
        )}
      </View>
      <View style={styles.pillWrap}>
        {options.map((o) => (
          <GlassPill
            key={o.value}
            label={o.label}
            icon={o.icon}
            selected={selected.includes(o.value)}
            onPress={() => {
              void HapticFeedback.selection();
              onToggle(o.value);
            }}
          />
        ))}
      </View>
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
  ltrBox: { direction: 'ltr' },
  ltrInline: { direction: 'ltr' },
  chartPanel: { borderRadius: 22, overflow: 'hidden', paddingTop: 16, paddingBottom: 8 },
  chartHead: { paddingHorizontal: 16, marginBottom: 6, minHeight: 44 },
  chartTitle: { fontSize: 20, lineHeight: 26, fontWeight: '600', textAlign: 'right', writingDirection: TEXT_DIR },
  chartSub: { fontSize: 13, lineHeight: 18, marginTop: 2, textAlign: 'right', writingDirection: TEXT_DIR },
  watchList: { gap: 8 },
  watchHeader: { fontSize: 13, lineHeight: 18, fontWeight: '500', paddingHorizontal: 4, textAlign: 'right', writingDirection: TEXT_DIR },
  watchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 64, paddingHorizontal: 14, borderRadius: 18, overflow: 'hidden' },
  watchCheck: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  watchName: { flex: 1 },
  watchSym: { fontSize: 16, lineHeight: 21, fontWeight: '600', textAlign: 'right', writingDirection: 'ltr' },
  watchLabel: { fontSize: 12.5, lineHeight: 17, textAlign: 'right', writingDirection: TEXT_DIR },
  watchChg: { width: 64, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'left' },
  feedPanel: { borderRadius: 22, overflow: 'hidden', padding: 12, gap: 8, minHeight: 236 },
  feedHeader: { fontSize: 13, lineHeight: 18, fontWeight: '500', paddingHorizontal: 4, textAlign: 'right', writingDirection: TEXT_DIR },
  feedEmpty: { flex: 1, minHeight: 180, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', padding: 16 },
  feedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10 },
  feedIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  feedText: { flex: 1, gap: 4 },
  feedTitle: { fontSize: 14, lineHeight: 19, fontWeight: '600', textAlign: 'right', writingDirection: TEXT_DIR },
  feedSub: { fontSize: 12.5, lineHeight: 17, textAlign: 'right', writingDirection: TEXT_DIR },
  feedBar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  feedBarFill: { width: '38%', height: '100%', borderRadius: 2 },
  node: { position: 'absolute', left: 0, top: 0, width: NODE, alignItems: 'center' },
  orbitLogo: { position: 'absolute', alignItems: 'center' },
  nodeLogoFill: { position: 'absolute', top: 0, left: 0, width: NODE, height: NODE, borderRadius: NODE / 2 },
  nodeLogoPicked: { borderWidth: 3, borderColor: SoftUI.brand },
  nodeHit: { alignItems: 'center', width: 80, marginHorizontal: -11 },
  nodeDisc: { width: 58, height: 58, borderRadius: 29, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  nodeLabel: { fontSize: 12, lineHeight: 16, marginTop: 4, fontWeight: '500', writingDirection: TEXT_DIR },
});
