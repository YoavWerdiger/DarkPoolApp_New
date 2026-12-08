import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { TEXT_DIR } from '../../lib/i18n/language';
import { PREMIUM_GOLD } from '../ui/designTokensStatic';
import { GLASS_NEUTRAL_DARK, GlassBackdrop } from '../ui/GlassBackdrop';

/** The new candle wordmark (white on transparent, 971×128) — tinted near-black and stretched as the card's emboss */
const WORDMARK = require('../../assets/branding/darkpool-wordmark-candle.png');
const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');

export type MembershipCardProps = {
  /** Premium gets the gold tier; free stays neutral */
  premium: boolean;
  /** Big line: «Premium» or the free plan's name */
  tier: string;
  /** Plan · price */
  line?: string | null;
  /** Small line under it: renewal, payment method, savings */
  meta?: string | null;
  /** Status chip on the card. Omit for a preview. */
  status?: { label: string; color: string } | null;
  /** Changing it replays a short fade on the text — e.g. when the period changes on the plans screen */
  contentKey?: string;
};

/**
 * The DarkPool membership card — a bank-style card in both themes: the wordmark across the top as an
 * embossed texture, the member's plan at the bottom-left and the bull & bear where a card
 * network's logo would be. Laid out physically (like a real card), whatever the language.
 */
export default function MembershipCard({ premium, tier, line, meta, status, contentKey }: MembershipCardProps) {
  return (
    <View
      style={[styles.card, { borderColor: premium ? `${PREMIUM_GOLD}55` : 'rgba(255,255,255,0.10)' }]}
      accessibilityLabel={`DarkPool ${tier}`}
    >
      {/* the card's own colours (unchanged): deep green-black for Premium, graphite for free */}
      <LinearGradient
        colors={premium ? ['#1D2320', '#0C0E0D'] : ['#22262A', '#121417']}
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* the embossed wordmark — across the card's width, in its own proportions */}
      <Image source={WORDMARK} style={styles.emboss} contentFit="contain" tintColor="#FFFFFF" />

      {status ? (
        <View style={styles.chip}>
          {/* clear glass over the card (a soft fill where Liquid Glass isn't available) */}
          {/* the card is dark in both themes — so its chip takes the dark neutral glass */}
          <GlassBackdrop tint={GLASS_NEUTRAL_DARK} />
          <View style={[styles.dot, { backgroundColor: status.color }]} />
          <Text style={styles.chipText}>{status.label}</Text>
        </View>
      ) : null}

      <View style={styles.bottom}>
        <Animated.View key={contentKey} entering={contentKey ? FadeIn.duration(220) : undefined} style={styles.member}>
          <Text style={[styles.tier, { color: premium ? PREMIUM_GOLD : '#FFFFFF' }]} numberOfLines={1}>
            {tier}
          </Text>
          {line ? (
            <Text style={styles.line} numberOfLines={1}>
              {line}
            </Text>
          ) : null}
          {meta ? (
            <Text style={styles.meta} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </Animated.View>
        <Image
          source={MARK}
          style={styles.mark}
          contentFit="contain"
          tintColor={premium ? PREMIUM_GOLD : 'rgba(255,255,255,0.88)'}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    // physical layout, like a real card — not mirrored with the UI
    direction: 'ltr',
    alignSelf: 'stretch',
    width: '100%',
    aspectRatio: 1.586,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#121417',
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'flex-end',
  },
  emboss: {
    position: 'absolute',
    top: '9%',
    left: '6%',
    right: '6%',
    aspectRatio: 962 / 125,
    // a light relief on the dark card — present, never louder than the plan
    opacity: 0.11,
  },
  chip: {
    position: 'absolute',
    top: '14%',
    right: '4.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  chipText: { color: '#FFFFFF', fontSize: 14, lineHeight: 18, fontWeight: '700', writingDirection: TEXT_DIR },
  bottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 16,
    gap: 12,
  },
  member: { flex: 1, alignItems: 'flex-start' },
  tier: { fontSize: 24, lineHeight: 28, fontWeight: '800', letterSpacing: -0.2 },
  line: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'left',
    writingDirection: TEXT_DIR,
    fontVariant: ['tabular-nums'],
  },
  meta: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
    textAlign: 'left',
    writingDirection: TEXT_DIR,
    fontVariant: ['tabular-nums'],
  },
  // where VISA sits on a bank card
  mark: { height: 32, width: 32 * (215 / 158) },
});
