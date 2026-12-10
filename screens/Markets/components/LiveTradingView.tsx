/**
 * A TradingView embed that stays live: the widget loads a snapshot, so every `refreshMs` a fresh copy loads hidden
 * behind the visible one and cross-fades in once it has had time to draw — no blank flash, no loading overlay.
 * Runs only while the screen is focused and the app is in the foreground.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';
import { MarketsTradingView } from './MarketsTradingView';

/** how long a fresh copy gets to fetch and draw before it's shown */
const DRAW_MS = 6000;

export function LiveTradingView({
  html,
  baseKey,
  refreshMs = 60_000,
}: {
  html: string;
  baseKey: string;
  refreshMs?: number;
}) {
  const focused = useIsFocused();
  // two layers: the one on show, and the one refreshing behind it
  const [gen, setGen] = useState({ a: 0, b: -1, front: 'a' as 'a' | 'b' });
  const showB = useSharedValue(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // a new map (tab / session) starts clean on layer A
  useEffect(() => {
    setGen({ a: 0, b: -1, front: 'a' });
    showB.value = 0;
  }, [baseKey, html, showB]);

  useEffect(() => {
    if (!focused) return;
    let active = AppState.currentState === 'active';
    const sub = AppState.addEventListener('change', (s) => (active = s === 'active'));
    const tick = setInterval(() => {
      if (!active) return;
      setGen((g) => {
        const back = g.front === 'a' ? 'b' : 'a';
        const next = { ...g, [back]: (g[back] < 0 ? 0 : g[back]) + 1 };
        timers.current.push(
          setTimeout(() => {
            showB.value = withTiming(back === 'b' ? 1 : 0, { duration: 350 });
            setGen((x) => ({ ...x, front: back }));
          }, DRAW_MS),
        );
        return next;
      });
    }, refreshMs);
    return () => {
      clearInterval(tick);
      sub.remove();
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [focused, refreshMs, showB]);

  const bStyle = useAnimatedStyle(() => ({ opacity: showB.value }));

  return (
    <View style={styles.fill}>
      <View style={StyleSheet.absoluteFill} pointerEvents={gen.front === 'a' ? 'auto' : 'none'}>
        <MarketsTradingView html={html} instanceKey={`${baseKey}-a${gen.a}`} flexFill />
      </View>
      {gen.b >= 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, bStyle]} pointerEvents={gen.front === 'b' ? 'auto' : 'none'}>
          <MarketsTradingView html={html} instanceKey={`${baseKey}-b${gen.b}`} flexFill />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
