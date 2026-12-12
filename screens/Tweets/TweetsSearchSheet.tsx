/** Tweets search: a sheet with a search field — results by the post's text; tap one to open it with its replies. */
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import { ChatSheetTopoHeader } from '../../components/chat/ChatBottomSheet';
import { AppSearchField } from '../../components/ui/AppSearchField';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { UI_DIR } from '../../lib/i18n/direction';
import { TEXT_DIR } from '../../lib/i18n/language';
import i18n from '../../lib/i18n';
import { searchCommunityPosts } from '../../services/tweetsService';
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
        <ChatSheetTopoHeader title={T('title')} onClose={onClose} />
        <AppSearchField value={query} onChangeText={setQuery} placeholder={T('placeholder')} style={{ marginTop: 12, marginBottom: 6 }} />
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
          contentContainerStyle={{ paddingBottom: 40 }}
          ItemSeparatorComponent={() => <View style={[styles.divider, { backgroundColor: tokens.colors.border.divider }]} />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                void HapticFeedback.selection();
                onOpenPost(item);
              }}
              style={styles.row}
            >
              <Text style={[styles.author, { color: tokens.colors.text.primary }]} numberOfLines={1}>
                {item.author.displayName}
              </Text>
              <Text style={[styles.body, { color: tokens.colors.text.secondary }]} numberOfLines={3}>
                {item.body}
              </Text>
            </Pressable>
          )}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16 },
  center: { paddingVertical: 20, alignItems: 'center' },
  empty: { textAlign: 'center', paddingVertical: 28, fontSize: 15 },
  divider: { height: StyleSheet.hairlineWidth },
  row: { paddingVertical: 12, gap: 4 },
  author: { fontSize: 15, fontWeight: '600', textAlign: 'right', writingDirection: TEXT_DIR },
  body: { fontSize: 14, lineHeight: 20, textAlign: 'right', writingDirection: TEXT_DIR },
});
