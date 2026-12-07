/**
 * DarkPool logo — the green wordmark with the bull & bear mark at its right end, the membership card's assets.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

const WORDMARK = require('../../assets/branding/darkpool-wordmark-green.png');
const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');
/** The current wordmark (candle through the K), white on transparent — tinted at use */
const WORDMARK_CANDLE = require('../../assets/branding/darkpool-wordmark-candle.png');
/** The wordmark's own green — the mark is tinted to match so the logo reads as one colour */
const WORDMARK_GREEN = '#00E654';

/** `height` = the bull & bear mark's height; the wordmark scales with it (same ratio as the card: 14 / 28) */
export function DarkPoolBrandMark({ height = 40 }: { height?: number }) {
  const wordH = height / 2;
  return (
    <View style={styles.row} accessibilityLabel="DarkPool">
      <Image source={WORDMARK} style={{ height: wordH, width: wordH * (637 / 64) }} contentFit="contain" />
      <Image
        source={MARK}
        style={{ height, width: height * (215 / 158) }}
        contentFit="contain"
        tintColor={WORDMARK_GREEN}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Physical order like the membership card: the wordmark, then the bull & bear at the right end
  row: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', gap: 10 },
});

/**
 * The wordmark alone, tinted (e.g. the CTA colour: black in light, white in dark) — the community header.
 * `height` is the image height (the candle wick runs a little above and below the letters).
 */
export function DarkPoolWordmark({ height = 22, color }: { height?: number; color: string }) {
  return (
    <Image
      source={WORDMARK_CANDLE}
      style={{ height, width: height * (971 / 128) }}
      contentFit="contain"
      tintColor={color}
      accessibilityLabel="DarkPool"
    />
  );
}
