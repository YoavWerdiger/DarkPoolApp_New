import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { GlassBackdrop, glassBg } from '../../components/ui/GlassBackdrop';
import { UI_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { Ionicons } from '@expo/vector-icons';
import { legacyAlert, showAppConfirm } from '../../utils/appDialog';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';
import UICard from '../../components/ui/UICard';
import { TweetCardSkeleton } from './TweetCardSkeleton';
import { useAuth } from '../../context/AuthContext';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import {
  deleteCommunityPost,
  fetchCommunityPosts,
  fetchFollowedUserIds,
  formatPostTime,
  likeCommunityPost,
  subscribeToCommunityFeed,
  fetchCommunityPostById,
  unlikeCommunityPost,
  type CommunityFeedMode,
} from '../../services/tweetsService';
import type { CommunityPost } from '../../types/tweets.types';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { queryClient } from '../../lib/queryClient';
import { appQueryKeys } from '../../lib/appQueryKeys';
import PostRepliesSheet from './PostRepliesSheet';
import EntityEmbedCard from '../../components/share/EntityEmbedCard';
import FollowUserButton from '../../components/profile/FollowUserButton';
import UserAvatarButton from '../../components/profile/UserAvatarButton';
import UserNameButton from '../../components/profile/UserNameButton';
import CommunityPostImage from './CommunityPostImage';
import { UserBadges, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import { EmptyState } from '../../components/ui/EmptyState';
import { openContentActions } from '../../components/moderation/contentActions';
import { useBlockedUsers } from '../../hooks/useBlockedUsers';

const PAGE_SIZE = 30;

const FEED_TABS: { id: CommunityFeedMode; label: string }[] = [
  { id: 'for_you', label: i18n.t('auto.screens__Tweets__TweetsFeed.s1') },
  { id: 'following', label: i18n.t('auto.screens__Tweets__TweetsFeed.s2') },
];

function cacheKeyFor(mode: CommunityFeedMode) {
  return typeof appQueryKeys.tweetsList === 'function'
    ? appQueryKeys.tweetsList(mode)
    : (['community', 'posts', mode] as const);
}

/** ref לרשימת הציוצים (alias — טסט המבנה מחפש את התגית של הרשימה בקובץ) */
type PostListRef = FlashListRef<CommunityPost>;

export type TweetsFeedHandle = {
  prependPost: (post: CommunityPost) => void;
  refresh: () => void;
  /** גלילה לציוץ מסוים + הדגשה רגעית (טוען אותו אם הוא לא ברשימה) */
  focusPost: (postId: string) => void;
};

type TweetsFeedProps = {
  /** Ref רגיל (לא forwardRef) — Babel/Metro ידידותי */
  handleRef?: React.MutableRefObject<TweetsFeedHandle | null>;
};

/** The feed's tweet card — also used for tweets search results */
export function PostCard({
  post,
  isMine,
  onLike,
  onReply,
  onShare,
  onDelete,
  canDelete,
  currentUserId,
  following,
  onFollowingChange,
  highlighted = false,
}: {
  highlighted?: boolean;
  post: CommunityPost;
  isMine: boolean;
  onLike: () => void;
  onReply: () => void;
  onShare: () => void;
  onDelete: () => void;
  canDelete?: boolean;
  currentUserId?: string | null;
  following: boolean;
  onFollowingChange: (userId: string, following: boolean) => void;
}) {
  const tokens = useDesignTokens();
  const pad = tokens.layout?.screenPadding ?? 20;
  const attachments = post.attachments?.length
    ? post.attachments
    : post.attachment
      ? [post.attachment]
      : [];
  const hasMedia = !!post.imageUrl || attachments.length > 0;

  return (
    <View style={{ marginHorizontal: pad, marginBottom: APP_LAYOUT.cardStackGap }}>
      <UICard
        variant="soft"
        padding="none"
        disableBlur
        style={{
          borderRadius: UI_CARD_RADIUS,
          overflow: 'hidden',
          backgroundColor: tokens.colors.background.cardSolid,
          // ציוץ שנפתח מפרופיל/התראה — מסגרת בצבע המותג לרגע
          borderWidth: highlighted ? 1.5 : 0,
          borderColor: highlighted ? tokens.colors.primary.main : 'transparent',
        }}
      >
        <Pressable
          onPress={onReply}
          accessibilityRole="button"
          accessibilityLabel={i18n.t('auto.screens__Tweets__TweetsFeed.s3')}
          style={({ pressed }) => (pressed ? { opacity: 0.92 } : undefined)}
        >
          <View style={{ padding: APP_LAYOUT.cardPadding, gap: APP_LAYOUT.cardTitleToBodyGap }}>
          <View
            style={{
              flexDirection: 'row-reverse',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <UserAvatarButton
              userId={post.author.id}
              name={post.author.displayName}
              uri={post.author.avatarUrl}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View
                style={{
                  flexDirection: 'row-reverse',
                  alignItems: 'center',
                  gap: APP_LAYOUT.stackGapSmall,
                }}
              >
                <UserNameButton
                  userId={post.author.id}
                  name={post.author.displayName}
                  style={{
                    color: tokens.colors.text.primary,
                    fontSize: APP_TYPE.cardTitle.fontSize,
                    lineHeight: APP_TYPE.cardTitle.lineHeight,
                    fontWeight: APP_TYPE.cardTitle.fontWeight,
                    writingDirection: TEXT_DIR,
                    flexShrink: 1,
                  }}
                  numberOfLines={1}
                />
                <UserBadges
                  userId={post.author.id}
                  size={badgeSizeForLineHeight(APP_TYPE.cardTitle.lineHeight)}
                />
                <FollowUserButton
                  userId={post.author.id}
                  following={following}
                  onFollowingChange={onFollowingChange}
                />
              </View>
              <Text
                style={{
                  color: tokens.colors.text.secondary,
                  fontSize: APP_TYPE.caption.fontSize,
                  lineHeight: APP_TYPE.caption.lineHeight,
                  fontWeight: APP_TYPE.caption.fontWeight,
                  textAlign: 'right',
                  writingDirection: TEXT_DIR,
                }}
              >
                {formatPostTime(post.createdAt)}
              </Text>
            </View>
            {canDelete ?? isMine ? (
              <TouchableOpacity
                onPress={onDelete}
                hitSlop={8}
                accessibilityLabel={i18n.t('auto.screens__Tweets__TweetsFeed.s4')}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  backgroundColor: glassBg(tokens.colors.background.primary),
                }}
              >
                <GlassBackdrop interactive />
                <Ionicons pointerEvents="none"
                  name="trash-outline"
                  size={17}
                  color={tokens.colors.text.secondary}
                />
              </TouchableOpacity>
            ) : null}
            {!isMine ? (
              <TouchableOpacity
                onPress={() =>
                  void openContentActions({
                    targetType: 'post',
                    targetId: post.id,
                    targetUserId: post.author.id,
                    targetName: post.author.displayName,
                    snapshot: post.body,
                  })
                }
                hitSlop={8}
                accessibilityLabel="אפשרויות: דיווח או חסימה"
                // glass, like the trash beside it — fixed size, never squeezed
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  backgroundColor: glassBg(tokens.colors.background.primary),
                }}
              >
                <GlassBackdrop interactive />
                <Ionicons pointerEvents="none" name="ellipsis-horizontal" size={18} color={tokens.colors.text.secondary} />
              </TouchableOpacity>
            ) : null}
          </View>

          <Text
            style={{
              color: tokens.colors.text.primary,
              fontSize: APP_TYPE.cardBody.fontSize,
              lineHeight: APP_TYPE.cardBody.lineHeight,
              fontWeight: APP_TYPE.cardBody.fontWeight,
              writingDirection: TEXT_DIR,
              textAlign: 'right',
            }}
          >
            {post.body}
          </Text>

          {post.mentions?.length ? (
            <View
              style={{
                direction: UI_DIR,
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 6,
              }}
            >
              {post.mentions.map((m) => (
                <View
                  key={m.userId}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: tokens.borderRadius.full,
                    backgroundColor: `${tokens.colors.primary.main}22`,
                  }}
                  accessibilityLabel={i18n.t('auto.screens__Tweets__TweetsFeed.s5', { v0: m.displayName })}
                >
                  <Text
                    style={{
                      color: tokens.colors.primary.main,
                      fontSize: APP_TYPE.caption.fontSize,
                      lineHeight: APP_TYPE.caption.lineHeight,
                      fontWeight: APP_TYPE.caption.fontWeight,
                      writingDirection: TEXT_DIR,
                      textAlign: 'right',
                    }}
                    numberOfLines={1}
                  >
                    @{m.displayName.replace(/\s+/g, '')}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {hasMedia ? (
            <View style={{ gap: APP_LAYOUT.stackGapSmall }}>
              {post.imageUrl ? (
                <CommunityPostImage
                  uri={post.imageUrl}
                  borderRadius={tokens.borderRadius['2xl']}
                />
              ) : null}
              {attachments.map((att, i) => (
                <EntityEmbedCard
                  key={`${att.ref.type}-${att.ref.id}-${i}`}
                  attachment={att}
                  compact
                  style={{ backgroundColor: tokens.colors.background.primary, borderWidth: 0 }}
                />
              ))}
            </View>
          ) : null}
          </View>
        </Pressable>

        <View style={{ height: 1, backgroundColor: tokens.colors.border.divider }} />

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-start',
            paddingHorizontal: APP_LAYOUT.cardPadding,
            paddingVertical: APP_LAYOUT.cardTitleToBodyGap,
            gap: APP_LAYOUT.stackGapSmall,
          }}
        >
          <TouchableOpacity
            onPress={onLike}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 12,
              height: 36,
              borderRadius: tokens.borderRadius.button,
              backgroundColor: post.likedByMe
                ? `${tokens.colors.text.danger}26`
                : glassBg(tokens.colors.background.primary),
            }}
            accessibilityLabel={post.likedByMe ? i18n.t('auto.screens__Tweets__TweetsFeed.s6') : i18n.t('auto.screens__Tweets__TweetsFeed.s7')}
          >
            {post.likedByMe ? null : <GlassBackdrop interactive radius={tokens.borderRadius.button} />}
            <Ionicons pointerEvents="none"
              name={post.likedByMe ? 'heart' : 'heart-outline'}
              size={18}
              color={post.likedByMe ? tokens.colors.text.danger : tokens.colors.text.secondary}
            />
            {post.likeCount > 0 ? (
              <Text pointerEvents="none"
                style={{
                  color: tokens.colors.text.secondary,
                  fontSize: APP_TYPE.caption.fontSize,
                  lineHeight: APP_TYPE.caption.lineHeight,
                  fontWeight: APP_TYPE.caption.fontWeight,
                }}
              >
                {post.likeCount}
              </Text>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onReply}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 12,
              height: 36,
              borderRadius: tokens.borderRadius.button,
              backgroundColor: glassBg(tokens.colors.background.primary),
            }}
            accessibilityLabel={i18n.t('auto.screens__Tweets__TweetsFeed.s8')}
          >
            <GlassBackdrop interactive radius={tokens.borderRadius.button} />
            <Ionicons pointerEvents="none"
              name="chatbubble-outline"
              size={17}
              color={tokens.colors.text.secondary}
            />
            {post.replyCount > 0 ? (
              <Text pointerEvents="none"
                style={{
                  color: tokens.colors.text.secondary,
                  fontSize: APP_TYPE.caption.fontSize,
                  lineHeight: APP_TYPE.caption.lineHeight,
                  fontWeight: APP_TYPE.caption.fontWeight,
                }}
              >
                {post.replyCount}
              </Text>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onShare}
            style={{
              width: 36,
              height: 36,
              borderRadius: tokens.borderRadius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: glassBg(tokens.colors.background.primary),
            }}
            accessibilityLabel={i18n.t('auto.screens__Tweets__TweetsFeed.s9')}
          >
            <GlassBackdrop interactive />
            <Ionicons pointerEvents="none"
              name="share-outline"
              size={18}
              color={tokens.colors.text.secondary}
            />
          </TouchableOpacity>
        </View>
      </UICard>
    </View>
  );
}

function FeedTabToggle({
  value,
  onChange,
}: {
  value: CommunityFeedMode;
  onChange: (tab: CommunityFeedMode) => void;
}) {
  const tokens = useDesignTokens();
  const pad = tokens.layout?.screenPadding ?? 20;
  // סרגל הטאבים האחיד — רקע מחליק כמו בדף המסלול
  return (
    <SegmentedTabs
      options={FEED_TABS}
      value={value}
      onChange={onChange}
      style={{ paddingHorizontal: pad, paddingBottom: tokens.spacing.md }}
      accessibilityLabelFor={(tab) => i18n.t('auto.screens__Tweets__TweetsFeed.s10', { v0: tab.label })}
    />
  );
}

export default function TweetsFeed({ handleRef }: TweetsFeedProps) {
  const refreshRing = useRefreshRing();
  const tokens = useDesignTokens();
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  const [feedMode, setFeedMode] = useState<CommunityFeedMode>('for_you');
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyPost, setReplyPost] = useState<CommunityPost | null>(null);
  const loadingMoreLock = useRef(false);
  const postsLenRef = useRef(0);
  const feedModeRef = useRef(feedMode);
  const [followedIds, setFollowedIds] = useState<Set<string>>(() => new Set());
  const followedIdsRef = useRef<Set<string>>(new Set());
  postsLenRef.current = posts.length;
  feedModeRef.current = feedMode;

  const cacheKey = useMemo(() => cacheKeyFor(feedMode), [feedMode]);

  const refreshFollowedIds = useCallback(async () => {
    const ids = await fetchFollowedUserIds();
    const next = new Set(ids);
    followedIdsRef.current = next;
    setFollowedIds(next);
    return ids;
  }, []);

  const handleFollowingChange = useCallback(
    (userId: string, nextFollowing: boolean) => {
      setFollowedIds((prev) => {
        const copy = new Set(prev);
        if (nextFollowing) copy.add(userId);
        else copy.delete(userId);
        followedIdsRef.current = copy;
        return copy;
      });
    },
    []
  );

  const prependPost = useCallback(
    (post: CommunityPost) => {
      if (feedModeRef.current === 'following') {
        if (!followedIdsRef.current.has(post.userId)) return;
      }
      setPosts((prev) => {
        if (prev.some((p) => p.id === post.id)) return prev;
        const next = [post, ...prev];
        queryClient.setQueryData(cacheKeyFor(feedModeRef.current), next.slice(0, PAGE_SIZE));
        return next;
      });
    },
    []
  );

  const loadPage = useCallback(
    async (opts: { reset: boolean; mode: CommunityFeedMode }) => {
      if (opts.reset) {
        setError(null);
      } else {
        if (loadingMoreLock.current) return;
        loadingMoreLock.current = true;
        setLoadingMore(true);
      }

      try {
        if (opts.mode === 'following') {
          await refreshFollowedIds();
        }

        const page = await fetchCommunityPosts({
          limit: PAGE_SIZE,
          offset: opts.reset ? 0 : postsLenRef.current,
          mode: opts.mode,
        });

        const key = cacheKeyFor(opts.mode);

        setPosts((prev) => {
          const next = opts.reset ? page.posts : [...prev, ...page.posts];
          const seen = new Set<string>();
          const unique = next.filter((p) => {
            if (seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          });
          unique.sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          if (opts.reset) {
            queryClient.setQueryData(key, unique.slice(0, PAGE_SIZE));
          }
          return unique;
        });
        setHasMore(page.hasMore);
      } catch (e: any) {
        setError(e?.message || i18n.t('auto.screens__Tweets__TweetsFeed.s11'));
        if (opts.reset) setPosts([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        loadingMoreLock.current = false;
      }
    },
    [refreshFollowedIds]
  );

  // ניווט לציוץ מסוים (מהפרופיל / מהתראה): מוודאים שהוא ברשימה, גוללים אליו ומדגישים לרגע
  const listRef = useRef<PostListRef | null>(null);
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(null);
  const postsRef = useRef<CommunityPost[]>([]);
  postsRef.current = posts;
  const focusPost = useCallback(async (postId: string) => {
    if (!postId) return;
    if (!postsRef.current.some((p) => p.id === postId)) {
      const post = await fetchCommunityPostById(postId);
      if (!post) return;
      // ציוץ ישן שלא נטען — מוסיפים בראש הרשימה (גם במצב «עוקב», כדי שיופיע)
      setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
    }
    setHighlightedPostId(postId);
    setTimeout(() => {
      const i = postsRef.current.findIndex((p) => p.id === postId);
      if (i >= 0) listRef.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.1 });
    }, 120);
    setTimeout(() => setHighlightedPostId((cur) => (cur === postId ? null : cur)), 2200);
  }, []);

  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      prependPost,
      refresh: () => {
        setRefreshing(true);
        void loadPage({ reset: true, mode: feedModeRef.current });
      },
      focusPost: (postId: string) => void focusPost(postId),
    };
    return () => {
      handleRef.current = null;
    };
  }, [handleRef, loadPage, prependPost, focusPost]);

  useEffect(() => {
    const cached = queryClient.getQueryData<CommunityPost[]>(cacheKey);
    if (cached?.length) {
      setPosts(cached);
      setLoading(false);
    } else {
      setLoading(true);
      setPosts([]);
    }
    setHasMore(true);
    setError(null);
    void loadPage({ reset: true, mode: feedMode });
  }, [feedMode, loadPage, cacheKey]);

  useEffect(() => {
    if (!user) {
      followedIdsRef.current = new Set();
      setFollowedIds(new Set());
      return;
    }
    void refreshFollowedIds();
  }, [feedMode, refreshFollowedIds, user]);

  // זמן אמת (כמו הצ'אט): ציוץ חדש/נמחק/נערך, לייקים ותגובות — בלי לרענן את המסך
  useEffect(() => {
    const patch = (postId: string, fn: (p: CommunityPost) => CommunityPost) =>
      setPosts((prev) => {
        let changed = false;
        const next = prev.map((p) => {
          if (p.id !== postId) return p;
          changed = true;
          return fn(p);
        });
        if (!changed) return prev;
        queryClient.setQueryData(cacheKeyFor(feedModeRef.current), next.slice(0, PAGE_SIZE));
        return next;
      });
    const unsub = subscribeToCommunityFeed({
      onPostInsert: (post) => prependPost(post),
      onPostUpdate: (post) => patch(post.id, (p) => ({ ...post, likedByMe: p.likedByMe })),
      onPostDelete: (postId) =>
        setPosts((prev) => {
          if (!prev.some((p) => p.id === postId)) return prev;
          const next = prev.filter((p) => p.id !== postId);
          queryClient.setQueryData(cacheKeyFor(feedModeRef.current), next.slice(0, PAGE_SIZE));
          return next;
        }),
      // ספירה מוחלטת מהשרת; «לייקתי» מתעדכן רק כשזה אני (מכשיר אחר שלי)
      onLike: ({ postId, userId, op, likeCount }) =>
        patch(postId, (p) => ({
          ...p,
          likeCount,
          likedByMe: user && userId === user.id ? op === 'add' : p.likedByMe,
        })),
      onReplyInsert: ({ postId, replyCount }) => patch(postId, (p) => ({ ...p, replyCount })),
      onReplyDelete: ({ postId, replyCount }) => patch(postId, (p) => ({ ...p, replyCount })),
    });
    return unsub;
  }, [prependPost, user]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadPage({ reset: true, mode: feedModeRef.current });
  }, [loadPage]);

  const onEndReached = useCallback(() => {
    if (!loading && !loadingMore && hasMore && !refreshing) {
      void loadPage({ reset: false, mode: feedModeRef.current });
    }
  }, [hasMore, loadPage, loading, loadingMore, refreshing]);

  const handleFeedModeChange = useCallback((mode: CommunityFeedMode) => {
    if (mode === feedModeRef.current) return;
    setFeedMode(mode);
  }, []);

  const handleLike = useCallback(async (post: CommunityPost) => {
    const liked = post.likedByMe;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              likedByMe: !liked,
              likeCount: Math.max(0, p.likeCount + (liked ? -1 : 1)),
            }
          : p
      )
    );
    try {
      if (liked) {
        void HapticFeedback.selection();
        await unlikeCommunityPost(post.id);
      } else {
        void HapticFeedback.impactLight();
        await likeCommunityPost(post.id);
      }
    } catch {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                likedByMe: liked,
                likeCount: Math.max(0, p.likeCount + (liked ? 1 : -1)),
              }
            : p
        )
      );
      legacyAlert(i18n.t('auto.screens__Tweets__TweetsFeed.s12'), i18n.t('auto.screens__Tweets__TweetsFeed.s13'));
    }
  }, []);

  const handleShare = useCallback(async (post: CommunityPost) => {
    void HapticFeedback.selection();
    try {
      await Share.share({
        message: `${post.author.displayName}:\n${post.body}`,
      });
    } catch {
      /* cancelled */
    }
  }, []);

  const handleOpenReplies = useCallback((post: CommunityPost) => {
    void HapticFeedback.selection();
    setReplyPost(post);
  }, []);

  const handleReplyCountChange = useCallback(
    (postId: string, replyCount: number) => {
      setPosts((prev) => {
        const cur = prev.find((p) => p.id === postId);
        if (!cur || cur.replyCount === replyCount) return prev;
        return prev.map((p) => (p.id === postId ? { ...p, replyCount } : p));
      });
    },
    []
  );

  const handleDelete = useCallback((post: CommunityPost) => {
    void showAppConfirm(i18n.t('auto.screens__Tweets__TweetsFeed.s14'), i18n.t('auto.screens__Tweets__TweetsFeed.s15'), {
      confirmText: i18n.t('auto.screens__Tweets__TweetsFeed.s16'),
      destructive: true,
    }).then(async (ok) => {
      if (!ok) return;
      try {
        await deleteCommunityPost(post.id);
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        void HapticFeedback.success();
      } catch {
        legacyAlert(i18n.t('auto.screens__Tweets__TweetsFeed.s12'), i18n.t('auto.screens__Tweets__TweetsFeed.s17'));
      }
    });
  }, []);

  const blockedUsers = useBlockedUsers();
  // פוסטים של משתמשים חסומים מוסתרים
  const visiblePosts = useMemo(
    () => (blockedUsers.size === 0 ? posts : posts.filter((p) => !blockedUsers.has(p.userId))),
    [posts, blockedUsers],
  );

  if (loading && posts.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        <FeedTabToggle value={feedMode} onChange={handleFeedModeChange} />
        <View>
          {Array.from({ length: 5 }).map((_, i) => (
            <TweetCardSkeleton key={i} delay={i * 70} />
          ))}
        </View>
      </View>
    );
  }

  if (error && posts.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        <FeedTabToggle value={feedMode} onChange={handleFeedModeChange} />
        <EmptyState icon="cloud-offline-outline" title={i18n.t('auto.screens__Tweets__TweetsFeed.s11')} subtitle={error}>
        <TouchableOpacity
          onPress={() => {
            setLoading(true);
            void loadPage({ reset: true, mode: feedModeRef.current });
          }}
          style={styles.retryBtn}
        >
          <Text style={styles.retryText}>{i18n.t('auto.screens__Tweets__TweetsFeed.s18')}</Text>
        </TouchableOpacity>
        </EmptyState>
      </View>
    );
  }

  const emptyMessage =
    feedMode === 'following'
      ? !user
        ? i18n.t('auto.screens__Tweets__TweetsFeed.s19')
        : i18n.t('auto.screens__Tweets__TweetsFeed.s20')
      : i18n.t('auto.screens__Tweets__TweetsFeed.s21');

  return (
    <>
      <View style={{ flex: 1 }}>
        <FeedTabToggle value={feedMode} onChange={handleFeedModeChange} />
        <FlashList onScroll={refreshRing.onScroll} onLayout={refreshRing.onLayout} scrollEventThrottle={16}
          ref={listRef}
          data={visiblePosts}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              isMine={!!user && item.userId === user.id}
              // מנהל רואה מחיקה בכל ציוץ (RLS מאפשר: user_id = auth.uid() OR is_app_admin)
              canDelete={(!!user && item.userId === user.id) || isAdmin}
              currentUserId={user?.id}
              following={followedIds.has(item.userId)}
              onFollowingChange={handleFollowingChange}
              onLike={() => void handleLike(item)}
              onReply={() => handleOpenReplies(item)}
              onShare={() => void handleShare(item)}
              onDelete={() => handleDelete(item)}
              highlighted={item.id === highlightedPostId}
            />
          )}
          ListEmptyComponent={
            <EmptyState icon="chatbubble-ellipses-outline" title={feedMode === 'following' ? i18n.t('auto.screens__Tweets__TweetsFeed.s22') : i18n.t('auto.screens__Tweets__TweetsFeed.s23')} subtitle={emptyMessage}>
            </EmptyState>
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 20 }}>
                <TweetCardSkeleton delay={0} />
              </View>
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          refreshControl={
            <RefreshControl hideNative
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tokens.colors.primary.main}
            />
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          contentContainerStyle={
            posts.length === 0 ? { flexGrow: 1 } : { paddingBottom: 8 }
          }
          style={{ flex: 1 }}
        />
<RefreshRing ring={refreshRing} />
      </View>
      <PostRepliesSheet
        visible={!!replyPost}
        post={replyPost}
        onClose={() => setReplyPost(null)}
        onReplyCountChange={handleReplyCountChange}
      />
    </>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      gap: 10,
      paddingVertical: 40,
    },
    hint: {
      color: tokens.colors.text.secondary,
      fontSize: APP_TYPE.sectionSubtitle.fontSize,
      fontWeight: APP_TYPE.sectionSubtitle.fontWeight,
      lineHeight: APP_TYPE.sectionSubtitle.lineHeight,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
    },
    errorTitle: {
      color: tokens.colors.text.primary,
      fontSize: APP_TYPE.sectionTitle.fontSize,
      fontWeight: APP_TYPE.sectionTitle.fontWeight,
      lineHeight: APP_TYPE.sectionTitle.lineHeight,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
    },
    retryBtn: {
      marginTop: APP_LAYOUT.stackGapSmall,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: tokens.borderRadius.button,
      backgroundColor: tokens.colors.primary.lightCta,
    },
    retryText: {
      color: tokens.colors.text.inverse,
      fontSize: APP_TYPE.cardTitle.fontSize,
      fontWeight: APP_TYPE.cardTitle.fontWeight,
      lineHeight: APP_TYPE.cardTitle.lineHeight,
    },
  });
}
