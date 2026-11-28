import { UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
/**
 * פרופיל ציבורי של משתמש — מינימלי, לפי הטופו:
 * תמונה + שם + תגים, כרטיס «ותק» בולט (השור והדוב בצבע המתכת של הדרגה + התקדמות),
 * עוקבים / עוקב אחרי (לחיצה פותחת רשימה), כפתור מעקב, והציוצים האחרונים.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE, appPhysicalRightText, appSectionTitleStyle } from '../../components/ui/appType';
import { ChatSessionBackdrop } from '../../components/chat/ChatSessionBackdrop';
import { DayNavBlurButton, DAY_NAV_BUTTON_SIZE } from '../../components/ui/DayNavBlurButton';
import UICard from '../../components/ui/UICard';
import UIButton from '../../components/ui/UIButton';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import { UserBadges, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import { RankMarkIcon } from '../../components/ui/badges/RankMarkIcon';
import { RankSheet } from '../../components/ui/badges/RankSheet';
import {
  USER_RANK_LADDER,
  formatPaidTenure,
  rankColor,
  rankProgress,
  type RankMetal,
} from '../../components/ui/badges/userRank';
import { useUserBadges } from '../../hooks/useUserBadges';
import {
  fetchPublicUserProfile,
  fetchUserFollowList,
  fetchUserFollowStats,
  followUser,
  isFollowingUser,
  unfollowUser,
  type FollowListUser,
  type PublicUserProfile,
} from '../../services/userFollowService';
import { fetchCommunityPostsByUser, formatPostTime } from '../../services/tweetsService';
import type { CommunityPost } from '../../types/tweets.types';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { legacyAlert } from '../../utils/appDialog';
import { blockFlow, reportFlow, unblockFlow } from '../../components/moderation/contentActions';
import ErrorState from '../../components/ui/ErrorState';
import { useBlockedUsers } from '../../hooks/useBlockedUsers';

const AVATAR = 92;
const WORDMARK = require('../../assets/branding/darkpool-wordmark-green.png');
const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');
const WORDMARK_GREEN = '#00E654';

/** שמות הדרגות — לפי צבע המתכת (העליונה בירוק המותג) */
const RANK_NAMES: Record<RankMetal, string> = {
  gray: i18n.t('auto.screens__Profile__PublicProfileScreen.s1'),
  silver: i18n.t('auto.screens__Profile__PublicProfileScreen.s2'),
  gold: i18n.t('auto.screens__Profile__PublicProfileScreen.s3'),
  platinum: i18n.t('auto.screens__Profile__PublicProfileScreen.s4'),
  sapphire: i18n.t('auto.screens__Profile__PublicProfileScreen.s5'),
  diamond: i18n.t('auto.screens__Profile__PublicProfileScreen.s6'),
  brand: 'DarkPool',
};

function formatMemberSince(iso: string | null): string | null {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return i18n.t('auto.screens__Profile__PublicProfileScreen.s7', { v0: d.toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' }) });
  } catch {
    return null;
  }
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString('en-US');
}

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

  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [stats, setStats] = useState({ followerCount: 0, followingCount: 0 });
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [rankOpen, setRankOpen] = useState(false);
  const [listKind, setListKind] = useState<'followers' | 'following' | null>(null);
  const [listUsers, setListUsers] = useState<FollowListUser[]>([]);
  const [listLoading, setListLoading] = useState(false);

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
    setLoadError(false);
    void Promise.all([
      fetchPublicUserProfile(userId),
      fetchUserFollowStats(userId),
      isSelf ? Promise.resolve(false) : isFollowingUser(userId),
      fetchCommunityPostsByUser(userId, 20).catch(() => [] as CommunityPost[]),
    ]).then(([p, s, f, ps]) => {
      if (cancelled) return;
      setProfile(p);
      setStats(s);
      setFollowing(f);
      setPosts(ps);
      setLoading(false);
    }).catch(() => {
      // קודם: כשל ברשת השאיר ספינר לנצח — עכשיו שגיאה בתוך המסך עם «נסה שוב»
      if (cancelled) return;
      setLoadError(true);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, isSelf, reloadKey]);

  const toggleFollow = useCallback(async () => {
    if (!user) {
      legacyAlert(i18n.t('auto.screens__Profile__PublicProfileScreen.s8'), i18n.t('auto.screens__Profile__PublicProfileScreen.s9'));
      return;
    }
    if (followBusy || isSelf) return;
    const next = !following;
    void HapticFeedback.selection();
    setFollowBusy(true);
    setFollowing(next);
    setStats((s) => ({ ...s, followerCount: Math.max(0, s.followerCount + (next ? 1 : -1)) }));
    try {
      if (next) await followUser(userId);
      else await unfollowUser(userId);
    } catch {
      setFollowing(!next);
      setStats((s) => ({ ...s, followerCount: Math.max(0, s.followerCount + (next ? -1 : 1)) }));
      legacyAlert(i18n.t('auto.screens__Profile__PublicProfileScreen.s10'), i18n.t('auto.screens__Profile__PublicProfileScreen.s11'));
    } finally {
      setFollowBusy(false);
    }
  }, [followBusy, following, isSelf, user, userId]);

  const openList = useCallback(
    (kind: 'followers' | 'following') => {
      void HapticFeedback.selection();
      setListKind(kind);
      setListUsers([]);
      setListLoading(true);
      void fetchUserFollowList(userId, kind).then((rows) => {
        setListUsers(rows);
        setListLoading(false);
      });
    },
    [userId]
  );

  const openOther = useCallback(
    (otherId: string) => {
      setListKind(null);
      if (otherId === userId) return;
      // אחרי סגירת השיט — כדי שלא יישאר מעל המסך הבא
      setTimeout(() => navigation.push('PublicProfile', { userId: otherId }), 220);
    },
    [navigation, userId]
  );

  const name = profile?.displayName ?? '';
  const memberSince = formatMemberSince(profile?.memberSince ?? null);

  return (
    <View style={styles.root}>
      {/* אותו רקע כמו דפי הפרופיל (צ'אט); תת-עץ RTL — טקסט לימין דרך appPhysicalRightText */}
      <ChatSessionBackdrop />
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 8) + 6 }]}>
        <DayNavBlurButton
          size={DAY_NAV_BUTTON_SIZE}
          onPress={() => {
            // רטט כמו בשאר כפתורי החזרה באפליקציה
            void HapticFeedback.selection();
            navigation.goBack();
          }}
          accessibilityLabel={i18n.t('auto.screens__Profile__PublicProfileScreen.s12')}
        >
          <Ionicons name={dirIcon('chevron-forward')} size={22} color={tokens.colors.text.primary} />
        </DayNavBlurButton>
      </View>

      {loading && !profile ? (
        <View style={styles.center}>
          <ActivityIndicator color={tokens.colors.text.secondary} />
        </View>
      ) : !profile ? (
        <View style={styles.center}>
          <ErrorState
            {...(loadError ? {} : { title: i18n.t('auto.screens__Profile__PublicProfileScreen.s13'), subtitle: '' })}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}>
          {/* Member card — the one rich object on the profile: who, since when, which rank */}
          <Pressable
            disabled={!progress}
            onPress={() => {
              void HapticFeedback.selection();
              setRankOpen(true);
            }}
            accessibilityRole={progress ? 'button' : 'text'}
            accessibilityLabel={progress ? i18n.t('auto.screens__Profile__PublicProfileScreen.s19', { v0: RANK_NAMES[progress.rank.metal] }) : name}
          >
            <LinearGradient
              colors={['#1D2320', '#0C0E0D']}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={[styles.memberCard, { borderColor: metalColor ? `${metalColor}66` : 'rgba(255,255,255,0.10)' }]}
            >
              <View style={styles.memberTop}>
                {progress && metalColor ? (
                  <View style={styles.memberRank}>
                    <RankMarkIcon metal={progress.rank.metal} size={22} />
                    <Text style={[styles.memberRankText, { color: metalColor }]} numberOfLines={1}>
                      {RANK_NAMES[progress.rank.metal]}
                    </Text>
                  </View>
                ) : (
                  <View />
                )}
                <View style={styles.memberBrand}>
                  <Image source={WORDMARK} style={styles.memberWordmark} contentFit="contain" />
                  <Image source={MARK} style={styles.memberMark} contentFit="contain" tintColor={WORDMARK_GREEN} />
                </View>
              </View>

              <View style={styles.memberWho}>
                <View style={styles.memberNameCol}>
                  <View style={styles.memberNameRow}>
                    <UserBadges userId={userId} size={badgeSizeForLineHeight(26)} />
                    <Text style={styles.memberName} numberOfLines={1}>
                      {name}
                    </Text>
                  </View>
                  <Text style={styles.memberMeta} numberOfLines={1}>
                    {[memberSince, progress ? formatPaidTenure(badges?.paidDays ?? 0) : null].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={[styles.memberAvatarRing, { borderColor: metalColor ?? 'rgba(255,255,255,0.25)' }]}>
                  {profile.avatarUrl ? (
                    <Image source={{ uri: profile.avatarUrl }} style={styles.memberAvatar} />
                  ) : (
                    <View style={[styles.memberAvatar, styles.avatarFallback]}>
                      <Text style={styles.avatarInitial}>{name.charAt(0) || '?'}</Text>
                    </View>
                  )}
                </View>
              </View>

              {progress && metalColor ? (
                <View style={styles.memberProgress}>
                  <View style={styles.memberTrack}>
                    <View
                      style={[
                        styles.memberFill,
                        {
                          backgroundColor: metalColor,
                          width: `${Math.round(((progress.rank.level - 1 + progress.progress) / Math.max(1, USER_RANK_LADDER.length - 1)) * 100)}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.memberProgressText} numberOfLines={1}>
                    {progress.next && progress.daysToNext != null
                      ? i18n.t('auto.screens__Profile__PublicProfileScreen.s22', { v0: progress.daysToNext, v1: RANK_NAMES[progress.next.metal] })
                      : i18n.t('auto.screens__Profile__PublicProfileScreen.s23')}
                  </Text>
                </View>
              ) : null}
            </LinearGradient>
          </Pressable>

          {/* מספרים */}
          <View style={styles.statsRow}>
            <Stat label={i18n.t('auto.screens__Profile__PublicProfileScreen.s14')} value={stats.followerCount} onPress={() => openList('followers')} styles={styles} />
            <View style={styles.statDivider} />
            <Stat label={i18n.t('auto.screens__Profile__PublicProfileScreen.s15')} value={stats.followingCount} onPress={() => openList('following')} styles={styles} />

          </View>

          {/* פעולה */}
          {isSelf ? (
            <UIButton
              title={i18n.t('auto.screens__Profile__PublicProfileScreen.s16')}
              variant="secondary"
              size="md"
              fullWidth
              style={styles.pillButton}
              onPress={() => navigation.navigate('Profile')}
            />
          ) : (
            <UIButton
              title={following ? i18n.t('auto.screens__Profile__PublicProfileScreen.s17') : i18n.t('auto.screens__Profile__PublicProfileScreen.s18')}
              variant={following ? 'secondary' : 'primary'}
              size="md"
              fullWidth
              style={styles.pillButton}
              loading={followBusy}
              onPress={() => void toggleFollow()}
            />
          )}

          {/* דיווח וחסימה (Apple 1.2 / Google UGC) */}
          {!isSelf && userId ? (
            <View style={styles.moderationRow}>
              <Pressable
                onPress={() =>
                  void reportFlow({ targetType: 'user', targetId: userId, targetUserId: userId, targetName: name })
                }
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={[styles.moderationLink, { color: tokens.colors.text.secondary }]}>דיווח על המשתמש</Text>
              </Pressable>
              <Text style={[styles.moderationLink, { color: tokens.colors.text.tertiary }]}>·</Text>
              <Pressable
                onPress={() => void (isBlocked ? unblockFlow(userId) : blockFlow(userId, name))}
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={[styles.moderationLink, { color: isBlocked ? tokens.colors.text.primary : tokens.colors.danger.main }]}>
                  {isBlocked ? 'ביטול חסימה' : 'חסימה'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* ציוצים — כמו בפיד: כרטיס לכל ציוץ, מרווח אחיד בין כרטיסים וכותרת עם מרווח קבוע לתוכן */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{i18n.t('auto.screens__Profile__PublicProfileScreen.s24')}</Text>
            {posts.length === 0 ? (
              <Text style={[styles.muted, appPhysicalRightText]}>{i18n.t('auto.screens__Profile__PublicProfileScreen.s25')}</Text>
            ) : (
              <View style={styles.postsList}>
                {posts.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      void HapticFeedback.selection();
                      // לציוץ עצמו בפיד — גלילה + הדגשה
                      (navigation.navigate as (name: string, params?: object) => void)('Main', {
                        screen: 'Tweets',
                        params: { highlightPostId: p.id, highlightKey: Date.now() },
                      });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.screens__Profile__PublicProfileScreen.s26')}
                    style={({ pressed }) => (pressed ? { opacity: 0.88 } : undefined)}
                  >
                    <UICard variant="soft" padding="none" style={styles.postCard}>
                      <Text style={styles.postBody} numberOfLines={4}>
                        {p.body}
                      </Text>
                      <View style={styles.postMeta}>
                        <Text style={styles.postMetaText}>{formatPostTime(p.createdAt)}</Text>
                        <View style={styles.postMetaStats}>
                          <Ionicons name="heart-outline" size={14} color={tokens.colors.text.tertiary} />
                          <Text style={styles.postMetaText}>{p.likeCount}</Text>
                          <View style={styles.postMetaGap} />
                          <Ionicons name="chatbubble-outline" size={14} color={tokens.colors.text.tertiary} />
                          <Text style={styles.postMetaText}>{p.replyCount}</Text>
                        </View>
                      </View>
                    </UICard>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {badges?.paidDays != null ? (
        <RankSheet visible={rankOpen} onClose={() => setRankOpen(false)} paidDays={badges.paidDays} />
      ) : null}

      <BottomSheet
        isOpen={listKind != null}
        onClose={() => setListKind(null)}
        snapPoints={[0.7]}
        showHandle
        enablePanDownToClose
        useModal
        edgeToEdge
        showBrandBackground={false}
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{listKind === 'following' ? i18n.t('auto.screens__Profile__PublicProfileScreen.s15') : i18n.t('auto.screens__Profile__PublicProfileScreen.s14')}</Text>
          {listLoading ? (
            <ActivityIndicator style={{ marginTop: 24 }} color={tokens.colors.text.secondary} />
          ) : listUsers.length === 0 ? (
            <Text style={[styles.muted, { textAlign: 'center', marginTop: 24 }]}>
              {listKind === 'following' ? i18n.t('auto.screens__Profile__PublicProfileScreen.s27') : i18n.t('auto.screens__Profile__PublicProfileScreen.s28')}
            </Text>
          ) : (
            <FlatList
              data={listUsers}
              keyExtractor={(u) => u.id}
              renderItem={({ item, index }) => (
                <Pressable
                  onPress={() => openOther(item.id)}
                  style={({ pressed }) => [
                    styles.listRow,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tokens.colors.border.divider },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  {item.avatarUrl ? (
                    <Image source={{ uri: item.avatarUrl }} style={styles.listAvatar} />
                  ) : (
                    <View style={[styles.listAvatar, styles.avatarFallback]}>
                      <Text style={styles.listInitial}>{item.displayName.charAt(0)}</Text>
                    </View>
                  )}
                  <Text style={styles.listName} numberOfLines={1}>
                    {item.displayName}
                  </Text>
                  <UserBadges userId={item.id} size={badgeSizeForLineHeight(APP_TYPE.cardTitle.lineHeight)} interactive={false} />
                </Pressable>
              )}
            />
          )}
        </View>
      </BottomSheet>
    </View>
  );
}

function Stat({
  label,
  value,
  onPress,
  styles,
}: {
  label: string;
  value: number;
  onPress?: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.stat, pressed && { opacity: 0.7 }]}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${value} ${label}`}
    >
      <Text style={styles.statValue}>{formatCount(value)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    moderationRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
      marginTop: 12,
    },
    moderationLink: {
      fontSize: 13,
      lineHeight: 18,
    },
    // תת-עץ RTL (כמו Dark Pool): שורות מימין לשמאל; טקסט לימין דרך appPhysicalRightText
    root: {
      flex: 1,
      backgroundColor: 'transparent',
      direction: UI_DIR,
    },
    topBar: {
      flexDirection: 'row',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingBottom: 6,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    scroll: {
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      gap: 20,
    },
    // Member card: dark in both themes (a physical card); the rank's metal is the only colour on it
    memberCard: {
      width: '100%',
      aspectRatio: 1.6,
      borderRadius: 22,
      borderWidth: StyleSheet.hairlineWidth,
      padding: 20,
      justifyContent: 'space-between',
      overflow: 'hidden',
      marginBottom: APP_LAYOUT.componentGap + 4,
    },
    memberTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    memberBrand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    memberWordmark: { height: 13, width: 13 * (637 / 64) },
    memberMark: { height: 26, width: 26 * (215 / 158) },
    memberRank: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
    memberRankText: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
    memberWho: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    memberNameCol: { flex: 1, minWidth: 0, alignItems: 'flex-end' },
    memberNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
    memberName: { color: '#FFFFFF', fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1, textAlign: 'right' },
    memberMeta: { color: 'rgba(255,255,255,0.6)', fontSize: 13, lineHeight: 18, marginTop: 2, textAlign: 'right', fontVariant: ['tabular-nums'] },
    memberAvatarRing: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    memberAvatar: { width: 56, height: 56, borderRadius: 28 },
    memberProgress: { gap: 6 },
    memberTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden', transform: [{ scaleX: -1 }] },
    memberFill: { height: '100%', borderRadius: 2 },
    memberProgressText: { color: 'rgba(255,255,255,0.56)', fontSize: 12, lineHeight: 16, textAlign: 'right', fontVariant: ['tabular-nums'] },
    identity: {
      alignItems: 'center',
      gap: 6,
      marginTop: 4,
    },
    avatarRing: {
      width: AVATAR + 8,
      height: AVATAR + 8,
      borderRadius: (AVATAR + 8) / 2,
      borderWidth: 2,
      borderColor: tokens.colors.border.divider,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    avatar: {
      width: AVATAR,
      height: AVATAR,
      borderRadius: AVATAR / 2,
    },
    avatarFallback: {
      backgroundColor: tokens.colors.background.cardSolid,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: {
      fontSize: 34,
      fontWeight: '700',
      color: tokens.colors.text.primary,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      maxWidth: '100%',
    },
    name: {
      textAlign: 'center',
      ...APP_TYPE.screenTitle,
      color: tokens.colors.text.primary,
      flexShrink: 1,
    },
    muted: {
      ...APP_TYPE.cardSubtitle,
      color: tokens.colors.text.secondary,
    },
    statsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      // מרווח בין «עוקבים» ל«עוקב אחרי» — שני עמודים צמודים למרכז ולא נמתחים לקצוות
      gap: 28,
    },
    // כמו כפתור «עקוב/במעקב» בשאר הפרופילים — עגול מלא
    pillButton: {
      borderRadius: 999,
    },
    stat: {
      minWidth: 88,
      alignItems: 'center',
      paddingVertical: 4,
    },
    statValue: {
      textAlign: 'center',
      ...APP_TYPE.cardMetricValue,
      color: tokens.colors.text.primary,
      fontVariant: ['tabular-nums'],
    },
    statLabel: {
      textAlign: 'center',
      ...APP_TYPE.cardSubtitle,
      color: tokens.colors.text.secondary,
      marginTop: 2,
    },
    statDivider: {
      width: StyleSheet.hairlineWidth,
      height: 28,
      backgroundColor: tokens.colors.border.divider,
    },
    rankWrap: {
      alignSelf: 'stretch',
    },
    rankCard: {
      overflow: 'hidden',
    },
    rankInner: {
      padding: APP_LAYOUT.cardPadding,
      gap: 16,
    },
    rankRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    rankMarkTile: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rankText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    rankLabel: {
      ...appPhysicalRightText,
      ...APP_TYPE.caption,
      color: tokens.colors.text.secondary,
    },
    // «דרגת X» — 18 · 600 בריווח רגיל (היה 20 · 800 עם ריווח שלילי — כבד ומעוך בעברית)
    rankTitle: {
      ...appPhysicalRightText,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '600',
      letterSpacing: 0,
    },
    rankTenure: {
      ...appPhysicalRightText,
      ...APP_TYPE.cardSubtitle,
      color: tokens.colors.text.secondary,
    },
    ladder: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    ladderDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    ladderDotCurrent: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 3,
    },
    ladderSeg: {
      flex: 1,
      height: 3,
      borderRadius: 2,
      marginHorizontal: 3,
      overflow: 'hidden',
      flexDirection: 'row',
    },
    ladderSegFill: {
      height: '100%',
      borderRadius: 2,
    },
    rankFootRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    rankFoot: {
      ...appPhysicalRightText,
      ...APP_TYPE.caption,
      flex: 1,
      color: tokens.colors.text.secondary,
    },
    section: {
      gap: APP_LAYOUT.sectionHeaderToContent,
      marginTop: 4,
    },
    sectionTitle: {
      ...appSectionTitleStyle,
      color: tokens.colors.text.primary,
    },
    postsList: {
      gap: APP_LAYOUT.cardStackGap,
    },
    postCard: {
      padding: APP_LAYOUT.cardPadding,
      gap: 10,
    },
    postBody: {
      ...appPhysicalRightText,
      ...APP_TYPE.body,
      color: tokens.colors.text.primary,
    },
    postMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    postMetaStats: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    postMetaGap: {
      width: 10,
    },
    postMetaText: {
      ...APP_TYPE.caption,
      color: tokens.colors.text.tertiary,
      fontVariant: ['tabular-nums'],
    },
    sheet: {
      flex: 1,
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 4,
    },
    sheetTitle: {
      ...APP_TYPE.cardTitle,
      color: tokens.colors.text.primary,
      textAlign: 'center',
      marginBottom: 12,
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
    },
    listAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
    },
    listInitial: {
      fontSize: 16,
      fontWeight: '600',
      color: tokens.colors.text.primary,
    },
    listName: {
      ...appPhysicalRightText,
      ...APP_TYPE.cardTitle,
      color: tokens.colors.text.primary,
      flexShrink: 1,
    },
  });
}
