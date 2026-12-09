/**
 * Registration — one small interaction per question instead of a list of cards:
 *  • trading style  → floating bubbles: tap one and it swells into green glass (multi)
 *  • markets        → build a portfolio: each market you tap becomes a slice of the donut (multi)
 *  • goal           → a target: each goal you tap lands as a dart on the board (multi)
 *  • how you heard  → an orbit of sources around the DarkPool mark: tap one and a line draws it in (single)
 * Layout is forced LTR (geometry is symmetric); the text keeps the language's direction.
 */
import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import { GlassBackdrop, glassBg, useGlassBrand } from '../ui/GlassBackdrop';
import { SoftUI } from '../ui/softUiPalette';
import { TEXT_DIR } from '../../lib/i18n/language';
import { HapticFeedback } from '../../utils/hapticFeedback';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
export type PickerOption = { label: string; value: string; icon?: IconName };
type MultiProps = { options: PickerOption[]; selected: string[]; onToggle: (v: string) => void };

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedLine = Animated.createAnimatedComponent(Line);
const SPRING = { damping: 13, stiffness: 180, mass: 0.8 };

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

// ─────────────────────────────── trading style: bubbles ───────────────────────────────

/** Mini chart per style (100×40 box) — the bubble's own little line */
const STYLE_LINES: Record<string, string> = {
  day_trading: 'M4 24 L14 12 L22 28 L30 8 L38 26 L46 10 L54 30 L62 14 L70 24 L78 6 L86 22 L96 12',
  swing: 'M4 26 C18 4 30 4 44 24 C58 44 70 44 84 20 C90 10 94 8 96 10',
  long_term: 'M4 34 C24 32 36 28 50 22 C64 16 76 12 96 4',
  options: 'M4 20 L40 20 M40 20 C56 20 66 8 96 6 M40 20 C56 20 66 32 96 34',
};
/** Bubble centres, as a fraction of the area (a loose cluster, not a grid) */
const BUBBLE_SPOTS = [
  { x: 0.3, y: 0.27 },
  { x: 0.72, y: 0.22 },
  { x: 0.7, y: 0.71 },
  { x: 0.29, y: 0.76 },
];

function Bubble({ option, selected, onPress, cx, cy, base, phase }: {
  option: PickerOption;
  selected: boolean;
  onPress: () => void;
  cx: number;
  cy: number;
  base: number;
  phase: number;
}) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const size = useSharedValue(base);
  const float = useSharedValue(0);
  const press = useSharedValue(1);

  useEffect(() => {
    size.value = withSpring(selected ? base * 1.2 : base, { damping: 10, stiffness: 150, mass: 0.9 });
  }, [selected, base, size]);
  useEffect(() => {
    // a slow drift so the cluster feels alive (≈ 3.6s per cycle, a few px)
    float.value = withDelay(phase * 450, withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [float, phase]);

  const style = useAnimatedStyle(() => ({
    width: size.value,
    height: size.value,
    borderRadius: size.value / 2,
    transform: [
      { translateX: cx - size.value / 2 },
      { translateY: cy - size.value / 2 + (float.value - 0.5) * 8 },
      { scale: press.value },
    ],
  }));

  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  return (
    <Animated.View style={[styles.bubble, { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }, style]}>
      <Pressable
        style={styles.bubbleHit}
        onPressIn={() => (press.value = withSpring(0.93, { damping: 15, stiffness: 400 }))}
        onPressOut={() => (press.value = withSpring(1, SPRING))}
        onPress={onPress}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={option.label}
      >
        <GlassBackdrop interactive radius={999} tint={selected ? green : undefined} />
        <Svg pointerEvents="none" width="52%" height={22} viewBox="0 0 100 40" preserveAspectRatio="none">
          <Path
            d={STYLE_LINES[option.value] ?? STYLE_LINES.swing}
            stroke={selected ? '#FFFFFF' : tokens.colors.text.secondary}
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <Text pointerEvents="none" style={[styles.bubbleText, { color: ink }]} numberOfLines={2}>
          {option.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function StyleBubbles({ options, selected, onToggle }: MultiProps) {
  const [w, onLayout] = useWidth();
  const h = Math.round(w * 0.95);
  const base = Math.round(w * 0.34);
  return (
    <View style={[styles.ltr, { height: h || 320 }]} onLayout={onLayout}>
      {w > 0
        ? options.slice(0, BUBBLE_SPOTS.length).map((o, i) => (
            <Bubble
              key={o.value}
              option={o}
              selected={selected.includes(o.value)}
              onPress={() => {
                void HapticFeedback.selection();
                onToggle(o.value);
              }}
              cx={BUBBLE_SPOTS[i].x * w}
              cy={BUBBLE_SPOTS[i].y * h}
              base={base}
              phase={i}
            />
          ))
        : null}
    </View>
  );
}

// ─────────────────────────────── markets: portfolio donut ───────────────────────────────

/** One accent: the brand green in steps, a slice per market */
const SLICE_ALPHA = ['FF', 'BF', '8C', '5E'];

function Slice({ weights, index, r, color, sw }: { weights: SharedValue<number>[]; index: number; r: number; color: string; sw: number }) {
  const c = 2 * Math.PI * r;
  const props = useAnimatedProps(() => {
    const total = weights.reduce((s, x) => s + x.value, 0);
    if (total < 0.001) return { strokeDasharray: [0, c], strokeDashoffset: 0 };
    const before = weights.slice(0, index).reduce((s, x) => s + x.value, 0);
    const gap = total - weights[index].value > 0.001 ? 4 : 0; // a hairline between slices
    const len = Math.max(0, (weights[index].value / total) * c - gap);
    return { strokeDasharray: [len, c], strokeDashoffset: -(before / total) * c };
  });
  return (
    <AnimatedCircle
      cx={0}
      cy={0}
      r={r}
      stroke={color}
      strokeWidth={sw}
      fill="none"
      animatedProps={props}
    />
  );
}

export function MarketDonut({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const opts = options.slice(0, 4);
  const w0 = useSharedValue(0);
  const w1 = useSharedValue(0);
  const w2 = useSharedValue(0);
  const w3 = useSharedValue(0);
  const weights = [w0, w1, w2, w3];
  const pop = useSharedValue(1);
  const count = opts.filter((o) => selected.includes(o.value)).length;

  useEffect(() => {
    opts.forEach((o, i) => {
      weights[i].value = withSpring(selected.includes(o.value) ? 1 : 0, { damping: 16, stiffness: 140 });
    });
    pop.value = withSequence(withTiming(1.08, { duration: 110 }), withSpring(1, SPRING));
  }, [selected.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const D = 220;
  const SW = 30;
  const R = (D - SW) / 2;
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  return (
    <View style={styles.center}>
      <Animated.View style={[{ width: D, height: D }, popStyle]}>
        <Svg width={D} height={D} viewBox={`${-D / 2} ${-D / 2} ${D} ${D}`} style={{ transform: [{ rotate: '-90deg' }] }}>
          {/* empty portfolio — a quiet ring */}
          <Circle cx={0} cy={0} r={R} stroke={tokens.colors.text.primary} strokeOpacity={0.08} strokeWidth={SW} fill="none" />
          {opts.map((o, i) => (
            <Slice key={o.value} weights={weights} index={i} r={R} sw={SW} color={`${SoftUI.brand}${SLICE_ALPHA[i]}`} />
          ))}
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
          <Text style={[styles.donutNum, { color: tokens.colors.text.primary }]}>{count}</Text>
          <Text style={[styles.donutSub, { color: tokens.colors.text.secondary }]}>
            {count === 0 ? '—' : opts.filter((o) => selected.includes(o.value)).map((o) => o.label).join(' · ')}
          </Text>
        </View>
      </Animated.View>
      <View style={styles.pillWrap}>
        {opts.map((o, i) => {
          const on = selected.includes(o.value);
          return (
            <GlassPill
              key={o.value}
              label={o.label}
              icon={o.icon}
              selected={on}
              dot={on ? `${'#FFFFFF'}${SLICE_ALPHA[i]}` : undefined}
              onPress={() => {
                void HapticFeedback.selection();
                onToggle(o.value);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

// ─────────────────────────────── goal: target ───────────────────────────────

/** Where each goal's dart lands (angle in deg, distance as a fraction of the board radius) */
const DART_SPOTS = [
  { a: -50, d: 0.32 },
  { a: 40, d: 0.5 },
  { a: 150, d: 0.4 },
  { a: 235, d: 0.58 },
];

function Dart({ selected, x, y, icon }: { selected: boolean; x: number; y: number; icon?: IconName }) {
  const t = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    if (selected) {
      t.value = 0;
      t.value = withSpring(1, { damping: 12, stiffness: 170 });
      const id = setTimeout(() => void HapticFeedback.impactLight(), 230); // the «thunk» as it lands
      return () => clearTimeout(id);
    }
    t.value = withTiming(0, { duration: 160 });
  }, [selected, t]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, t.value * 2),
    transform: [
      { translateX: x - 17 },
      { translateY: y - 17 + (1 - t.value) * 140 },
      { scale: 0.6 + 0.4 * t.value },
    ],
  }));
  return (
    <Animated.View style={[styles.dart, style]} pointerEvents="none">
      <Ionicons name={icon ?? 'checkmark'} size={16} color={SoftUI.brand} />
    </Animated.View>
  );
}

export function GoalTarget({ options, selected, onToggle }: MultiProps) {
  const tokens = useDesignTokens();
  const D = 230;
  const R = D / 2;
  const ring = tokens.colors.text.primary;
  return (
    <View style={styles.center}>
      <View style={[styles.ltr, { width: D, height: D }]}>
        <Svg width={D} height={D}>
          <Circle cx={R} cy={R} r={R - 1} fill={ring} fillOpacity={0.04} stroke={ring} strokeOpacity={0.1} />
          <Circle cx={R} cy={R} r={R * 0.72} fill={ring} fillOpacity={0.04} stroke={ring} strokeOpacity={0.1} />
          <Circle cx={R} cy={R} r={R * 0.44} fill={ring} fillOpacity={0.05} stroke={ring} strokeOpacity={0.12} />
          <Circle cx={R} cy={R} r={R * 0.16} fill={SoftUI.brand} />
        </Svg>
        {options.slice(0, DART_SPOTS.length).map((o, i) => {
          const s = DART_SPOTS[i];
          const rad = (s.a * Math.PI) / 180;
          return (
            <Dart
              key={o.value}
              icon={o.icon}
              selected={selected.includes(o.value)}
              x={R + Math.cos(rad) * R * s.d}
              y={R + Math.sin(rad) * R * s.d}
            />
          );
        })}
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

const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');

function OrbitNode({ option, selected, x, y, onPress }: { option: PickerOption; selected: boolean; x: number; y: number; onPress: () => void }) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = selected ? withSequence(withSpring(1.22, { damping: 8, stiffness: 260 }), withSpring(1.12, SPRING)) : withSpring(1, SPRING);
  }, [selected, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x - 29 }, { translateY: y - 29 }, { scale: s.value }] }));
  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  return (
    <Animated.View style={[styles.node, style]}>
      <Pressable
        onPress={onPress}
        style={styles.nodeHit}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={option.label}
      >
        <View style={[styles.nodeDisc, { backgroundColor: selected ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }]}>
          <GlassBackdrop interactive radius={999} tint={selected ? green : undefined} />
          <Ionicons pointerEvents="none" name={option.icon ?? 'ellipsis-horizontal'} size={22} color={ink} />
        </View>
        <Text pointerEvents="none" style={[styles.nodeLabel, { color: selected ? tokens.colors.text.primary : tokens.colors.text.secondary }]} numberOfLines={1}>
          {option.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function ReferralOrbit({ options, selected, onPick }: { options: PickerOption[]; selected: string; onPick: (v: string) => void }) {
  const tokens = useDesignTokens();
  const [w, onLayout] = useWidth();
  const H = Math.min(w, 340);
  const R = H / 2 - 40;
  const cx = w / 2;
  const cy = H / 2;
  const idx = options.findIndex((o) => o.value === selected);
  const pos = (i: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / options.length;
    return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R };
  };
  // the line from the source into the mark draws itself in
  const draw = useSharedValue(0);
  useEffect(() => {
    draw.value = 0;
    if (idx >= 0) draw.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
  }, [idx, draw]);
  const target = idx >= 0 ? pos(idx) : { x: cx, y: cy };
  const len = Math.hypot(target.x - cx, target.y - cy);
  const lineProps = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - draw.value) }));
  const glow = useSharedValue(1);
  useEffect(() => {
    if (idx >= 0) glow.value = withDelay(380, withSequence(withSpring(1.12, { damping: 8, stiffness: 260 }), withSpring(1, SPRING)));
  }, [idx, glow]);
  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: glow.value }] }));

  return (
    <View style={[styles.ltr, { height: H || 320 }]} onLayout={onLayout}>
      {w > 0 ? (
        <>
          <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
            <Circle cx={cx} cy={cy} r={R} stroke={tokens.colors.text.primary} strokeOpacity={0.08} strokeDasharray="2 6" fill="none" />
            {idx >= 0 ? (
              <AnimatedLine
                x1={target.x}
                y1={target.y}
                x2={cx}
                y2={cy}
                stroke={SoftUI.brand}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray={`${len} ${len}`}
                animatedProps={lineProps}
              />
            ) : null}
          </Svg>
          <Animated.View style={[styles.mark, { left: cx - 38, top: cy - 38, backgroundColor: glassBg(tokens.colors.background.cardSolid) }, markStyle]}>
            <GlassBackdrop radius={999} />
            <Image source={MARK} style={styles.markImg} resizeMode="contain" />
          </Animated.View>
          {options.map((o, i) => {
            const p = pos(i);
            return (
              <OrbitNode
                key={o.value}
                option={o}
                selected={o.value === selected}
                x={p.x}
                y={p.y}
                onPress={() => {
                  void HapticFeedback.selection();
                  onPick(o.value);
                }}
              />
            );
          })}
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
  bubble: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  bubbleHit: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, gap: 8 },
  bubbleText: { fontSize: 15, lineHeight: 19, fontWeight: '600', textAlign: 'center', writingDirection: TEXT_DIR },
  donutNum: { fontSize: 40, lineHeight: 44, fontWeight: '600', fontVariant: ['tabular-nums'] },
  donutSub: { fontSize: 12, lineHeight: 16, marginTop: 2, maxWidth: 130, textAlign: 'center', writingDirection: TEXT_DIR },
  dart: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  node: { position: 'absolute', left: 0, top: 0, width: 58, alignItems: 'center' },
  nodeHit: { alignItems: 'center', width: 80, marginHorizontal: -11 },
  nodeDisc: { width: 58, height: 58, borderRadius: 29, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  nodeLabel: { fontSize: 12, lineHeight: 16, marginTop: 4, fontWeight: '500', writingDirection: TEXT_DIR },
  mark: { position: 'absolute', width: 76, height: 76, borderRadius: 38, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  markImg: { width: 50, height: 50 },
});
