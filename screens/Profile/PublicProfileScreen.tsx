import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
/**
 * Tapping a member opens a short sheet over the current screen (not a page):
 * photo (in the rank ring when they have a rank), name and badges, rank and tenure, member since.
 * Others get the follow CTA with report / block side by side under it; your own sheet offers «עריכת פרופיל».
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import UIButton from '../../components/ui/UIButton';
import { SkeletonBox } from '../../components/ui/SkeletonLoader';
import { ChevronLeft } from '../../components/ui/icons';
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
import { legacyAlert } from '../../utils/appDialog';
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
  // Like the join-group sheet: the sheet is the page colour, and the stats card / buttons / rank sit on it in card colour (white in light)
  const fill = tokens.colors.background.cardSolid;
  const styles = useMemo(() => createStyles(tokens, fill), [tokens, fill]);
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

  const report = useCallback(async () => {
    void HapticFeedback.selection();
    await reportFlow({ targetType: 'user', targetId: userId, targetUserId: userId, targetName: name });
  }, [name, userId]);

  const toggleBlock = useCallback(async () => {
    void HapticFeedback.selection();
    await (isBlocked ? unblockFlow(userId) : blockFlow(userId, name));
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
        backgroundColor={tokens.colors.background.primary}
      >
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>

          {loading && !profile ? (
            // Same shape as the loaded sheet, so nothing jumps when the profile arrives
            <View style={styles.skeleton}>
              <SkeletonBox width={104} height={104} borderRadius={52} />
              <SkeletonBox width={160} height={22} borderRadius={11} style={{ marginTop: 22 }} />
              <SkeletonBox width="100%" height={88} borderRadius={24} style={{ marginTop: 20 }} />
              <SkeletonBox width="100%" height={56} borderRadius={28} style={{ marginTop: 24 }} />
            </View>
          ) : !profile ? (
            <View style={styles.skeleton}>
              <Text style={styles.meta}>{i18n.t(`${K}s13`)}</Text>
              <View style={styles.ctaCell}>
                <UIButton
                  title={i18n.t(`${K}cancel`)}
                  variant="secondary"
                  size="lg"
                  fullWidth
                  style={styles.modBtn}
                  onPress={() => closeThen()}
                />
              </View>
            </View>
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
              {/* The facts in one card, like the KPI cells elsewhere — number on top, what it counts under it */}
              <View style={styles.statsCard}>
                <View style={styles.statCell}>
                  <Text style={styles.statValue}>{stats.followerCount.toLocaleString(appLocale())}</Text>
                  <Text style={styles.statLabel}>{i18n.t(`${K}s14`)}</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statCell}>
                  <Text style={styles.statValue}>{stats.followingCount.toLocaleString(appLocale())}</Text>
                  <Text style={styles.statLabel}>{i18n.t(`${K}s15`)}</Text>
                </View>
                {profileSince ? (
                  <>
                    <View style={styles.statDivider} />
                    <View style={styles.statCell}>
                      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                        {profileSince}
                      </Text>
                      <Text style={styles.statLabel}>{i18n.t(`${K}lSince`)}</Text>
                    </View>
                  </>
                ) : null}
              </View>

              {/* Rank strip — the one piece of colour: the rank in its metal, tenure, and the road to the next */}
              {progress && metalColor ? (
                <TouchableOpacity
                  onPress={openRanks}
                  activeOpacity={0.8}
                  style={styles.rankStrip}
                  accessibilityRole="button"
                >
                  <View style={styles.rankStripTop}>
                    <View style={styles.rankName}>
                      <RankMarkIcon metal={progress.rank.metal} size={22} />
                      <Text style={[styles.rankNameText, { color: metalColor }]}>{RANK_NAMES[progress.rank.metal]}</Text>
                    </View>
                    <View style={styles.rankTenureRow}>
                      <Text style={styles.rankTenure}>{formatPaidTenure(badges?.paidDays ?? 0)}</Text>
                      {/* Says the card opens the ranks */}
                      <ChevronLeft size={18} color={tokens.colors.text.tertiary} strokeWidth={2} />
                    </View>
                  </View>
                  <View style={[styles.rankTrack, { backgroundColor: tokens.colors.border.divider }]}>
                    <View style={[styles.rankFill, { backgroundColor: metalColor, width: `${Math.round(progress.progress * 100)}%` }]} />
                  </View>
                  <Text style={styles.rankNext}>
                    {progress.next && progress.daysToNext != null
                      ? i18n.t(`${K}s22`, { v0: progress.daysToNext, v1: RANK_NAMES[progress.next.metal] })
                      : i18n.t(`${K}s23`)}
                  </Text>
                </TouchableOpacity>
              ) : null}

              {/* The one action, anchored at the bottom of the sheet like every CTA */}
              {!isSelf ? (
                <View style={styles.ctaCell}>
                  <UIButton
                    title={following ? i18n.t(`${K}s17`) : i18n.t(`${K}s18`)}
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={followBusy}
                    // Always the app's CTA — the label tells the state («מעקב» / «במעקב»)
                    style={styles.cta}
                    onPress={() => void toggleFollow()}
                  />
                </View>
              ) : null}
              {!isSelf && userId ? (
                // Report and block, side by side under the follow CTA
                <View style={styles.modRow}>
                  <View style={styles.modCell}>
                    <UIButton
                      title={i18n.t(`${K}report`)}
                      variant="secondary"
                      size="lg"
                      fullWidth
                      style={styles.modBtn}
                      onPress={() => void report()}
                    />
                  </View>
                  <View style={styles.modCell}>
                    <UIButton
                      title={isBlocked ? i18n.t(`${K}unblock`) : i18n.t(`${K}block`)}
                      variant="secondary"
                      size="lg"
                      fullWidth
                      style={styles.modBtn}
                      textStyle={isBlocked ? undefined : { color: tokens.colors.danger.main }}
                      onPress={() => void toggleBlock()}
                    />
                  </View>
                </View>
              ) : null}
              {isSelf ? (
                <View style={styles.ctaCell}>
                  <UIButton
                    title={i18n.t(`${K}s16`)}
                    variant="primary"
                    size="lg"
                    fullWidth
                    style={styles.cta}
                    onPress={() => closeThen(() => navigation.navigate('Profile'))}
                  />
                </View>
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

function createStyles(tokens: ReturnType<typeof useDesignTokens>, fill: string) {
  return StyleSheet.create({
    sheet: {
      alignItems: 'center',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 8,
    },
    skeleton: { alignSelf: 'stretch', alignItems: 'center' },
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
    ctaCell: { alignSelf: 'stretch', marginTop: 24 },
    cta: { borderRadius: 999 },
    statsCard: {
      flexDirection: 'row-reverse',
      alignSelf: 'stretch',
      alignItems: 'center',
      backgroundColor: fill,
      borderRadius: 24,
      paddingVertical: 16,
      marginTop: 20,
    },
    statCell: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: 8 },
    statValue: { ...APP_TYPE.cardMetricValueSecondary, color: tokens.colors.text.primary, fontVariant: ['tabular-nums'] },
    statLabel: { ...APP_TYPE.caption, color: tokens.colors.text.secondary },
    statDivider: { width: StyleSheet.hairlineWidth, height: 36, backgroundColor: tokens.colors.border.divider },
    // Report on the right, block on the left (reading order)
    modRow: { flexDirection: 'row-reverse', alignSelf: 'stretch', gap: 12, marginTop: 12 },
    // UIButton puts flex on its inner face, so each one gets its own flex:1 cell to share the row
    modCell: { flex: 1 },
    modBtn: { borderRadius: 999, backgroundColor: fill },
    rankStrip: { alignSelf: 'stretch', backgroundColor: fill, borderRadius: 24, padding: APP_LAYOUT.cardPadding, marginTop: 12, gap: 12 },
    rankStripTop: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
    rankName: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
    rankNameText: { ...APP_TYPE.cardTitle },
    rankTenureRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 2 },
    rankTenure: { ...APP_TYPE.cardBody, color: tokens.colors.text.secondary, fontVariant: ['tabular-nums'] },
    // Fills from the right, in reading direction
    rankTrack: { height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row-reverse' },
    rankFill: { height: '100%', borderRadius: 3 },
    rankNext: { ...APP_TYPE.caption, color: tokens.colors.text.secondary, textAlign: 'right', fontVariant: ['tabular-nums'] },
  });
}
