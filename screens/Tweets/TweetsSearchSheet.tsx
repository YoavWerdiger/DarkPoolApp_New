/** Tweets search: a sheet with a search field — results are the feed's own tweet cards (like, reply, share, follow). */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Share, StyleSheet, Text, View } from 'react-native';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import { ChatSheetTopoHeader } from '../../components/chat/ChatBottomSheet';
import { AppSearchField } from '../../components/ui/AppSearchField';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { ROOT_DIR, UI_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { fetchFollowedUserIds, likeCommunityPost, searchCommunityPosts, unlikeCommunityPost } from '../../services/tweetsService';
import { useAuth } from '../../context/AuthContext';
import { PostCard } from './TweetsFeed';
import type { CommunityPost } from '../../types/tweets.types';
import { HapticFeedback } from '../../utils/hapticFeedback';

const T = (k: string) => i18n.t(`auto.screens__Tweets__TweetsSearchSheet.${k}`);

export default function TweetsSearchSheet({
  visible,
  onClose,
  onOpenPost,
}: {
  visible: boolean;
  onClose: () => void;
  onOpenPost: (post: CommunityPost) => void;
}) {
  const tokens = useDesignTokens();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(false);
  const req = useRef(0);
  const { user } = useAuth();
  const [followed, setFollowed] = useState<Set<string>>(new Set());

  // follow state for the cards' follow buttons
  useEffect(() => {
    if (!visible) return;
    void fetchFollowedUserIds().then((ids) => setFollowed(new Set(ids))).catch(() => undefined);
  }, [visible]);

  const onFollowingChange = useCallback((userId: string, next: boolean) => {
    setFollowed((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(userId);
      else copy.delete(userId);
      return copy;
    });
  }, []);

  const onLike = useCallback(async (post: CommunityPost) => {
    const liked = post.likedByMe;
    const flip = (p: CommunityPost, on: boolean) =>
      p.id === post.id ? { ...p, likedByMe: on, likeCount: Math.max(0, p.likeCount + (on ? 1 : -1)) } : p;
    setResults((prev) => prev.map((p) => flip(p, !liked)));
    void (liked ? HapticFeedback.selection() : HapticFeedback.impactLight());
    try {
      await (liked ? unlikeCommunityPost(post.id) : likeCommunityPost(post.id));
    } catch {
      setResults((prev) => prev.map((p) => flip(p, liked)));
    }
  }, []);

  const onShare = useCallback(async (post: CommunityPost) => {
    void HapticFeedback.selection();
    try {
      await Share.share({ message: `${post.author.displayName}:\n${post.body}` });
    } catch {
      /* cancelled */
    }
  }, []);

  // reset after the close animation, not mid-slide
  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => {
      setQuery('');
      setResults([]);
    }, 360);
    return () => clearTimeout(t);
  }, [visible]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const id = ++req.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await searchCommunityPosts(q);
        if (id === req.current) setResults(res);
      } catch {
        if (id === req.current) setResults([]);
      } finally {
        if (id === req.current) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const empty = query.trim().length >= 2 && !loading && results.length === 0;

  return (
    <BottomSheet
      isOpen={visible}
      onClose={onClose}
      snapPoints={[0.9]}
      edgeToEdge
      showHandle
      enablePanDownToClose
      useModal
      showBrandBackground={false}
      backgroundColor={tokens.colors.background.primary}
      topCornerRadius={tokens.borderRadius.xl}
      avoidKeyboard
      contentPaddingBottom={0}
    >
      <View style={[styles.root, { direction: UI_DIR }]}>
        <View style={styles.top}>
          <ChatSheetTopoHeader title={T('title')} onClose={onClose} />
          <AppSearchField value={query} onChangeText={setQuery} placeholder={T('placeholder')} style={{ marginTop: 12, marginBottom: 6 }} />
        </View>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={tokens.colors.primary.main} />
          </View>
        ) : null}
        {empty ? <Text style={[styles.empty, { color: tokens.colors.text.tertiary }]}>{T('empty')}</Text> : null}
        <FlatList
          data={results}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          // the cards carry their own side margins and are built on the app's root direction (as in the feed) —
          // under the sheet's UI_DIR they came out mirrored
          style={{ direction: ROOT_DIR }}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 40 }}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              isMine={!!user && item.userId === user.id}
              canDelete={false}
              currentUserId={user?.id}
              following={followed.has(item.userId)}
              onFollowingChange={onFollowingChange}
              onLike={() => void onLike(item)}
              onReply={() => {
                void HapticFeedback.selection();
                onOpenPost(item);
              }}
              onShare={() => void onShare(item)}
              onDelete={() => undefined}
            />
          )}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // header + field get the side padding; the cards bring their own margins (as in the feed)
  root: { flex: 1 },
  top: { paddingHorizontal: 16 },
  center: { paddingVertical: 20, alignItems: 'center' },
  empty: { textAlign: 'center', paddingVertical: 28, fontSize: 15 },
});
