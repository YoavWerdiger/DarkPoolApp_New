/**
 * The one send button — every input that sends (chat, replies, comments, media caption, new post).
 *
 * iOS: green-tinted Liquid Glass (translucent tint, so it reads as glass), white icon.
 * Android / no glass: a solid brand-green disc, white icon.
 * Disabled (nothing to send): plain glass / neutral disc with a muted icon.
 */
import React from 'react';
import { SoftUI } from './softUiPalette';
import { useTheme } from '../../context/ThemeContext';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from './DesignTokens';
import { LiquidGlassView } from './liquidGlass';

const PURE_WHITE = '#FFFFFF';

export function SendButton({
  onPress,
  disabled = false,
  busy = false,
  size = 46,
  icon = 'arrow-up',
  iconSize,
  accessibilityLabel,
  style,
}: {
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  size?: number;
  icon?: keyof typeof Ionicons.glyphMap;
  iconSize?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const active = !disabled;
  // the same vivid brand green in both themes (the light theme's own green read as darker / duller)
  const green = SoftUI.brand;
  const radius = size / 2;
  const iconColor = active ? PURE_WHITE : tokens.colors.text.tertiary;
  const fill = LiquidGlassView ? 'transparent' : active ? green : tokens.colors.background.tertiary;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || busy}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      // flexShrink 0 — in a row with a long chip / input it was squeezed into a narrow pill
      style={[{ width: size, height: size, borderRadius: radius, flexShrink: 0 }, style]}
    >
      <View style={[styles.face, { borderRadius: radius, backgroundColor: fill }]}>
        {LiquidGlassView ? (
          <LiquidGlassView
            pointerEvents="none"
            glassEffectStyle="regular"
            // denser tint on a light canvas — 60% green washed out to pale mint there
            tintColor={active ? `${green}${isDarkMode ? '99' : 'E0'}` : undefined}
            style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          />
        ) : null}
        {busy ? (
          <ActivityIndicator size="small" color={PURE_WHITE} />
        ) : (
          <Ionicons name={icon} size={iconSize ?? Math.round(size * 0.48)} color={iconColor} />
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // alignSelf stretch — a caller style with alignItems:'center' shrank the glass to the icon's width
  face: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
