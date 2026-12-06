/**
 * Large title that collapses on scroll — like WhatsApp / Apple's apps (iOS «Large Title» + scroll-edge bar).
 *
 * - `LargeTitle` sits inside the scroll content (list header) and scrolls away with the stories / filters.
 * - `CollapsingTitleBar` is fixed on top: transparent while the large title shows; once the large title has
 *   scrolled under it, the bar turns to glass (iOS) / the app canvas (Android) with a small centered title.
 *   The page's buttons live in the bar, so they stay reachable while scrolling.
 *
 * Usage: an RN `Animated.Value` fed by the list's onScroll (native driver), the bar absolutely on top, and
 * `topSpacer` + `<LargeTitle>` as the first items of the list header.
 */
import React, { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesignTokens } from './DesignTokens';
import { useTheme } from '../../context/ThemeContext';
import { APP_LAYOUT } from './appLayout';
import { appPageTitleStyle } from './appType';
import { ROOT_DIR } from '../../lib/i18n/direction';
import { TEXT_DIR } from '../../lib/i18n/language';

/** Height of the button row (48pt round buttons) — the large title sits in this same row */
export const COLLAPSING_BAR_HEIGHT = 56;
/** Gap under the status bar — same as the other main pages' title row */
export const COLLAPSING_TOP_GAP = 24;
/** The large title row = the button row (title on the right, buttons on the left, like the other pages) */
export const LARGE_TITLE_HEIGHT = COLLAPSING_BAR_HEIGHT;
/** Once collapsed, the bar tucks up by this much (the gap isn't needed over a scrolled list) */
const COLLAPSE_LIFT = 16;

/** Space the list header leaves above the large title (it lines up with the bar's buttons) */
export function useCollapsingBarTop(): number {
  const insets = useSafeAreaInsets();
  return insets.top + COLLAPSING_TOP_GAP;
}

/** The large title row — title on the right, the page's buttons on the left, in one row (always aligned) */
export function LargeTitle({
  title,
  actions,
  brand,
}: {
  title: string;
  actions?: React.ReactNode;
  /** Shown in the button row (e.g. the DarkPool logo); the title then gets its own large row under it */
  brand?: React.ReactNode;
}) {
  const tokens = useDesignTokens();
  const titleText = (
    <Text
      // The optical nudge is for sitting next to the 48pt buttons — not on its own row under the logo
      style={[appPageTitleStyle, styles.largeText, brand ? styles.noNudge : null, { color: tokens.colors.text.primary }]}
      numberOfLines={1}
    >
      {title}
    </Text>
  );
  return (
    <View accessibilityRole="header" accessibilityLabel={title}>
      <View style={[styles.largeWrap, styles.largeRow]}>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
        {brand ? <View style={styles.brandSlot}>{brand}</View> : titleText}
      </View>
      {brand ? <View style={styles.titleUnderBrand}>{titleText}</View> : null}
    </View>
  );
}

/** Height of the title row under the brand row (when `brand` is set) */
export const TITLE_UNDER_BRAND_HEIGHT = 44;

export function CollapsingTitleBar({
  title,
  scrollY,
  actions,
  collapseAt = LARGE_TITLE_HEIGHT,
}: {
  title: string;
  scrollY: Animated.Value;
  /** Scroll offset where the large header is gone (default: one title row) */
  collapseAt?: number;
  /** Buttons on the left side of the bar (search, +…) */
  actions?: React.ReactNode;
}) {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  // The large title starts right under the bar; it's gone once scrolled by its own height
  const surface = scrollY.interpolate({
    inputRange: [collapseAt - 16, collapseAt + 4],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const smallTitle = scrollY.interpolate({
    inputRange: [collapseAt - 8, collapseAt + 8],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  // The buttons ride in the large-title row; the bar gets its own copy only once that row has scrolled away
  const [collapsed, setCollapsed] = useState(
    () => ((scrollY as unknown as { __getValue?: () => number }).__getValue?.() ?? 0) > collapseAt,
  );
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => {
      const next = value > collapseAt;
      setCollapsed((prev) => (prev === next ? prev : next));
    });
    return () => scrollY.removeListener(id);
  }, [scrollY]);
  const lift = scrollY.interpolate({
    inputRange: [0, collapseAt + 8],
    outputRange: [0, -COLLAPSE_LIFT],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.bar,
        {
          paddingTop: insets.top + COLLAPSING_TOP_GAP,
          height: insets.top + COLLAPSING_TOP_GAP + COLLAPSING_BAR_HEIGHT,
          transform: [{ translateY: lift }],
        },
      ]}
    >
      {/* Surface: glass on iOS, the app canvas on Android (real blur is heavy and looks muddy there) */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: surface }]}>
        {Platform.OS === 'ios' ? (
          <>
            {/* A thin blur tinted with the page canvas — not the system's bright white chrome */}
            <BlurView tint={isDarkMode ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'} intensity={60} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: tokens.colors.background.primary, opacity: 0.72 }]} />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tokens.colors.background.primary }]} />
        )}
        <View style={[styles.hairline, { backgroundColor: tokens.colors.border.divider }]} />
      </Animated.View>

      <View pointerEvents="box-none" style={styles.row}>
        {collapsed ? (
          <Animated.View style={[styles.actions, { opacity: surface }]}>{actions}</Animated.View>
        ) : null}
        <Animated.Text
          pointerEvents="none"
          numberOfLines={1}
          style={[styles.smallTitle, { color: tokens.colors.text.primary, opacity: smallTitle }]}
        >
          {title}
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  hairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  row: {
    direction: ROOT_DIR,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: APP_LAYOUT.stackGapSmall,
    zIndex: 2,
  },
  smallTitle: {
    position: 'absolute',
    left: 80,
    right: 80,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    writingDirection: TEXT_DIR,
  },
  largeWrap: {
    direction: ROOT_DIR,
    height: LARGE_TITLE_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
  },
  largeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: APP_LAYOUT.stackGapSmall,
  },
  noNudge: { transform: [] },
  titleUnderBrand: {
    direction: ROOT_DIR,
    height: TITLE_UNDER_BRAND_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
  },
  brandSlot: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  largeText: {
    flex: 1,
    // Hebrew glyphs sit high in the 38pt line box — nudge to the buttons' optical center
    transform: [{ translateY: 9 }],
    textAlign: 'right',
    writingDirection: TEXT_DIR,
  },
});
