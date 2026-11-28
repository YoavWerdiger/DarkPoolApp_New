import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useDesignTokens } from '../ui/DesignTokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Profile photo inside a progress ring — the ring is the member's road to the next rank, drawn in
 * the rank's metal. Used on the public profile and on edit profile, so the identity reads the same.
 * Without a rank the ring is a quiet hairline.
 */
export default function AvatarRankRing({
  uri,
  name,
  size = 112,
  progress,
  color,
}: {
  uri: string | null | undefined;
  name: string;
  size?: number;
  /** 0–1 toward the next rank; null = no rank */
  progress: number | null;
  color: string | null;
}) {
  const { colors } = useDesignTokens();
  const reduce = useReducedMotion();
  const stroke = 4;
  const gap = 6;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const photo = size - 2 * (stroke + gap);

  // The ring fills once on arrival — it says «this is how far they've come»
  const fill = useSharedValue(reduce ? progress ?? 0 : 0);
  useEffect(() => {
    if (progress == null) return;
    fill.value = reduce ? progress : withTiming(progress, { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [progress, reduce, fill]);
  const arcProps = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - fill.value) }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors.border.divider}
          strokeWidth={progress == null ? StyleSheet.hairlineWidth * 2 : stroke}
          fill="none"
        />
        {progress != null && color ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={arcProps}
            // Start at 12 o'clock
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      {uri ? (
        <Image source={{ uri }} style={{ width: photo, height: photo, borderRadius: photo / 2 }} />
      ) : (
        <View
          style={{
            width: photo,
            height: photo,
            borderRadius: photo / 2,
            backgroundColor: colors.background.cardSolid,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: colors.text.secondary, fontSize: photo * 0.38, fontWeight: '600' }}>{name.charAt(0) || '?'}</Text>
        </View>
      )}
    </View>
  );
}
