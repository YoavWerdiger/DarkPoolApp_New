/**
 * A form error in registration — the theme's glass card (like every other surface), not a red tinted box with a
 * border. Red lives only in the small icon; the message is regular text. Optional action (e.g. «reset password»)
 * sits inside the same card.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import { GlassBackdrop, glassBg } from '../ui/GlassBackdrop';
import { UI_CARD_RADIUS } from '../ui/appLayout';
import { TEXT_DIR } from '../../lib/i18n/language';
import { ROOT_DIR } from '../../lib/i18n/direction';

export function FormErrorNote({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const tokens = useDesignTokens();
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      style={[styles.card, { backgroundColor: glassBg(tokens.colors.background.cardSolid), marginBottom: tokens.spacing.lg }]}
      accessibilityRole="alert"
    >
      <GlassBackdrop radius={UI_CARD_RADIUS} />
      <View style={styles.row}>
        <Ionicons name="alert-circle" size={20} color={tokens.colors.status.danger} />
        <Text style={[styles.text, { color: tokens.colors.text.primary }]}>{message}</Text>
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="link" style={styles.action}>
          <Text style={[styles.actionText, { color: tokens.colors.text.primary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: UI_CARD_RADIUS, overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  row: { flexDirection: 'row', direction: ROOT_DIR, alignItems: 'center', gap: 10 },
  text: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '500', textAlign: 'right', writingDirection: TEXT_DIR },
  action: { direction: ROOT_DIR, paddingStart: 30 },
  actionText: { fontSize: 15, lineHeight: 20, fontWeight: '600', textDecorationLine: 'underline', textAlign: 'right', writingDirection: TEXT_DIR },
});
