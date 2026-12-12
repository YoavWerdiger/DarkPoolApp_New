import i18n from '../../lib/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NewsScreenShell } from '../News/NewsScreenShell';
import TweetsFeed, { type TweetsFeedHandle } from './TweetsFeed';
import TweetsSearchSheet from './TweetsSearchSheet';
import PostRepliesSheet from './PostRepliesSheet';
import type { CommunityPost } from '../../types/tweets.types';
import CreateCommunityPostSheet from './CreateCommunityPostSheet';
import { DRAWER_MENU_BUTTON_SIZE, DayNavBlurButton } from '../../components/ui/DayNavBlurButton';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { HapticFeedback } from '../../utils/hapticFeedback';
import type { CommunityPost } from '../../types/tweets.types';
import type { ShareableAttachment } from '../../types/shareableEntity';

/**
 * מסך מגירה — ציוצי קהילה (מיקרו-בלוג של חברי האפליקציה).
 * לא מושך חדשות חיצוניות / X API.
 */
export default function TweetsScreen() {
  const DesignTokens = useDesignTokens();
  const [createOpen, setCreateOpen] = useState(false);
  const [composeAttachment, setComposeAttachment] = useState<ShareableAttachment | null>(null);
  const feedRef = useRef<TweetsFeedHandle | null>(null);

  // שיתוף מהאפליקציה («פרסם בציוצים») — פותח את מסך הכתיבה עם הכרטיס מצורף
  const route = useRoute();
  const navigation = useNavigation();
  const routeParams = route.params as
    | { composeAttachment?: ShareableAttachment; composeKey?: number; highlightPostId?: string; highlightKey?: number }
    | undefined;
  // ניווט לציוץ מסוים (מהפרופיל הציבורי / מהתראה) — הפיד גולל אליו ומדגיש
  useEffect(() => {
    const id = routeParams?.highlightPostId;
    if (!id) return;
    // הפיד צריך רגע לעלות בפתיחה ראשונה
    const t = setTimeout(() => feedRef.current?.focusPost(id), 350);
    navigation.setParams({ highlightPostId: undefined, highlightKey: undefined } as never);
    return () => clearTimeout(t);
  }, [routeParams?.highlightPostId, routeParams?.highlightKey, navigation]);
  useEffect(() => {
    const att = routeParams?.composeAttachment;
    if (!att) return;
    setComposeAttachment(att);
    setCreateOpen(true);
    navigation.setParams({ composeAttachment: undefined, composeKey: undefined } as never);
  }, [routeParams?.composeKey, routeParams?.composeAttachment, navigation]);

  const openCreate = useCallback(() => {
    void HapticFeedback.impactLight();
    setCreateOpen(true);
  }, []);

  const closeCreate = useCallback(() => {
    setCreateOpen(false);
    setComposeAttachment(null);
  }, []);

  const handleCreated = useCallback((post: CommunityPost) => {
    feedRef.current?.prependPost(post);
  }, []);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        createBtn: {
          width: DRAWER_MENU_BUTTON_SIZE,
          height: DRAWER_MENU_BUTTON_SIZE,
          borderRadius: DRAWER_MENU_BUTTON_SIZE / 2,
          backgroundColor: DesignTokens.colors.primary.main,
          alignItems: 'center',
          justifyContent: 'center',
        },
      }),
    [DesignTokens]
  );

  // search: a sheet; a result opens the post with its replies (after the search sheet has closed)
  const [searchOpen, setSearchOpen] = useState(false);
  const [openPost, setOpenPost] = useState<CommunityPost | null>(null);

  const createButton = (
    // the shared round button: green brand → green-tinted Liquid Glass, like the + in the journal / news
    <DayNavBlurButton
      onPress={openCreate}
      size={DRAWER_MENU_BUTTON_SIZE}
      style={{ backgroundColor: DesignTokens.colors.primary.main }}
      accessibilityLabel={i18n.t('auto.screens__Tweets__TweetsScreen.s1')}
    >
      <Ionicons name="add" size={26} color="#FFFFFF" />
    </DayNavBlurButton>
  );
  const headerButtons = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <DayNavBlurButton
        onPress={() => setSearchOpen(true)}
        size={DRAWER_MENU_BUTTON_SIZE}
        accessibilityLabel={i18n.t('auto.screens__Tweets__TweetsSearchSheet.title')}
      >
        <Ionicons name="search" size={22} color={DesignTokens.colors.text.primary} />
      </DayNavBlurButton>
      {createButton}
    </View>
  );

  return (
    <NewsScreenShell title={i18n.t('auto.screens__Tweets__TweetsScreen.s2')} headerRight={headerButtons}>
      <TweetsFeed handleRef={feedRef} />
      <CreateCommunityPostSheet
        visible={createOpen}
        onClose={closeCreate}
        onCreated={handleCreated}
        initialAttachment={composeAttachment}
      />
      <TweetsSearchSheet
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenPost={(post) => {
          setSearchOpen(false);
          setTimeout(() => setOpenPost(post), 380);
        }}
      />
      <PostRepliesSheet visible={!!openPost} post={openPost} onClose={() => setOpenPost(null)} />
    </NewsScreenShell>
  );
}
