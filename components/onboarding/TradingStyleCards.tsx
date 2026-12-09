/**
 * Trading style — a playful multi-select: a 2×2 grid of glass cards, each with its own little chart that tells the
 * style at a glance (day = fast zigzag, swing = waves, long term = a steady climb, options = a line that forks).
 * Picking a card turns it brand-green glass, the chart draws itself in, a check pops and the phone ticks.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import { GlassBackdrop, HAS_LIQUID_GLASS, glassBg, useGlassBrand } from '../ui/GlassBackdrop';
import { SoftUI } from '../ui/softUiPalette';
import { UI_CARD_RADIUS } from '../ui/appLayout';
import { TEXT_DIR } from '../../lib/i18n/language';
import { HapticFeedback } from '../../utils/hapticFeedback';

const AnimatedPath = Animated.createAnimatedComponent(Path);

type Chart = { d: string; len: number };
/** Chart per trading style, in a 100×48 box */
const STYLE_CHARTS: Record<string, Chart> = {
  day_trading: {
    d: 'M2 30 L8 18 L13 34 L18 14 L23 28 L28 10 L33 32 L38 16 L43 26 L48 8 L53 30 L58 18 L63 36 L68 12 L73 26 L78 14 L83 30 L88 10 L93 22 L98 16',
    len: 420,
  },
  swing: { d: 'M2 30 C14 6 26 6 38 28 C50 50 62 50 74 24 C82 8 90 6 98 14', len: 190 },
  long_term: { d: 'M2 42 C20 40 30 36 44 30 C58 24 66 22 76 16 C86 10 92 8 98 4', len: 120 },
  options: { d: 'M2 26 L40 26 M40 26 C56 26 64 12 98 8 M40 26 C56 26 64 40 98 44', len: 230 },
};

/** Chart per market — same card, the market's own shape */
const MARKET_CHARTS: Record<string, Chart> = {
  // a steady climb with pull-backs
  us_stocks: { d: 'M2 40 L14 34 L22 37 L34 28 L42 31 L54 22 L62 25 L74 16 L82 19 L98 8', len: 150 },
  // the option payoff «hockey stick»
  options: { d: 'M2 38 L52 38 L98 6', len: 110 },
  // calmer, range-y moves
  tase: { d: 'M2 30 C12 24 20 34 30 28 C40 22 48 32 58 26 C68 20 76 28 86 22 C92 19 96 20 98 18', len: 130 },
  // big spikes both ways
  crypto: { d: 'M2 34 L12 30 L18 8 L26 40 L34 20 L42 26 L50 4 L58 44 L66 18 L74 28 L82 10 L90 36 L98 14', len: 330 },
};

export type ChartSet = 'style' | 'market' | 'goal' | 'source';

type Option = { label: string; value: string; description?: string; icon?: React.ComponentProps<typeof Ionicons>['name'] };

function StyleCard({
  option,
  selected,
  onPress,
  chartSet,
}: {
  option: Option;
  selected: boolean;
  onPress: () => void;
  chartSet: ChartSet;
}) {
  const tokens = useDesignTokens();
  const green = useGlassBrand();
  const charts = chartSet === 'market' ? MARKET_CHARTS : STYLE_CHARTS;
  const chart = charts[option.value] ?? STYLE_CHARTS.swing;
  const scale = useSharedValue(1);
  const draw = useSharedValue(selected ? 1 : 0);
  const check = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    if (selected) {
      draw.value = 0;
      draw.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) });
      check.value = withSequence(withSpring(1.25, { damping: 8, stiffness: 260 }), withSpring(1, { damping: 12 }));
    } else {
      draw.value = withTiming(0, { duration: 180 });
      check.value = withTiming(0, { duration: 140 });
    }
  }, [selected, draw, check]);

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const greenStyle = useAnimatedStyle(() => ({ opacity: draw.value > 0 ? 1 : 0 }));
  // goal icon: a little jump + tilt when picked
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.18 * Math.sin(Math.PI * Math.min(1, draw.value)) }, { rotate: `${-10 * Math.sin(Math.PI * Math.min(1, draw.value))}deg` }],
  }));
  const checkStyle = useAnimatedStyle(() => ({ transform: [{ scale: check.value }], opacity: Math.min(1, check.value) }));
  // the white line draws in over the resting (grey) chart
  const drawProps = useAnimatedProps(() => ({ strokeDashoffset: chart.len * (1 - draw.value) }));

  const ink = selected ? '#FFFFFF' : tokens.colors.text.primary;
  const sub = selected ? 'rgba(255,255,255,0.8)' : tokens.colors.text.secondary;

  return (
    <Pressable
      style={styles.cell}
      onPressIn={() => {
        scale.value = withSpring(0.95, { damping: 14, stiffness: 320 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 12, stiffness: 260 });
      }}
      onPress={() => {
        void HapticFeedback.selection();
        onPress();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={option.label}
    >
      <Animated.View style={[styles.card, chartSet === 'source' && styles.cardCompact, { backgroundColor: glassBg(tokens.colors.background.cardSolid) }, cardStyle]}>
        <GlassBackdrop radius={UI_CARD_RADIUS} />
        {/* selected: brand-green glass */}
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: UI_CARD_RADIUS, overflow: 'hidden', backgroundColor: HAS_LIQUID_GLASS ? 'transparent' : SoftUI.brand }, greenStyle]}
        >
          <GlassBackdrop radius={UI_CARD_RADIUS} tint={green} />
        </Animated.View>

        <Animated.View style={[styles.check, chartSet === 'source' && styles.checkCompact, checkStyle]} pointerEvents="none">
          <Ionicons name="checkmark" size={14} color={SoftUI.brand} />
        </Animated.View>

        {chartSet === 'source' ? (
          // referral: a compact row — the source's icon pops when picked
          <View style={styles.sourceRow}>
            <Animated.View style={[styles.sourceIcon, { backgroundColor: selected ? 'rgba(255,255,255,0.18)' : tokens.colors.background.tertiary }, iconStyle]}>
              <Ionicons name={option.icon ?? 'ellipsis-horizontal'} size={20} color={ink} />
            </Animated.View>
            <Text style={[styles.label, styles.sourceLabel, { color: ink }]} numberOfLines={1}>
              {option.label}
            </Text>
          </View>
        ) : chartSet === 'goal' ? (
          // goals: a big icon that pops when picked (no chart)
          <Animated.View style={[styles.goalIcon, { backgroundColor: selected ? 'rgba(255,255,255,0.18)' : tokens.colors.background.tertiary }, iconStyle]}>
            <Ionicons name={option.icon ?? 'star-outline'} size={30} color={selected ? '#FFFFFF' : tokens.colors.text.primary} />
          </Animated.View>
        ) : (
        <Svg width="100%" height={56} viewBox="0 0 100 48" preserveAspectRatio="none" style={styles.chart}>
          {/* resting chart */}
          <Path d={chart.d} stroke={selected ? 'rgba(255,255,255,0.25)' : tokens.colors.text.secondary} strokeOpacity={selected ? 1 : 0.55} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {/* drawn-in line when picked */}
          <AnimatedPath
            d={chart.d}
            stroke="#FFFFFF"
            strokeWidth={2.6}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${chart.len} ${chart.len}`}
            animatedProps={drawProps}
          />
        </Svg>
        )}

        {chartSet === 'source' ? null : (
        <Text style={[styles.label, { color: ink }]} numberOfLines={1}>
          {option.label}
        </Text>
        )}
        {option.description ? (
          <Text style={[styles.desc, { color: sub }]} numberOfLines={1}>
            {option.description}
          </Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

export function TradingStyleCards({
  options,
  selected,
  onToggle,
  chartSet = 'style',
}: {
  options: Option[];
  selected: string[];
  onToggle: (value: string) => void;
  chartSet?: ChartSet;
}) {
  return (
    <View style={styles.grid}>
      {options.map((o) => (
        <StyleCard key={o.value} option={o} chartSet={chartSet} selected={selected.includes(o.value)} onPress={() => onToggle(o.value)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, marginTop: 8 },
  cell: { width: '50%', padding: 6 },
  card: {
    borderRadius: UI_CARD_RADIUS,
    overflow: 'hidden',
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 14,
    minHeight: 150,
  },
  cardCompact: { minHeight: 0, paddingVertical: 12, paddingEnd: 36 },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sourceIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  sourceLabel: { flex: 1, fontSize: 15 },
  chart: { marginBottom: 12 },
  goalIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 14, alignSelf: 'flex-end' },
  checkCompact: { top: '50%', marginTop: -11 },
  check: {
    position: 'absolute',
    top: 10,
    end: 10,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  label: { fontSize: 16, lineHeight: 21, fontWeight: '600', textAlign: 'right', writingDirection: TEXT_DIR },
  desc: { fontSize: 12.5, lineHeight: 17, marginTop: 2, textAlign: 'right', writingDirection: TEXT_DIR },
});
