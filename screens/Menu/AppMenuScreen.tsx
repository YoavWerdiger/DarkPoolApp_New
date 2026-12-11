/**
 * «עוד» — the sheet opened from the detached round button in the tab bar.
 * Profile card on top, the tools that aren't tabs as a 3×2 grid of tiles (big icon in a circle + name, like a
 * control center — fast to scan). A native form sheet sized to its content, on the app canvas.
 */
import React, { useRef, useCallback, useMemo, useState } from 'react';
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import i18n from '../../lib/i18n';
import { dirIcon, UI_DIR } from '../../lib/i18n/direction';
import { rootNavigationRef } from '../../navigation/rootNavigationRef';
import { formatActiveSince } from '../../navigation/MainTabs';
import { useAuth } from '../../context/AuthContext';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { GlassBackdrop, glassBg, glassTintFor } from '../../components/ui/GlassBackdrop';
import { appPhysicalRightText } from '../../components/ui/appType';
import { UserNameRow, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import { HapticFeedback } from '../../utils/hapticFeedback';
import BottomSheet, { BOTTOM_SHEET_EDGE_HANDLE_HEIGHT } from '../../components/ui/BottomSheet/BottomSheet';
import { useTheme } from '../../context/ThemeContext';

const LOGO_DARK = require('../../assets/branding/darkpool-logo-full-dark.png');
const LOGO_LIGHT = require('../../assets/branding/darkpool-logo-full-light.png');

type Tool = {
  route: string;
  /** nested screen of a stack route */
  screen?: string;
  label: string;
  icon: string;
  feather?: boolean;
};

const TOOLS: Tool[] = [
  { route: 'Watchlist', label: i18n.t('drawer.watchlist'), icon: 'list-outline' },
  { route: 'NewsCalendar', label: i18n.t('drawer.calendar'), icon: 'calendar-outline' },
  { route: 'NewsEarnings', label: i18n.t('drawer.earnings'), icon: 'notifications-outline' },
  { route: 'Courses', screen: 'CoursesScreen', label: i18n.t('drawer.courses'), icon: 'school-outline' },
  { route: 'MarketsHeatmap', label: i18n.t('drawer.heatmap'), icon: 'map-outline' },
  { route: 'Tweets', label: i18n.t('drawer.tweets'), icon: 'twitter', feather: true },
];

const TILE_CIRCLE = 60;
/** Gap between sheet sections, also above / below the content */
const SHEET_GAP = 24;

export default function AppMenuScreen() {
  const navigation = useNavigation();
  const tokens = useDesignTokens();
  const isDark = useTheme().isDarkMode;
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  const displayName =
    user?.display_name || user?.full_name || user?.email?.split('@')?.[0] || i18n.t('common.user');
  const activeSince = useMemo(() => formatActiveSince(user?.created_at), [user?.created_at]);

  // Our own sheet (edge to edge, like News) — the native iOS 26 sheet floats inset from the screen edges.
  // The route is a transparent modal; the sheet slides down, then the route pops.
  const [open, setOpen] = useState(true);
  const [menuH, setMenuH] = useState<number | null>(null);
  // once only — two closes (pan + a row) meant two goBacks and a half-popped transparent route (frozen screen)
  const closingRef = useRef(false);
  const closeThen = useCallback(
    (after?: () => void) => {
      if (closingRef.current) return;
      closingRef.current = true;
      setOpen(false);
      setTimeout(() => {
        if (navigation.isFocused() && navigation.canGoBack()) navigation.goBack();
        if (after) requestAnimationFrame(after);
      }, 260);
    },
    [navigation],
  );

  /** Close the sheet, then open the destination from the root stack */
  const go = useCallback(
    (name: string, params?: object) => {
      void HapticFeedback.navigate();
      closeThen(() => {
        if (!rootNavigationRef.isReady()) return;
        (rootNavigationRef.navigate as (n: string, p?: object) => void)(name, params);
      });
    },
    [closeThen],
  );

  const menuBody = (
    <View
      style={[
        styles.root,
        // Under the logo: the sheet runs to the screen edge — just clear of the home indicator / system navigation
        { paddingBottom: Math.max(insets.bottom, 12) + 8 },
      ]}
    >
      <TouchableOpacity
        onPress={() => go('Profile', { screen: 'ProfileMain' })}
        style={[styles.profileCard, { backgroundColor: glassBg(tokens.colors.background.cardSolid), overflow: 'hidden' }]}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={i18n.t('drawer.menuProfile')}
      >
        {/* glass in the card's own colour — same material as the tool tiles */}
        <GlassBackdrop interactive radius={20} tint={glassTintFor(tokens.colors.background.cardSolid)} />
        {user?.profile_picture ? (
          <Image pointerEvents="none" source={{ uri: user.profile_picture }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View pointerEvents="none" style={[styles.avatar, styles.avatarPlaceholder]}>
            <Ionicons pointerEvents="none" name="person" size={22} color={tokens.colors.text.secondary} />
          </View>
        )}
        <View pointerEvents="none" style={styles.profileInfo}>
          <UserNameRow userId={user?.id} size={badgeSizeForLineHeight(22)}>
            <Text pointerEvents="none" style={styles.profileName} numberOfLines={1}>
              {displayName}
            </Text>
          </UserNameRow>
          <Text pointerEvents="none" style={styles.profileMeta} numberOfLines={1}>
            {activeSince}
          </Text>
        </View>
        <Ionicons pointerEvents="none" name={dirIcon('chevron-back')} size={20} color={tokens.colors.text.tertiary} />
      </TouchableOpacity>

      <View style={styles.grid}>
        {TOOLS.map((t) => (
          <TouchableOpacity
            key={t.route}
            onPress={() => go(t.route, t.screen ? { screen: t.screen } : undefined)}
            style={styles.tile}
        activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t.label}
          >
            <View style={[styles.tileCircle, { backgroundColor: glassBg(tokens.colors.background.cardSolid), overflow: 'hidden' }]}>
              <GlassBackdrop interactive tint={glassTintFor(tokens.colors.background.cardSolid)} />
              {t.feather ? (
                <Feather name={t.icon as never} size={24} color={tokens.colors.text.primary} />
              ) : (
                <Ionicons pointerEvents="none" name={t.icon as never} size={26} color={tokens.colors.text.primary} />
              )}
            </View>
            <Text pointerEvents="none" style={styles.tileLabel} numberOfLines={2}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* the brand signs off the sheet — white tagline on dark, black on light */}
      <Image
        source={isDark ? LOGO_DARK : LOGO_LIGHT}
        style={styles.brandLogo}
        contentFit="contain"
        accessibilityLabel="DarkPool"
      />
    </View>
  );

  return (
    <>
    {/* measured off-screen first: the sheet opens at exactly the menu's height (no clipped logo) */}
    {menuH == null ? (
      <View pointerEvents="none" style={styles.measure} onLayout={(e) => setMenuH(Math.ceil(e.nativeEvent.layout.height))}>
        {menuBody}
      </View>
    ) : null}
    <BottomSheet
      isOpen={open && menuH != null}
      snapPoints={[Math.min(0.92, ((menuH ?? 0) + BOTTOM_SHEET_EDGE_HANDLE_HEIGHT) / Dimensions.get('window').height)]}
      onClose={() => closeThen()}
      useModal={false}
      fitContent
      enablePanDownToClose
      showHandle
      edgeToEdge
      showBrandBackground={false}
      showBrandWatermark={false}
      contentPaddingBottom={0}
      backgroundColor={tokens.colors.background.primary}
    >
      {menuBody}
    </BottomSheet>
    </>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    measure: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
    root: {
      direction: UI_DIR,
      width: '100%',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 8,
      gap: SHEET_GAP,
    },
    profileCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      borderRadius: 20,
      backgroundColor: tokens.colors.background.cardSolid,
    },
    avatar: { width: 48, height: 48, borderRadius: 24 },
    avatarPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: tokens.colors.background.tertiary,
    },
    profileInfo: { flex: 1, minWidth: 0, gap: 2 },
    profileName: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '600',
      color: tokens.colors.text.primary,
      ...appPhysicalRightText,
    },
    profileMeta: {
      fontSize: 13,
      lineHeight: 18,
      color: tokens.colors.text.secondary,
      ...appPhysicalRightText,
    },
    brandLogo: {
      alignSelf: 'center',
      width: '62%',
      aspectRatio: 1306 / 571,
      marginTop: 4,
      marginBottom: 0,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: 20,
    },
    tile: {
      width: '33.333%',
      alignItems: 'center',
      gap: 8,
    },
    tileCircle: {
      width: TILE_CIRCLE,
      height: TILE_CIRCLE,
      borderRadius: TILE_CIRCLE / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: tokens.colors.background.cardSolid,
    },
    tileLabel: {
      fontSize: 13,
      lineHeight: 17,
      fontWeight: '500',
      color: tokens.colors.text.primary,
      textAlign: 'center',
    },
  });
}
