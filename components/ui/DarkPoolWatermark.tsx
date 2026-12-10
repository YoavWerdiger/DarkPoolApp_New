/**
 * The DarkPool watermark — the bull & bear mark with the DARKPOOL textmark (candle through the K) under it, in the
 * theme's text colour at a whisper of opacity. Behind the insiders' chart and behind the chat's messages.
 */
import React, { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useDesignTokens } from './DesignTokens';
import { LIGHT_CANVAS } from './designTokensStatic';

const MARK = require('../../assets/badges/rank_mark.png');
const WORDMARK = require('../../assets/branding/darkpool-wordmark-candle.png');

export const DarkPoolWatermark = memo(function DarkPoolWatermark({
  height,
  style,
}: {
  /** the whole lock-up's height budget (the mark is ~2/3 of it) */
  height: number;
  style?: StyleProp<ViewStyle>;
}) {
  const tokens = useDesignTokens();
  const opacity = String(tokens.colors.background.primary) === LIGHT_CANVAS ? 0.045 : 0.055;
  const markH = height * 0.66;
  const width = markH * (686 / 512);
  return (
    <View pointerEvents="none" style={[styles.wrap, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={MARK} style={{ height: markH, aspectRatio: 686 / 512, opacity }} contentFit="contain" tintColor={tokens.colors.text.primary} />
      <Image
        source={WORDMARK}
        style={{ marginTop: height * 0.04, width, aspectRatio: 971 / 128, opacity }}
        contentFit="contain"
        tintColor={tokens.colors.text.primary}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
});
