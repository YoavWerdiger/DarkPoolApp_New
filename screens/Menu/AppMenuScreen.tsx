/**
 * «עוד» — the sheet opened from the detached round button in the tab bar.
 * Profile card on top, the tools that aren't tabs as a 3×2 grid of tiles (big icon in a circle + name, like a
 * control center — fast to scan), and settings / support as a quiet row at the bottom.
 * Presented as a native form sheet sized to its content.
 */
import React, { useCallback, useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
import { UserNameRow, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import { HapticFeedback } from '../../utils/hapticFeedback';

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

export default function AppMenuScreen() {
  const navigation = useNavigation();
  const tokens = useDesignTokens();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  const displayName =
    user?.display_name || user?.full_name || user?.email?.split('@')?.[0] || i18n.t('common.user');
  const activeSince = useMemo(() => formatActiveSince(user?.created_at), [user?.created_at]);

  /** Close the sheet, then open the destination from the root stack */
  const go = useCallback(
    (name: string, params?: object) => {
      void HapticFeedback.selection();
      if (navigation.canGoBack()) navigation.goBack();
      requestAnimationFrame(() => {
        if (!rootNavigationRef.isReady()) return;
        (rootNavigationRef.navigate as (n: string, p?: object) => void)(name, params);
      });
    },
    [navigation],
  );

  return (
    <View style={[styles.root, { paddingBottom: Math.max(insets.bottom, 16) }]}>
      <TouchableOpacity
        onPress={() => go('Profile', { screen: 'ProfileMain' })}
        style={styles.profileCard}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={i18n.t('drawer.menuProfile')}
      >
        {user?.profile_picture ? (
          <Image source={{ uri: user.profile_picture }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <Ionicons name="person" size={22} color={tokens.colors.text.secondary} />
          </View>
        )}
        <View style={styles.profileInfo}>
          <UserNameRow userId={user?.id} size={badgeSizeForLineHeight(22)}>
            <Text style={styles.profileName} numberOfLines={1}>
              {displayName}
            </Text>
          </UserNameRow>
          <Text style={styles.profileMeta} numberOfLines={1}>
            {activeSince}
          </Text>
        </View>
        <Ionicons name={dirIcon('chevron-back')} size={20} color={tokens.colors.text.tertiary} />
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
            <View style={styles.tileCircle}>
              {t.feather ? (
                <Feather name={t.icon as never} size={24} color={tokens.colors.text.primary} />
              ) : (
                <Ionicons name={t.icon as never} size={26} color={tokens.colors.text.primary} />
              )}
            </View>
            <Text style={styles.tileLabel} numberOfLines={2}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.footer}>
        <TouchableOpacity
          onPress={() => go('Profile', { screen: 'Settings' })}
          style={styles.footerBtn}
        activeOpacity={0.7}
          accessibilityRole="button"
        >
          <Ionicons name="settings-outline" size={18} color={tokens.colors.text.secondary} />
          <Text style={styles.footerLabel}>{i18n.t('drawer.menuSettings')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => go('Profile', { screen: 'ContactSupport' })}
          style={styles.footerBtn}
        activeOpacity={0.7}
          accessibilityRole="button"
        >
          <Ionicons name="help-circle-outline" size={18} color={tokens.colors.text.secondary} />
          <Text style={styles.footerLabel}>{i18n.t('drawer.menuSupport')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    root: {
      direction: UI_DIR,
      backgroundColor: tokens.colors.background.primary,
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 28,
      gap: 24,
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
      textAlign: 'right',
    },
    profileMeta: {
      fontSize: 13,
      lineHeight: 18,
      color: tokens.colors.text.secondary,
      textAlign: 'right',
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
    footer: {
      flexDirection: 'row',
      gap: 10,
    },
    footerBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 46,
      borderRadius: 23,
      backgroundColor: tokens.colors.background.cardSolid,
    },
    footerLabel: {
      fontSize: 15,
      fontWeight: '500',
      color: tokens.colors.text.secondary,
    },
  });
}
