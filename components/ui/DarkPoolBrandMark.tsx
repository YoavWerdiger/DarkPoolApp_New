/**
 * DarkPool logo — the green wordmark (right) with the bull & bear mark (left), the membership card's assets.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

const WORDMARK = require('../../assets/branding/darkpool-wordmark-green.png');
const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');
/** The wordmark's own green — the mark is tinted to match so the logo reads as one colour */
const WORDMARK_GREEN = '#00E654';

/** `height` = the bull & bear mark's height; the wordmark scales with it (same ratio as the card: 14 / 28) */
export function DarkPoolBrandMark({ height = 40 }: { height?: number }) {
  const wordH = height / 2;
  return (
    <View style={styles.row} accessibilityLabel="DarkPool">
      <Image
        source={MARK}
        style={{ height, width: height * (215 / 158) }}
        contentFit="contain"
        tintColor={WORDMARK_GREEN}
      />
      <Image source={WORDMARK} style={{ height: wordH, width: wordH * (637 / 64) }} contentFit="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  // Physical order: the bull & bear on the left, the wordmark on the right (reading edge)
  row: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', gap: 10 },
});
