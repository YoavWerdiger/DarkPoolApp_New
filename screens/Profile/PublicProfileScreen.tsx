import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
/**
 * Tapping a member opens a short sheet over the current screen (not a page):
 * photo (in the rank ring when they have a rank), name and badges, rank and tenure, member since.
 * Report / block live behind ⋯ for other people; your own sheet offers «עריכת פרופיל».
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import UIButton from '../../components/ui/UIButton';
import { UserBadges, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import { RankMarkIcon } from '../../components/ui/badges/RankMarkIcon';
import { RankSheet } from '../../components/ui/badges/RankSheet';
import AvatarRankRing from '../../components/profile/AvatarRankRing';
import { formatPaidTenure, rankColor, rankProgress, type RankMetal } from '../../components/ui/badges/userRank';
import { useUserBadges } from '../../hooks/useUserBadges';
import { fetchPublicUserProfile, type PublicUserProfile } from '../../services/userFollowService';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { showAppDialog } from '../../utils/appDialog';
import { blockFlow, reportFlow, unblockFlow } from '../../components/moderation/contentActions';
import { useBlockedUsers } from '../../hooks/useBlockedUsers';
import { MoreHorizontal } from '../../components/ui/icons';

const K = 'auto.screens__Profile__PublicProfileScreen.';

/** שמות הדרגות — לפי צבע המתכת (העליונה בירוק המותג) */
const RANK_NAMES: Record<RankMetal, string> = {
  gray: i18n.t(`${K}s1`),
  silver: i18n.t(`${K}s2`),
  gold: i18n.t(`${K}s3`),
  platinum: i18n.t(`${K}s4`),
  sapphire: i18n.t(`${K}s5`),
  diamond: i18n.t(`${K}s6`),
  brand: 'DarkPool',
};

function formatMemberSince(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return i18n.t(`${K}s7`, { v0: d.toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' }) });
}

/** Sheet close animation length — the transparent route pops after it */
const CLOSE_MS = 220;

export default function PublicProfileScreen({ route, navigation }: any) {
  const userId: string = route?.params?.userId ?? '';
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const isSelf = !!user && user.id === userId;
  const blockedUsers = useBlockedUsers();
  const isBlocked = !isSelf && blockedUsers.has(userId);

  const [open, setOpen] = useState(true);
  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [rankOpen, setRankOpen] = useState(false);

  const badges = useUserBadges(userId);
  const progress = badges?.paidDays != null ? rankProgress(badges.paidDays) : null;
  const metalColor = progress
    ? rankColor(progress.rank.metal, isDarkMode, {
        grayToken: tokens.colors.text.tertiary,
        brandGreen: tokens.colors.primary.main,
      })
    : null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    void fetchPublicUserProfile(userId)
      .then((p) => {
        if (!cancelled) setProfile(p);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // The sheet slides down first, then the transparent route pops (optionally to somewhere else)
  const closeThen = useCallback(
    (after?: () => void) => {
      setOpen(false);
      setTimeout(() => {
        if (navigation.canGoBack()) navigation.goBack();
        after?.();
      }, CLOSE_MS);
    },
    [navigation],
  );

  const name = profile?.displayName ?? '';
  const memberSince = formatMemberSince(profile?.memberSince ?? null);

  const openMoreMenu = useCallback(async () => {
    void HapticFeedback.selection();
    const choice = await showAppDialog({
      title: name || i18n.t(`${K}more`),
      buttons: [
        { text: i18n.t(`${K}report`) },
        isBlocked ? { text: i18n.t(`${K}unblock`) } : { text: i18n.t(`${K}block`), style: 'destructive' as const },
        { text: i18n.t(`${K}cancel`), style: 'cancel' as const },
      ],
    });
    if (choice === 0) await reportFlow({ targetType: 'user', targetId: userId, targetUserId: userId, targetName: name });
    else if (choice === 1) await (isBlocked ? unblockFlow(userId) : blockFlow(userId, name));
  }, [isBlocked, name, userId]);

  const openRanks = () => {
    void HapticFeedback.selection();
    setRankOpen(true);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <BottomSheet
        isOpen={open}
        onClose={() => closeThen()}
        fitContent
        showHandle
        enablePanDownToClose
        useModal={false}
        edgeToEdge
        showBrandBackground={false}
      >
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          {!isSelf && userId ? (
            <TouchableOpacity
              onPress={() => void openMoreMenu()}
              style={[styles.moreBtn, { backgroundColor: tokens.colors.background.cardSolid }]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={i18n.t(`${K}more`)}
            >
              <MoreHorizontal size={18} color={tokens.colors.text.primary} strokeWidth={2} />
            </TouchableOpacity>
          ) : null}

          {loading && !profile ? (
            <View style={styles.loading}>
              <ActivityIndicator color={tokens.colors.text.secondary} />
            </View>
          ) : !profile ? (
            <Text style={styles.meta}>{i18n.t(`${K}s13`)}</Text>
          ) : (
            <>
              <Pressable
                disabled={!progress}
                onPress={openRanks}
                accessibilityRole={progress ? 'button' : 'image'}
                accessibilityLabel={progress ? i18n.t(`${K}s19`, { v0: RANK_NAMES[progress.rank.metal] }) : name}
              >
                {progress && metalColor ? (
                  <AvatarRankRing uri={profile.avatarUrl} name={name} size={104} progress={progress.progress} color={metalColor} />
                ) : profile.avatarUrl ? (
                  <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback]}>
                    <Text style={styles.avatarInitial}>{name.charAt(0) || '?'}</Text>
                  </View>
                )}
              </Pressable>

              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <UserBadges userId={userId} size={badgeSizeForLineHeight(APP_TYPE.screenTitle.lineHeight)} />
              </View>
              {memberSince ? <Text style={styles.meta}>{memberSince}</Text> : null}

              {progress && metalColor ? (
                <Pressable
                  onPress={openRanks}
                  style={[styles.rankChip, { backgroundColor: tokens.colors.background.cardSolid }]}
                  accessibilityRole="button"
                >
                  <RankMarkIcon metal={progress.rank.metal} size={16} />
                  <Text style={[styles.rankText, { color: metalColor }]} numberOfLines={1}>
                    {RANK_NAMES[progress.rank.metal]}
                  </Text>
                  <Text style={styles.rankMeta} numberOfLines={1}>
                    {formatPaidTenure(badges?.paidDays ?? 0)}
                  </Text>
                </Pressable>
              ) : null}
              {progress?.next && progress.daysToNext != null ? (
                <Text style={styles.hint}>
                  {i18n.t(`${K}s22`, { v0: progress.daysToNext, v1: RANK_NAMES[progress.next.metal] })}
                </Text>
              ) : null}

              {isSelf ? (
                <UIButton
                  title={i18n.t(`${K}s16`)}
                  variant="primary"
                  size="lg"
                  fullWidth
                  style={styles.cta}
                  onPress={() => closeThen(() => navigation.navigate('Profile'))}
                />
              ) : null}
            </>
          )}
        </View>
      </BottomSheet>

      {badges?.paidDays != null ? (
        <RankSheet visible={rankOpen} onClose={() => setRankOpen(false)} paidDays={badges.paidDays} />
      ) : null}
    </View>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    sheet: {
      alignItems: 'center',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 8,
    },
    moreBtn: {
      position: 'absolute',
      top: 0,
      left: APP_LAYOUT.screenPaddingHorizontal,
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2,
    },
    loading: { height: 180, alignItems: 'center', justifyContent: 'center' },
    avatar: { width: 104, height: 104, borderRadius: 52 },
    avatarFallback: {
      backgroundColor: tokens.colors.background.cardSolid,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: { fontSize: 38, fontWeight: '600', color: tokens.colors.text.secondary },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, maxWidth: '100%' },
    name: { ...APP_TYPE.screenTitle, color: tokens.colors.text.primary, flexShrink: 1, textAlign: 'center' },
    meta: { ...APP_TYPE.cardSubtitle, color: tokens.colors.text.secondary, marginTop: 4, textAlign: 'center' },
    rankChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 32,
      paddingHorizontal: 14,
      borderRadius: 16,
      marginTop: 16,
    },
    rankText: { ...APP_TYPE.caption, fontWeight: '600' },
    rankMeta: { ...APP_TYPE.caption, color: tokens.colors.text.secondary, fontVariant: ['tabular-nums'] },
    hint: {
      ...APP_TYPE.caption,
      color: tokens.colors.text.tertiary,
      marginTop: 8,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    cta: { marginTop: 24, borderRadius: 999 },
  });
}
