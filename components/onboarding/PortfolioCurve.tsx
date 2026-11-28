import i18n from '../../lib/i18n';
import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useDesignTokens } from '../ui/DesignTokens';
import { APP_TYPE } from '../ui/appType';
import { TEXT_DIR } from '../../lib/i18n/language';
import { HapticFeedback } from '../../utils/hapticFeedback';

type Option = { label: string; value: string };

const CHART_H = 220;
const PAD_TOP = 24;
const KNOB = 26;
const SPRING = { damping: 20, stiffness: 200 };

/** A rising equity curve: 0 at the left, 1 at the right, steeper as it grows */
function curveY(t: number): number {
  'worklet';
  return Math.pow(t, 1.7);
}

/**
 * «How big is your portfolio?» as an equity curve you scrub with your finger, like a stock chart.
 * The area fills up to the finger, the dot rides the curve, and it snaps to the nearest range with a tick.
 * Drawn left→right in every language (charts read that way).
 */
export function PortfolioCurve({ options, value, onChange }: { options: Option[]; value: string; onChange: (v: string) => void }) {
  const { colors } = useDesignTokens();
  const accent = colors.text.accent;
  const n = options.length;
  const stopX = (i: number) => (i + 0.5) / n; // centre of each range
  const initial = Math.max(0, options.findIndex((o) => o.value === value));

  const [w, setW] = useState(0);
  const [active, setActive] = useState(value ? initial : -1);
  const t = useSharedValue(value ? stopX(initial) : 0);
  const lastIdx = useSharedValue(value ? initial : -1);
  const width = useSharedValue(0);

  useEffect(() => {
    width.value = w;
  }, [w, width]);

  const tick = (i: number) => {
    setActive(i);
    void HapticFeedback.selection();
  };
  const commit = (i: number) => onChange(options[i].value);

  const indexFor = (x: number) => {
    'worklet';
    return Math.min(n - 1, Math.max(0, Math.floor(x * n)));
  };

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      if (width.value <= 0) return;
      t.value = Math.min(1, Math.max(0, e.x / width.value));
    })
    .onUpdate((e) => {
      if (width.value <= 0) return;
      const x = Math.min(1, Math.max(0, e.x / width.value));
      t.value = x;
      const i = indexFor(x);
      if (i !== lastIdx.value) {
        lastIdx.value = i;
        runOnJS(tick)(i);
      }
    })
    .onFinalize(() => {
      if (width.value <= 0) return;
      const i = indexFor(t.value);
      lastIdx.value = i;
      t.value = withSpring((i + 0.5) / n, SPRING);
      runOnJS(tick)(i);
      runOnJS(commit)(i);
    });

  const plotH = CHART_H - PAD_TOP;
  const fillStyle = useAnimatedStyle(() => ({ width: t.value * width.value }));
  const knobStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: t.value * width.value - KNOB / 2 },
      { translateY: PAD_TOP + plotH * (1 - curveY(t.value)) - KNOB / 2 },
    ],
    opacity: lastIdx.value < 0 ? 0.35 : 1,
  }));

  // Curve and area paths, sampled
  let line = '';
  let area = '';
  if (w > 0) {
    const pts: string[] = [];
    for (let k = 0; k <= 48; k++) {
      const x = k / 48;
      pts.push(`${(x * w).toFixed(1)},${(PAD_TOP + plotH * (1 - curveY(x))).toFixed(1)}`);
    }
    line = 'M' + pts.join(' L');
    area = `${line} L${w},${CHART_H} L0,${CHART_H} Z`;
  }

  const label = active >= 0 ? options[active].label : '—';

  return (
    <View style={styles.root}>
      <Text style={[styles.value, { color: active >= 0 ? colors.text.primary : colors.text.tertiary }]}>{label}</Text>
      <Text style={[styles.hint, { color: colors.text.tertiary }]}>{i18n.t('auto.components__onboarding__PortfolioCurve.hint')}</Text>

      <GestureDetector gesture={pan}>
        <View style={styles.chart} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
          {w > 0 ? (
            <>
              {/* The whole curve, faint */}
              <Svg width={w} height={CHART_H} style={StyleSheet.absoluteFill}>
                <Path d={area} fill={colors.border.divider} opacity={0.5} />
                <Path d={line} stroke={colors.text.tertiary} strokeWidth={2} fill="none" opacity={0.6} />
              </Svg>
              {/* Filled up to the finger */}
              <Animated.View style={[styles.fillClip, fillStyle]} pointerEvents="none">
                <Svg width={w} height={CHART_H}>
                  <Defs>
                    <LinearGradient id="pc" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={accent} stopOpacity={0.45} />
                      <Stop offset="1" stopColor={accent} stopOpacity={0.02} />
                    </LinearGradient>
                  </Defs>
                  <Path d={area} fill="url(#pc)" />
                  <Path d={line} stroke={accent} strokeWidth={3} fill="none" />
                </Svg>
              </Animated.View>
              {/* Range dividers */}
              {options.slice(1).map((o, i) => (
                <View
                  key={o.value}
                  pointerEvents="none"
                  style={[styles.divider, { left: ((i + 1) / n) * w, backgroundColor: colors.border.divider }]}
                />
              ))}
              <Animated.View pointerEvents="none" style={[styles.knob, { backgroundColor: accent, borderColor: colors.background.primary }, knobStyle]} />
            </>
          ) : null}
        </View>
      </GestureDetector>

      {/* Range labels under the chart, left→right like the axis */}
      <View style={styles.axis}>
        {options.map((o, i) => (
          <Text
            key={o.value}
            numberOfLines={2}
            style={[styles.axisLabel, { color: i === active ? accent : colors.text.tertiary, fontWeight: i === active ? '700' : '500' }]}
          >
            {o.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', marginTop: 8 },
  value: { fontSize: 34, lineHeight: 40, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'], writingDirection: TEXT_DIR },
  hint: { ...APP_TYPE.caption, textAlign: 'center', marginTop: 4, marginBottom: 16 },
  chart: { height: CHART_H, direction: 'ltr' },
  fillClip: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  divider: { position: 'absolute', top: PAD_TOP, bottom: 0, width: StyleSheet.hairlineWidth },
  knob: { position: 'absolute', left: 0, top: 0, width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 3 },
  axis: { flexDirection: 'row', direction: 'ltr', marginTop: 10 },
  axisLabel: { flex: 1, fontSize: 12, lineHeight: 16, textAlign: 'center' },
});
