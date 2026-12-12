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
import React, { useCallback, useEffect, useRef, useState } from 'react';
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
/** space under the bar's buttons, so they sit centred between the status bar and the bar's edge (like WhatsApp) */
const COLLAPSED_BOTTOM_PAD = 8;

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
  /** Shown instead of the title text (e.g. the DarkPool logo) — `title` stays the accessibility label */
  brand?: React.ReactNode;
}) {
  const tokens = useDesignTokens();
  return (
    <View style={[styles.largeWrap, styles.largeRow]} accessibilityRole="header" accessibilityLabel={title}>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
      {brand ? (
        <>
          {/* keeps the buttons where they sit with a title */}
          <View style={{ flex: 1 }} />
          {/* the logo is centred on the screen, not in the space the buttons leave */}
          <View style={styles.brandSlot} pointerEvents="none">
            {brand}
          </View>
        </>
      ) : (
        <Text
          style={[appPageTitleStyle, styles.largeText, { color: tokens.colors.text.primary }]}
          numberOfLines={1}
        >
          {title}
        </Text>
      )}
    </View>
  );
}

export function CollapsingTitleBar({
  title,
  scrollY,
  actions,
}: {
  title: string;
  scrollY: Animated.Value;
  /** Buttons on the left side of the bar (search, +…) */
  actions?: React.ReactNode;
}) {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  // The large title starts right under the bar; it's gone once scrolled by its own height
  const surface = scrollY.interpolate({
    inputRange: [LARGE_TITLE_HEIGHT - 16, LARGE_TITLE_HEIGHT + 4],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const smallTitle = scrollY.interpolate({
    inputRange: [LARGE_TITLE_HEIGHT - 8, LARGE_TITLE_HEIGHT + 8],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  // The buttons ride in the large-title row; the bar gets its own copy only once that row has scrolled away
  const [collapsed, setCollapsed] = useState(
    () => ((scrollY as unknown as { __getValue?: () => number }).__getValue?.() ?? 0) > LARGE_TITLE_HEIGHT,
  );
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => {
      const next = value > LARGE_TITLE_HEIGHT;
      setCollapsed((prev) => (prev === next ? prev : next));
    });
    return () => scrollY.removeListener(id);
  }, [scrollY]);
  const lift = scrollY.interpolate({
    inputRange: [0, LARGE_TITLE_HEIGHT + 8],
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
          // room under the buttons too — collapsed they sat on the bottom edge (13 above, 5 below); now 13 / 13
          paddingBottom: COLLAPSED_BOTTOM_PAD,
          height: insets.top + COLLAPSING_TOP_GAP + COLLAPSING_BAR_HEIGHT + COLLAPSED_BOTTOM_PAD,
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
  brandSlot: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'center',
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

/**
 * The collapsing large title for any page (community pattern, shared): returns
 *  - `header`: the spacer + large title row — put it first inside the scroll content;
 *  - `bar`: the fixed top bar (small title + the actions once collapsed) — render it last, over the content;
 *  - `onScroll`: feed it to the list's onScroll (plain ScrollView / FlatList / FlashList — JS-driven value).
 * The page's SafeAreaView should not add the top inset (the spacer already does).
 */
export function useCollapsingPage(
  title: string,
  opts: { actions?: React.ReactNode; brand?: React.ReactNode; listener?: (e: any) => void } = {},
) {
  const top = useCollapsingBarTop();
  const scrollY = useRef(new Animated.Value(0)).current;
  const { listener } = opts;
  const onScroll = useCallback(
    (e: any) => {
      scrollY.setValue(e?.nativeEvent?.contentOffset?.y ?? 0);
      listener?.(e);
    },
    [scrollY, listener],
  );
  const header = (
    <View>
      <View style={{ height: top }} />
      <LargeTitle title={title} actions={opts.actions} brand={opts.brand} />
    </View>
  );
  const bar = <CollapsingTitleBar title={title} scrollY={scrollY} actions={opts.actions} />;
  return { header, bar, onScroll, scrollY };
}
