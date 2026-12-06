/**
 * Android tab bar — the same floating capsule as the iOS 26 glass bar (the Material bottom navigation looked
 * foreign next to the rest of the app): a rounded cardSolid pill above the content, every tab labeled in the
 * app font, and the selected tab sitting on a soft capsule with a filled icon.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useDesignTokens } from '../components/ui/DesignTokens';
import { HapticFeedback } from '../utils/hapticFeedback';

export type AndroidTabIcon = keyof typeof Ionicons.glyphMap;

/** Visible height of the capsule (without the gap under it) */
export const ANDROID_TAB_BAR_HEIGHT = 64;

export function AndroidTabBar({
  state,
  descriptors,
  navigation,
  icons,
  onMore,
  moreLabel,
}: BottomTabBarProps & { icons: Record<string, AndroidTabIcon>; onMore: () => void; moreLabel: string }) {
  const tokens = useDesignTokens();
  const insets = useSafeAreaInsets();
  const focused = descriptors[state.routes[state.index].key];
  // Inside a system (chat room, portfolio, trade…) the bar hides, like on iOS
  if ((focused.options.tabBarStyle as { display?: string } | undefined)?.display === 'none') return null;

  return (
    <View
      style={[
        styles.wrap,
        { paddingBottom: Math.max(insets.bottom, 8) + 4, backgroundColor: tokens.colors.background.primary },
      ]}
    >
      <View style={styles.row}>
      {/* «עוד» — a separate round button on the left, like the detached glass tab on iOS */}
      <Pressable
        onPress={() => {
          void HapticFeedback.selection();
          onMore();
        }}
        style={[styles.more, { backgroundColor: tokens.colors.background.cardSolid }]}
        accessibilityRole="button"
        accessibilityLabel={moreLabel}
        android_ripple={{ color: tokens.colors.background.tertiary, borderless: true, radius: ANDROID_TAB_BAR_HEIGHT / 2 }}
      >
        <Ionicons name="grid-outline" size={24} color={tokens.colors.text.primary} />
      </Pressable>
      <View style={[styles.pill, { backgroundColor: tokens.colors.background.cardSolid }]}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const { options } = descriptors[route.key];
          const label = typeof options.title === 'string' ? options.title : route.name;
          const outline = icons[route.name] ?? 'ellipse-outline';
          const icon = (isFocused ? outline.replace(/-outline$/, '') : outline) as AndroidTabIcon;
          const color = isFocused ? tokens.colors.text.primary : tokens.colors.text.secondary;
          return (
            <Pressable
              key={route.key}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (event.defaultPrevented) return;
                void HapticFeedback.selection();
                if (!isFocused) navigation.navigate(route.name, route.params);
              }}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              style={styles.item}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={label}
              android_ripple={{ color: tokens.colors.background.tertiary, borderless: true, radius: 36 }}
            >
              <View
                style={[styles.itemInner, isFocused && { backgroundColor: tokens.colors.background.tertiary }]}
              >
                <Ionicons name={icon} size={24} color={color} />
                <Text style={[styles.label, { color }]} numberOfLines={1}>
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  row: {
    // The navigator already lists the tabs in reading order; lay them out physically left→right
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  more: {
    width: ANDROID_TAB_BAR_HEIGHT,
    height: ANDROID_TAB_BAR_HEIGHT,
    borderRadius: ANDROID_TAB_BAR_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
  },
  pill: {
    flex: 1,
    direction: 'ltr',
    flexDirection: 'row',
    height: ANDROID_TAB_BAR_HEIGHT,
    borderRadius: ANDROID_TAB_BAR_HEIGHT / 2,
    paddingHorizontal: 4,
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
  },
  item: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInner: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    marginHorizontal: 2,
    height: ANDROID_TAB_BAR_HEIGHT - 10,
    borderRadius: (ANDROID_TAB_BAR_HEIGHT - 10) / 2,
    gap: 2,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
});
