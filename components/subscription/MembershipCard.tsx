import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { TEXT_DIR } from '../../lib/i18n/language';
import { PREMIUM_GOLD } from '../ui/designTokensStatic';

const WORDMARK = require('../../assets/branding/darkpool-wordmark-green.png');
const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');
/** The wordmark's own green — the mark is tinted to match so the logo reads as one colour */
const WORDMARK_GREEN = '#00E654';

export type MembershipCardProps = {
  /** Premium gets the gold tier and frame; free stays neutral */
  premium: boolean;
  /** Big line: «Premium» or the free plan's name */
  tier: string;
  /** Plan · price */
  line?: string | null;
  /** Small line under it: renewal, payment method, savings */
  meta?: string | null;
  /** Top corner: status dot + label. Omit for a preview. */
  status?: { label: string; color: string } | null;
  /** Changing it replays a short fade on the text — e.g. when the period changes on the plans screen */
  contentKey?: string;
};

/**
 * The DarkPool membership card — dark in both themes, like a physical card, one gold accent.
 * Same object on «My subscription» and on the upgrade screen, so the plan you pick is the card you get.
 */
export default function MembershipCard({ premium, tier, line, meta, status, contentKey }: MembershipCardProps) {
  return (
    <LinearGradient
      colors={premium ? ['#1D2320', '#0C0E0D'] : ['#22262A', '#121417']}
      start={{ x: 1, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={[styles.card, { borderColor: premium ? `${PREMIUM_GOLD}55` : 'rgba(255,255,255,0.10)' }]}
    >
      <View style={styles.top}>
        {status ? (
          <View style={styles.status}>
            <View style={[styles.dot, { backgroundColor: status.color }]} />
            <Text style={styles.statusText}>{status.label}</Text>
          </View>
        ) : (
          <View />
        )}
        <View style={styles.brand} accessibilityLabel="DarkPool">
          <Image source={WORDMARK} style={styles.wordmark} contentFit="contain" />
          <Image source={MARK} style={styles.mark} contentFit="contain" tintColor={WORDMARK_GREEN} />
        </View>
      </View>

      <Animated.View key={contentKey} entering={contentKey ? FadeIn.duration(220) : undefined} style={styles.body}>
        <Text style={[styles.tier, { color: premium ? PREMIUM_GOLD : '#FFFFFF' }]} numberOfLines={1}>
          {tier}
        </Text>
        {line ? (
          <Text style={styles.line} numberOfLines={1}>
            {line}
          </Text>
        ) : null}
        {meta ? (
          <Text style={styles.meta} numberOfLines={2}>
            {meta}
          </Text>
        ) : null}
      </Animated.View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    width: '100%',
    aspectRatio: 1.7,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  // Wordmark keeps its own 637×64 proportions; bull & bear mark is 215×158
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wordmark: { height: 14, width: 14 * (637 / 64) },
  mark: { height: 28, width: 28 * (215 / 158) },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  statusText: { color: 'rgba(255,255,255,0.78)', fontSize: 13, lineHeight: 18, fontWeight: '500' },
  body: { alignItems: 'flex-end' },
  tier: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4, textAlign: 'right' },
  line: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500',
    marginTop: 2,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
    fontVariant: ['tabular-nums'],
  },
  meta: {
    color: 'rgba(255,255,255,0.56)',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 10,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
    fontVariant: ['tabular-nums'],
  },
});
