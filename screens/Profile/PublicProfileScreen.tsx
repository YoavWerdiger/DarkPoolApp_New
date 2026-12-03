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
import {
  fetchPublicUserProfile,
  fetchUserFollowStats,
  followUser,
  isFollowingUser,
  unfollowUser,
  type PublicUserProfile,
} from '../../services/userFollowService';
import { showAppDialog, legacyAlert } from '../../utils/appDialog';
import { MoreHorizontal } from '../../components/ui/icons';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { blockFlow, reportFlow, unblockFlow } from '../../components/moderation/contentActions';
import { useBlockedUsers } from '../../hooks/useBlockedUsers';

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
  const [stats, setStats] = useState({ followerCount: 0, followingCount: 0 });
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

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
    void Promise.all([
      fetchPublicUserProfile(userId),
      fetchUserFollowStats(userId).catch(() => ({ followerCount: 0, followingCount: 0 })),
      isSelf ? Promise.resolve(false) : isFollowingUser(userId).catch(() => false),
    ])
      .then(([p, st, f]) => {
        if (cancelled) return;
        setProfile(p);
        setStats(st);
        setFollowing(f);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, isSelf]);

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
  const profileSince = (() => {
    const iso = profile?.memberSince;
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });
  })();

  const toggleFollow = useCallback(async () => {
    if (followBusy || isSelf) return;
    const next = !following;
    void HapticFeedback.selection();
    setFollowBusy(true);
    setFollowing(next);
    setStats((st) => ({ ...st, followerCount: Math.max(0, st.followerCount + (next ? 1 : -1)) }));
    try {
      if (next) await followUser(userId);
      else await unfollowUser(userId);
    } catch {
      setFollowing(!next);
      setStats((st) => ({ ...st, followerCount: Math.max(0, st.followerCount + (next ? -1 : 1)) }));
      legacyAlert(i18n.t(`${K}s10`), i18n.t(`${K}s11`));
    } finally {
      setFollowBusy(false);
    }
  }, [followBusy, following, isSelf, userId]);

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
            // Report / block stay one tap away, out of the way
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
              {/* Followers · following, then the one action — Follow as the app's CTA */}
              <Text style={styles.meta}>
                {`${stats.followerCount.toLocaleString(appLocale())} ${i18n.t(`${K}s14`)} · ${stats.followingCount.toLocaleString(appLocale())} ${i18n.t(`${K}s15`)}`}
              </Text>
              {!isSelf ? (
                <UIButton
                  title={following ? i18n.t(`${K}s17`) : i18n.t(`${K}s18`)}
                  variant={following ? 'secondary' : 'primary'}
                  size="lg"
                  fullWidth
                  loading={followBusy}
                  style={following ? { ...styles.cta, backgroundColor: tokens.colors.background.cardSolid } : styles.cta}
                  onPress={() => void toggleFollow()}
                />
              ) : null}

              {/* Facts as a tidy card: rank, tenure, next rank, member since — label on one side, value on the other */}
              <View style={[styles.infoCard, { backgroundColor: tokens.colors.background.cardSolid }]}>
                <InfoRow label={i18n.t(`${K}lRank`)} styles={styles} onPress={progress ? openRanks : undefined}>
                  {progress && metalColor ? (
                    <View style={styles.rankValue}>
                      <RankMarkIcon metal={progress.rank.metal} size={16} />
                      <Text style={[styles.infoValue, { color: metalColor }]}>{RANK_NAMES[progress.rank.metal]}</Text>
                    </View>
                  ) : (
                    <Text style={[styles.infoValue, styles.infoMuted]}>{i18n.t(`${K}none`)}</Text>
                  )}
                </InfoRow>
                <View style={styles.infoDivider} />
                <InfoRow label={i18n.t(`${K}lTenure`)} styles={styles}>
                  <Text style={[styles.infoValue, !progress && styles.infoMuted]}>
                    {progress ? formatPaidTenure(badges?.paidDays ?? 0) : i18n.t(`${K}none`)}
                  </Text>
                </InfoRow>
                {progress ? (
                  <>
                    <View style={styles.infoDivider} />
                    <InfoRow label={i18n.t(`${K}lNext`)} styles={styles}>
                      <Text style={styles.infoValue}>
                        {progress.next && progress.daysToNext != null
                          ? i18n.t(`${K}nextIn`, { v0: progress.daysToNext, v1: RANK_NAMES[progress.next.metal] })
                          : i18n.t(`${K}top`)}
                      </Text>
                    </InfoRow>
                  </>
                ) : null}
                {profileSince ? (
                  <>
                    <View style={styles.infoDivider} />
                    <InfoRow label={i18n.t(`${K}lSince`)} styles={styles}>
                      <Text style={styles.infoValue}>{profileSince}</Text>
                    </InfoRow>
                  </>
                ) : null}
              </View>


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

function InfoRow({
  label,
  children,
  onPress,
  styles,
}: {
  label: string;
  children: React.ReactNode;
  onPress?: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  const body = (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <View style={styles.infoValueWrap}>{children}</View>
    </View>
  );
  return onPress ? (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button">
      {body}
    </TouchableOpacity>
  ) : (
    body
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    sheet: {
      alignItems: 'center',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 8,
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
    cta: { marginTop: 16, borderRadius: 999 },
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
    infoCard: { alignSelf: 'stretch', borderRadius: 24, paddingHorizontal: APP_LAYOUT.cardPadding, marginTop: 20 },
    infoRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 52,
      gap: 12,
    },
    infoLabel: { ...APP_TYPE.cardBody, color: tokens.colors.text.secondary, textAlign: 'right' },
    infoValueWrap: { flexShrink: 1, alignItems: 'flex-start' },
    infoValue: { ...APP_TYPE.cardBody, fontWeight: '600', color: tokens.colors.text.primary, fontVariant: ['tabular-nums'] },
    infoMuted: { color: tokens.colors.text.tertiary, fontWeight: '400' },
    infoDivider: { height: StyleSheet.hairlineWidth, backgroundColor: tokens.colors.border.divider },
    rankValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  });
}
