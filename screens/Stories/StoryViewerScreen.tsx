// expo-status-bar (לא StatusBar של RN): תואם מחזור החיים מבוסס scene של SDK 58 — ה-API הישן קרס בפרודקשן
import { StatusBar } from 'expo-status-bar';
import { LiquidGlassView } from '../../components/ui/liquidGlass';
import { GlassBackdrop, glassBg } from '../../components/ui/GlassBackdrop';
import { GlassFill } from '../../components/chat/addStory/storyEditorParts';
import { StoryErrorBoundary } from '../../components/stories/StoryErrorFallback';
import { ROOT_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
/**
 * צופה הסטוריז — מסך ניווט (transparentModal בסטאק הראשי).
 *
 * מבנה (נבנה מחדש):
 *  • נתונים: בכניסה — שאילתה אחת לכל המשתמשים בשורה (getStoriesForUsers), URL חתום מהשרת.
 *    בלי קאש מקומי, בלי טעינה לפי משתמש תוך כדי מעבר.
 *  • מעבר בין משתמשים: קוביה (כמו באינסטגרם). כל משתמש הוא «פאה» עם key קבוע (userId),
 *    והמיקום שלה נגזר רק מ-p (אינדקס משתמש רציף). השכן שנכנס הוא אותו רכיב שנשאר על המסך —
 *    בלי טעינה מחדש ובלי הבהוב. החלפת המשתמש הנוכחי ב-state לא מזיזה שום פאה.
 *  • מעבר אוטומטי למשתמש הבא (סוף הסטוריז / הקשה) — אותה אנימציית קוביה.
 *  • שום דבר שנראה לא תלוי באנימציה: במנוחה כל הפאות בלי טרנספורם, והפאה הנוכחית מרונדרת אחרונה (למעלה).
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { discardPendingStory, getPendingStories, localUriForStoryMedia } from '../../lib/pendingStories';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { RouteProp, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { Image, Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { CloudOff, Eye, Images, MoreHorizontal, Trash2, User, X } from '../../components/ui/icons';
import { appLocale } from '../../lib/i18n/locale';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, {
  cancelAnimation,
  Easing,
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useAuth } from '../../context/AuthContext';
import {
  UserStory,
  StoryViewer as StoryViewerRow,
  StoryReaction,
  getStoriesForUsers,
  peekStoriesCache,
  markStoryViewed,
  deleteStory,
  reactToStory,
  getMyStoryReaction,
  getStoryViewers,
  getStoryReactions,
} from '../../services/storiesService';
import { getStoryViewerUser, StoryViewerParams } from '../../lib/storyViewerSession';
import { logger } from '../../utils/logger';
import { APP_TYPE } from '../../components/ui/appType';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { InlineAppDialog } from '../../components/ui/InlineAppDialog';
import { UserBadges, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import { chatPalette } from '../../components/chat/chatDesignTokens';
import {
  STORY_DURATION_MS,
  STORY_MEDIA_STALL_MS,
  STORY_REACTION_EMOJIS,
  STORY_SCREEN_HEIGHT as H,
  STORY_SCREEN_WIDTH as W,
  STORY_VIDEO_MAX_MS,
  formatStoryTime,
  isPlayableMediaUri,
  resolveStoryIndex,
} from '../../components/stories/storyLayout';
import { StoryImage, StoryOverlays, StoryTextCard, StoryVideo } from '../../components/stories/StoryMedia';
import {
  FlyingEmoji,
  FlyingEmojiItem,
  ProgressBarFill,
  ReactionButton,
  reactStyles,
} from '../../components/stories/StoryChrome';
import { StoryViewersSheet } from '../../components/stories/StoryViewersSheet';
import { openContentActionsOverModal } from '../../components/moderation/contentActions';
import { silent } from '../../utils/silentError';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { blackAlpha, whiteAlpha } from '../../components/ui/designTokensStatic';

/** כרום מעל מדיה (מצלמה / סטורי) — טוקנים קבועים, פריט 44 */
const M = StaticDesignTokens.colors.onMedia;

/** 'forward' = לכיוון אינדקס נמוך (קדימה בשורה), 'back' = אינדקס גבוה */
type Dir = 'forward' | 'back';
type Flags = Record<string, true>;

const addFlag = (id: string) => (m: Flags): Flags => (m[id] ? m : { ...m, [id]: true });

const CUBE_PERSPECTIVE = 1600;
/** זווית מקסימלית — עדינה יותר מקוביה מלאה (90°), כמו באינסטגרם */
const CUBE_MAX_ANGLE = 40;
const SWITCH_MS = 320;

function prefetchStoryImage(story: UserStory | undefined) {
  const url = story?.media_type === 'image' ? story.media_url : null;
  if (!url || !url.startsWith('http')) return;
  ExpoImage.prefetch(url, 'memory').catch(silent('StoryViewerScreen'));
}

const isPendingStoryId = (id: string | null | undefined) => !!id && id.startsWith('pending-');

/**
 * אופטימי: הסטוריז שלי מוצגים מהקובץ המקומי —
 * • שעוד עולים (pendingStories) — כסטורי זמני בסוף הרשימה שלי;
 * • שכבר עלו בסשן הזה — מהקובץ שצולם (בלי להוריד שוב מהשרת).
 */
function withLocalOwnStories(
  map: Record<string, UserStory[]>,
  myId: string | null | undefined,
): Record<string, UserStory[]> {
  if (!myId) return map;
  const mine = (map[myId] ?? []).map((st) => {
    const local = st.media_type !== 'text' ? localUriForStoryMedia(st.media_url) : null;
    return local ? { ...st, media_url: local } : st;
  });
  const pending: UserStory[] = getPendingStories(myId).map((p) => ({
    id: p.id,
    user_id: myId,
    media_type: p.mediaType,
    media_url: p.localUri,
    content: p.content ?? null,
    background_color: p.backgroundColor ?? null,
    created_at: new Date(p.createdAt).toISOString(),
    expires_at: new Date(p.createdAt + 24 * 60 * 60 * 1000).toISOString(),
  }));
  const all = [...mine, ...pending];
  if (!all.length) return map;
  return { ...map, [myId]: all };
}

/** פאה בקוביה: מיקום וסיבוב נגזרים מ-p בלבד (o = (i - p) · W) */
function CubeFace({
  index,
  p,
  children,
}: {
  index: number;
  p: SharedValue<number>;
  children: React.ReactNode;
}) {
  const faceAnim = useAnimatedStyle(() => {
    const o = (index - p.value) * W;
    return {
      // הציר בקצה המשותף עם השכן
      transformOrigin: o >= 0 ? 'left center' : 'right center',
      transform: [
        { perspective: CUBE_PERSPECTIVE },
        { translateX: o },
        { rotateY: `${(o / W) * CUBE_MAX_ANGLE}deg` },
      ],
    };
  });
  const shadeAnim = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.abs(index - p.value)) * 0.3,
  }));
  return (
    <Reanimated.View style={[styles.face, faceAnim]} pointerEvents="box-none">
      {children}
      <Reanimated.View style={[styles.cubeShade, shadeAnim]} pointerEvents="none" />
    </Reanimated.View>
  );
}

/** רשת ביטחון: שגיאת רינדור בצפייה בסטורי — מסך שגיאה עם סגירה במקום קריסה */
export default function StoryViewerScreen() {
  const navigation = useNavigation();
  const close = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);
  return (
    <StoryErrorBoundary onClose={close}>
      <StoryViewerScreenInner />
    </StoryErrorBoundary>
  );
}

function StoryViewerScreenInner() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<{ StoryViewer: StoryViewerParams }, 'StoryViewer'>>();
  const params = route.params;
  const insets = useSafeAreaInsets();
  const designTokens = useDesignTokens();
  const { user } = useAuth();
  const isFocused = useIsFocused();

  const requestedIds = useMemo(() => (Array.isArray(params?.userIds) ? params.userIds : []), [params?.userIds]);

  /* ── נתונים: מהקאש מיד (נטען מראש מהשורה + הסטוריז שלי מקומית), ואז רענון מהשרת ── */
  const [storiesMap, setStoriesMap] = useState<Record<string, UserStory[]> | null>(() => {
    const cached: Record<string, UserStory[]> = {};
    for (const id of requestedIds) {
      const hit = peekStoriesCache(id);
      if (hit?.length) cached[id] = hit;
    }
    const map = withLocalOwnStories(cached, user?.id);
    // בלי הסטוריז של משתמש ההתחלה בקאש — מחכים לשרת (אחרת היה נפתח על משתמש אחר)
    return map[params?.startUserId ?? '']?.length ? map : null;
  });
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    let alive = true;
    const t0 = Date.now();
    if (__DEV__) console.log('[story] viewer mounted, loading', requestedIds.length, 'users');
    getStoriesForUsers(requestedIds)
      .then((serverMap) => {
        const map = withLocalOwnStories(serverMap, user?.id);
        if (__DEV__) {
          console.log('[story] loaded in', Date.now() - t0, 'ms', Object.fromEntries(Object.entries(map).map(([k, v]) => [k.slice(0, 8), v.length])));
        }
        if (!alive) return;
        setStoriesMap(map);
        for (const list of Object.values(map)) {
          prefetchStoryImage(list[0]);
          prefetchStoryImage(list[list.length - 1]);
        }
      })
      .catch((e) => {
        logger.error('StoryViewerScreen', 'Failed to load stories', e);
        if (alive) {
          // גם בלי רשת — הסטוריז שלי שעוד עולים מוצגים מהקובץ המקומי
          const local = withLocalOwnStories({}, user?.id);
          setLoadError(Object.keys(local).length === 0);
          setStoriesMap(local);
        }
      });
    return () => {
      alive = false;
    };
  }, [requestedIds]);

  // רק משתמשים שיש להם סטוריז פעילים (הסדר כמו בשורה: [ישן … «שלי»])
  const userIds = useMemo(
    () => (storiesMap ? requestedIds.filter((id) => (storiesMap[id]?.length ?? 0) > 0) : []),
    [storiesMap, requestedIds],
  );

  /* ── מיקום ── */
  const [cur, setCur] = useState(0);
  const [storyIndex, setStoryIndex] = useState(0);
  const p = useSharedValue(0);
  const curSV = useSharedValue(0);
  const countSV = useSharedValue(0);
  const startedRef = useRef(false);

  // ברגע שהנתונים הגיעו — משתמש ההתחלה
  useLayoutEffect(() => {
    if (!storiesMap || startedRef.current) return;
    startedRef.current = true;
    const start = Math.max(0, userIds.indexOf(params?.startUserId ?? ''));
    const list = storiesMap[userIds[start]] ?? [];
    setCur(start);
    setStoryIndex(resolveStoryIndex(list.length, params?.startStoryIndex ?? 0));
    p.value = start;
  }, [storiesMap, userIds, params?.startUserId, params?.startStoryIndex, p]);

  // הרשימה מהשרת יכולה להוסיף משתמשים שלא היו בקאש — נשארים על אותו משתמש (האינדקס שלו זז)
  const shownUserRef = useRef<string | undefined>(undefined);
  const prevUserIdsRef = useRef(userIds);
  useLayoutEffect(() => {
    const listChanged = prevUserIdsRef.current !== userIds && prevUserIdsRef.current.length > 0;
    prevUserIdsRef.current = userIds;
    const shown = shownUserRef.current;
    if (listChanged && shown && userIds[cur] !== shown) {
      const idx = userIds.indexOf(shown);
      if (idx >= 0) {
        setCur(idx);
        p.value = idx;
        return;
      }
    }
    shownUserRef.current = userIds[cur];
  }, [userIds, cur, p]);

  useLayoutEffect(() => {
    curSV.value = cur;
    countSV.value = userIds.length;
  }, [cur, userIds.length, curSV, countSV]);

  const currentUserId = userIds[cur];
  const stories = (currentUserId && storiesMap?.[currentUserId]) || undefined;
  const safeStoryIndex = resolveStoryIndex(stories?.length ?? 0, storyIndex);
  const currentStory: UserStory | undefined = stories?.[safeStoryIndex];
  const isOwnStory = !!currentUserId && currentUserId === user?.id;

  const curRef = useRef(cur);
  curRef.current = cur;
  const storyIndexRef = useRef(safeStoryIndex);
  storyIndexRef.current = safeStoryIndex;
  const storiesLenRef = useRef(stories?.length ?? 0);
  storiesLenRef.current = stories?.length ?? 0;
  const userIdsRef = useRef(userIds);
  userIdsRef.current = userIds;
  const storiesMapRef = useRef(storiesMap);
  storiesMapRef.current = storiesMap;

  /** הסטורי שמוצג בפאה של משתמש i: הנוכחי — לפי המצב; קדימה (שמאל) — הראשון; אחורה (ימין) — האחרון */
  const faceStoryIndex = useCallback(
    (i: number): number => {
      if (i === cur) return safeStoryIndex;
      const len = storiesMap?.[userIds[i]]?.length ?? 0;
      return i < cur ? 0 : Math.max(0, len - 1);
    },
    [cur, safeStoryIndex, storiesMap, userIds],
  );

  /* ── סגירה / מעבר ── */
  const closingRef = useRef(false);
  const close = useCallback(() => {
    if (__DEV__) console.log('[story] close', { closing: closingRef.current, canGoBack: navigation.canGoBack() });
    if (closingRef.current) return;
    closingRef.current = true;
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);

  const [switching, setSwitching] = useState(false);
  const restartTokenRef = useRef(0);
  const [restartTick, setRestartTick] = useState(0);

  /** סוף המעבר: המשתמש החדש הופך לנוכחי. p כבר על היעד — אף פאה לא זזה */
  const commitUser = useCallback((target: number) => {
    const ids = userIdsRef.current;
    if (target < 0 || target >= ids.length) {
      setSwitching(false);
      return;
    }
    const len = storiesMapRef.current?.[ids[target]]?.length ?? 0;
    const forward = target < curRef.current;
    setCur(target);
    setStoryIndex(forward ? 0 : Math.max(0, len - 1));
    setSwitching(false);
  }, []);

  /** מעבר מונפש למשתמש שכן (הקשה / סוף הסטוריז) */
  const animateToUser = useCallback((target: number) => {
    if (target < 0 || target >= userIdsRef.current.length) return;
    setSwitching(true);
    p.value = withTiming(target, { duration: SWITCH_MS, easing: Easing.out(Easing.cubic) }, (fin) => {
      if (fin) runOnJS(commitUser)(target);
      else runOnJS(setSwitching)(false);
    });
  }, [p, commitUser]);

  /**
   * שורת הסטוריז: [ישן … «שלי»]. קדימה = אינדקס נמוך יותר; בסוף (אינדקס 0) — סגירה.
   * אחורה למשתמש קודם → הסטורי האחרון שלו.
   */
  const goNext = useCallback(() => {
    const sIdx = storyIndexRef.current;
    if (sIdx < storiesLenRef.current - 1) {
      setStoryIndex(sIdx + 1);
    } else if (curRef.current > 0) {
      animateToUser(curRef.current - 1);
    } else {
      close();
    }
  }, [animateToUser, close]);

  const goPrev = useCallback(() => {
    const sIdx = storyIndexRef.current;
    if (sIdx > 0) {
      setStoryIndex(sIdx - 1);
    } else if (curRef.current < userIdsRef.current.length - 1) {
      animateToUser(curRef.current + 1);
    } else {
      // הסטורי הראשון של המשתמש האחרון — מתחילים אותו מחדש
      restartTokenRef.current += 1;
      setRestartTick((t) => t + 1);
    }
  }, [animateToUser]);
  const goNextRef = useRef(goNext);
  goNextRef.current = goNext;
  const goPrevRef = useRef(goPrev);
  goPrevRef.current = goPrev;

  // הסטורי הבא אצל אותו משתמש
  useEffect(() => {
    prefetchStoryImage(stories?.[safeStoryIndex + 1]);
  }, [stories, safeStoryIndex]);

  /* ── מצב המדיה (לפי מזהה סטורי) ── */
  const [loaded, setLoaded] = useState<Flags>({});
  const [failed, setFailed] = useState<Flags>({});
  const [stalled, setStalled] = useState<Flags>({});
  const [videoDurMs, setVideoDurMs] = useState<Record<string, number>>({});

  const storyId = currentStory?.id ?? null;
  const isMedia = currentStory?.media_type === 'image' || currentStory?.media_type === 'video';
  const playable = isMedia && isPlayableMediaUri(currentStory?.media_url);
  const mediaLoaded = !!storyId && !!loaded[storyId];
  const mediaFailed = !!storyId && (!!failed[storyId] || (isMedia && !playable));
  const canRun = !!currentStory && (
    currentStory.media_type === 'text' || mediaLoaded || mediaFailed || !!stalled[storyId!]
  );
  const showMediaSpinner = !!currentStory && playable && !mediaLoaded && !mediaFailed;

  useEffect(() => {
    if (!storyId || !showMediaSpinner) return;
    const t = setTimeout(() => setStalled(addFlag(storyId)), STORY_MEDIA_STALL_MS);
    return () => clearTimeout(t);
  }, [storyId, showMediaSpinner]);

  // הטבעת על המדיה רק אם הטעינה באמת מתעכבת — מהקאש התמונה מגיעה לפני כן ואין הבהוב
  const [spinnerDue, setSpinnerDue] = useState(false);
  useEffect(() => {
    setSpinnerDue(false);
    if (!showMediaSpinner) return;
    const t = setTimeout(() => setSpinnerDue(true), 600);
    return () => clearTimeout(t);
  }, [storyId, showMediaSpinner]);

  /* ── עצירה ── */
  const [holdPaused, setHoldPaused] = useState(false);
  const [dragPaused, setDragPaused] = useState(false);
  const [viewersSheetOpen, setViewersSheetOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ visible: boolean; error?: string }>({ visible: false });
  const [deleting, setDeleting] = useState(false);
  const [moderationOpen, setModerationOpen] = useState(false);
  const paused =
    holdPaused || dragPaused || switching || viewersSheetOpen || confirmDelete.visible || moderationOpen || !isFocused;

  /* ── התקדמות: טיימר JS קובע את המעבר; Reanimated רק מצייר את הפסים ── */
  const progress = useSharedValue(0);
  const runRef = useRef<{ id: string | null; remaining: number; token: number }>({ id: null, remaining: 0, token: 0 });
  const duration = currentStory?.media_type === 'video' && !mediaFailed
    ? (storyId && videoDurMs[storyId]) || STORY_VIDEO_MAX_MS
    : STORY_DURATION_MS;
  const isVideoPlaying = currentStory?.media_type === 'video' && playable && !mediaFailed;

  useEffect(() => {
    if (!storyId || !canRun) {
      cancelAnimation(progress);
      progress.value = safeStoryIndex;
      return;
    }
    const run = runRef.current;
    if (run.id !== storyId || run.token !== restartTokenRef.current) {
      runRef.current = { id: storyId, remaining: duration, token: restartTokenRef.current };
      progress.value = safeStoryIndex;
    }
    if (paused) return;
    const remaining = Math.max(50, runRef.current.remaining);
    const startedAt = Date.now();
    progress.value = withTiming(safeStoryIndex + 1, { duration: remaining, easing: Easing.linear });
    // וידאו: playToEnd מעביר; הטיימר רק גיבוי
    const timer = setTimeout(() => goNextRef.current(), remaining + (isVideoPlaying ? 1500 : 0));
    return () => {
      clearTimeout(timer);
      cancelAnimation(progress);
      if (runRef.current.id === storyId) {
        runRef.current.remaining = remaining - (Date.now() - startedAt);
      }
    };
  }, [storyId, canRun, paused, duration, safeStoryIndex, isVideoPlaying, restartTick, progress]);

  // סימון כנצפה — גם בסטורי שלי (כדי שהטבעת תתעדכן); אני מסונן מרשימת הצופים
  useEffect(() => {
    if (!storyId || !user?.id || isPendingStoryId(storyId)) return;
    markStoryViewed(storyId, user.id).catch(silent('StoryViewerScreen'));
  }, [storyId, user?.id]);

  /* ── ריאקציות ── */
  const [myReaction, setMyReaction] = useState<string | null>(null);
  const [flyingEmojis, setFlyingEmojis] = useState<FlyingEmoji[]>([]);
  const [barWidth, setBarWidth] = useState<number>(W - 60);
  const flyingIdRef = useRef(0);

  useEffect(() => {
    setFlyingEmojis([]);
    if (!storyId || !user?.id || isOwnStory) {
      setMyReaction(null);
      return;
    }
    let cancelled = false;
    getMyStoryReaction(storyId, user.id).then((r) => {
      if (!cancelled) setMyReaction(r?.emoji || null);
    }).catch(silent('StoryViewerScreen'));
    return () => { cancelled = true; };
  }, [storyId, user?.id, isOwnStory]);

  const removeFlying = useCallback((id: number) => {
    setFlyingEmojis((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleReactionPress = useCallback((emoji: string, index: number) => {
    if (!storyId || !user?.id || isOwnStory) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(silent('StoryViewerScreen'));
    const slotWidth = barWidth / STORY_REACTION_EMOJIS.length;
    const startX = slotWidth * (index + 0.5) - barWidth / 2;
    const id = ++flyingIdRef.current;
    setFlyingEmojis((prev) => [...prev, { id, emoji, startX }]);
    setMyReaction(emoji);
    reactToStory(storyId, user.id, emoji)
      .then((err) => {
        if (err) logger.debug('StoryViewerScreen', `reactToStory: ${err}`);
        else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(silent('StoryViewerScreen'));
      })
      .catch((e) => logger.debug('StoryViewerScreen', 'reactToStory exception', e));
  }, [storyId, user?.id, isOwnStory, barWidth]);

  /* ── צפיות / ריאקציות (סטורי שלי) ── */
  type ViewerWithReaction = StoryViewerRow & { emoji?: string | null };
  type ReactionRow = StoryReaction & { user: StoryViewerRow['user'] };
  const [viewersTab, setViewersTab] = useState<'viewers' | 'reactions'>('viewers');
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersList, setViewersList] = useState<ViewerWithReaction[]>([]);
  const [reactionsList, setReactionsList] = useState<ReactionRow[]>([]);

  const loadViewersAndReactions = useCallback(async (id: string) => {
    setViewersLoading(true);
    try {
      const [viewers, reactions] = await Promise.all([getStoryViewers(id), getStoryReactions(id)]);
      const reactionByUser = new Map(reactions.map((r) => [r.reactor_id, r.emoji]));
      setViewersList(
        viewers
          .filter((v) => v.viewer_id !== user?.id)
          .map((v) => ({ ...v, emoji: reactionByUser.get(v.viewer_id) ?? null })),
      );
      setReactionsList(reactions as ReactionRow[]);
    } catch (e) {
      logger.debug('StoryViewerScreen', 'loadViewersAndReactions failed', e);
    } finally {
      setViewersLoading(false);
    }
  }, [user?.id]);

  const openViewersSheet = useCallback(() => {
    if (!storyId || !isOwnStory || isPendingStoryId(storyId)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(silent('StoryViewerScreen'));
    setViewersTab('viewers');
    setViewersSheetOpen(true);
    void loadViewersAndReactions(storyId);
  }, [storyId, isOwnStory, loadViewersAndReactions]);

  const closeViewersSheet = useCallback(() => setViewersSheetOpen(false), []);

  useEffect(() => {
    setViewersSheetOpen(false);
  }, [storyId]);

  /* ── מחיקה ── */
  const openDeleteConfirm = useCallback(() => {
    if (!currentStory || !user?.id) return;
    setConfirmDelete({ visible: true });
  }, [currentStory, user?.id]);

  const closeDeleteConfirm = useCallback(() => setConfirmDelete({ visible: false }), []);

  const confirmDeleteStory = useCallback(async () => {
    if (!currentStory || !user?.id || !currentUserId || !storiesMap) return;
    setDeleting(true);
    try {
      // סטורי שעוד עולה — ביטול ההעלאה המקומית במקום מחיקה בשרת
      if (isPendingStoryId(currentStory.id)) discardPendingStory(currentStory.id);
      else await deleteStory(currentStory.id, user.id);
      setConfirmDelete({ visible: false });
      const remaining = (storiesMap[currentUserId] ?? []).filter((s) => s.id !== currentStory.id);
      const nextMap = { ...storiesMap, [currentUserId]: remaining };
      if (remaining.length > 0) {
        setStoriesMap(nextMap);
        setStoryIndex(Math.min(storyIndexRef.current, remaining.length - 1));
        return;
      }
      // לא נשארו סטוריז למשתמש — עוברים לשכן (או סוגרים)
      const nextIds = requestedIds.filter((id) => (nextMap[id]?.length ?? 0) > 0);
      if (nextIds.length === 0) {
        close();
        return;
      }
      const nextCur = Math.min(cur, nextIds.length - 1);
      setStoriesMap(nextMap);
      setCur(nextCur);
      setStoryIndex(0);
      p.value = nextCur;
    } catch (err) {
      logger.error('StoryViewerScreen', 'Delete failed', err);
      setConfirmDelete({ visible: true, error: i18n.t('auto.screens__Stories__StoryViewerScreen.s1') });
    } finally {
      setDeleting(false);
    }
  }, [currentStory, user?.id, currentUserId, storiesMap, requestedIds, cur, close, p]);

  /* ── מחוות ── */
  const dragY = useSharedValue(0);

  const requestClose = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(silent('StoryViewerScreen'));
    close();
  }, [close]);

  const endDrag = useCallback(() => {
    if (!closingRef.current) setDragPaused(false);
  }, []);

  const handleTap = useCallback((x: number) => {
    // אזורים קלאסיים (מיכל LTR): שמאל 2/3 = הבא, ימין 1/3 = הקודם
    if (x < (W * 2) / 3) goNextRef.current();
    else goPrevRef.current();
  }, []);

  const swipeHaptic = useCallback(() => {
    void Haptics.selectionAsync().catch(silent('StoryViewerScreen'));
    setSwitching(true);
  }, []);

  const gesture = useMemo(() => {
    const dismissPan = Gesture.Pan()
      .activeOffsetY(14)
      .failOffsetX([-16, 16])
      .onStart(() => {
        'worklet';
        runOnJS(setDragPaused)(true);
      })
      .onUpdate((e) => {
        'worklet';
        dragY.value = Math.max(0, e.translationY);
      })
      .onEnd((e) => {
        'worklet';
        if (dragY.value > 120 || e.velocityY > 900) {
          dragY.value = withTiming(H * 0.6, { duration: 220, easing: Easing.in(Easing.cubic) });
          runOnJS(close)();
        } else {
          dragY.value = withSpring(0, { damping: 20, stiffness: 240, mass: 0.6 });
        }
      })
      .onFinalize(() => {
        'worklet';
        runOnJS(endDrag)();
      });

    // גרירה ימינה = השכן משמאל (אינדקס נמוך = קדימה); שמאלה = השכן מימין (אחורה)
    const swipePan = Gesture.Pan()
      .activeOffsetX([-16, 16])
      .failOffsetY([-14, 14])
      .onStart(() => {
        'worklet';
        runOnJS(setDragPaused)(true);
      })
      .onUpdate((e) => {
        'worklet';
        const c = curSV.value;
        const t = e.translationX;
        const canFwd = c > 0;
        const canBack = c < countSV.value - 1;
        const blocked = (t > 0 && !canFwd) || (t < 0 && !canBack);
        const dx = blocked ? t * 0.2 : Math.max(-W, Math.min(W, t));
        p.value = c - dx / W;
      })
      .onEnd((e) => {
        'worklet';
        const c = curSV.value;
        const t = e.translationX;
        const v = e.velocityX;
        let target = c;
        if (c > 0 && t > 0 && (t > W * 0.3 || v > 800)) target = c - 1;
        else if (c < countSV.value - 1 && t < 0 && (t < -W * 0.3 || v < -800)) target = c + 1;
        if (target !== c) {
          runOnJS(swipeHaptic)();
          p.value = withTiming(target, { duration: 260, easing: Easing.out(Easing.cubic) }, (fin) => {
            if (fin) runOnJS(commitUser)(target);
            else runOnJS(setSwitching)(false);
          });
        } else {
          p.value = withSpring(c, { damping: 22, stiffness: 260, mass: 0.6 });
        }
      })
      .onFinalize(() => {
        'worklet';
        runOnJS(endDrag)();
      });

    const longPress = Gesture.LongPress()
      .minDuration(180)
      .maxDistance(24)
      .onStart(() => {
        'worklet';
        runOnJS(setHoldPaused)(true);
      })
      .onFinalize(() => {
        'worklet';
        runOnJS(setHoldPaused)(false);
      });

    const tap = Gesture.Tap()
      .maxDuration(400)
      .onEnd((e, success) => {
        'worklet';
        if (success) runOnJS(handleTap)(e.x);
      });

    return Gesture.Race(dismissPan, swipePan, Gesture.Exclusive(longPress, tap));
  }, [dragY, p, curSV, countSV, close, endDrag, commitUser, swipeHaptic, handleTap]);

  // משיכה למטה: כל הבמה קטנה ויורדת (ערכי ההתחלה = מצב רגיל וגלוי)
  const stageAnim = useAnimatedStyle(() => {
    const d = Math.min(1, dragY.value / H);
    return {
      borderRadius: d > 0 ? 18 : 0,
      transform: [{ translateY: dragY.value }, { scale: 1 - d * 0.25 }],
    };
  });
  // הכפתורים התחתונים דועכים בזמן סיבוב (במנוחה — גלויים גם בלי אנימציה)
  const chromeAnim = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, Math.abs(p.value - curSV.value) * 4),
  }));
  const backdropAnim = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, dragY.value / (H * 0.5)) * 0.9,
  }));

  /* ── רינדור ── */
  const userInfo = (id: string) => {
    const u = getStoryViewerUser(id)?.user;
    return { name: u?.display_name || u?.full_name || i18n.t('auto.screens__Stories__StoryViewerScreen.s2'), avatar: u?.profile_picture ?? null };
  };

  /** מדיה של סטורי — אותו רכיב לפאה פעילה ולשכנה (key לפי סטורי → בלי טעינה מחדש במעבר) */
  const renderStoryMedia = (story: UserStory, active: boolean) => {
    if (story.media_type === 'text') {
      return <StoryTextCard key={story.id} content={story.content} backgroundColor={story.background_color} />;
    }
    const uri = story.media_url ?? '';
    if (!isPlayableMediaUri(uri)) return null;
    const sid = story.id;
    if (story.media_type === 'image') {
      return (
        <StoryImage
          key={sid}
          uri={uri}
          content={story.content}
          onLoad={() => {
            if (__DEV__) console.log('[story] image loaded', sid.slice(0, 8));
            setLoaded(addFlag(sid));
          }}
          onError={(e?: unknown) => {
            if (__DEV__) console.log('[story] image error', sid.slice(0, 8), String((e as { error?: string })?.error ?? e));
            setFailed(addFlag(sid));
          }}
        />
      );
    }
    // וידאו רק בפאה הפעילה (שכן — רקע שחור עד שנכנסים)
    if (!active) return null;
    return (
      <StoryVideo
        key={sid}
        uri={uri}
        content={story.content}
        paused={paused}
        onReady={(ms) => {
          if (ms > 0) setVideoDurMs((m) => (m[sid] ? m : { ...m, [sid]: ms }));
          setLoaded(addFlag(sid));
        }}
        onEnd={() => {
          if (storyIndexRef.current === safeStoryIndex && curRef.current === cur) goNextRef.current();
        }}
        onError={() => setFailed(addFlag(sid))}
      />
    );
  };

  const renderHeader = (id: string, story: UserStory | undefined, active: boolean) => {
    const { name, avatar } = userInfo(id);
    const list = storiesMap?.[id] ?? [];
    return (
      <LinearGradient
        colors={[M.scrimStrong, blackAlpha(0.3), blackAlpha(0)]}
        locations={[0, 0.6, 1]}
        style={[styles.topGradient, { paddingTop: insets.top + 10 }]}
        pointerEvents="none"
      >
        <View style={styles.progressRow}>
          {list.map((_, idx, arr) => {
            const i = arr.length - 1 - idx;
            return active ? (
              <ProgressBarFill key={`${id}-${i}`} index={i} progress={progress} />
            ) : (
              <StaticBar key={`${id}-${i}`} filled={i < faceStoryIndex(userIds.indexOf(id))} />
            );
          })}
        </View>

        <View style={styles.header} pointerEvents="box-none">
          {/* ויזואלי בלבד — הלחיצה בשכבת הכפתורים מחוץ למחוות */}
          <View style={[styles.closeBtn, LiquidGlassView ? styles.closeBtnGlass : null]}>
            <GlassFill />
            <X size={20} color={M.text} strokeWidth={2} />
          </View>

          <View style={styles.headerInfo} pointerEvents="none">
            <Text style={styles.headerTime}>{story?.created_at ? formatStoryTime(story.created_at) : ''}</Text>
            <UserBadges userId={id} interactive={false} size={badgeSizeForLineHeight(20)} style={styles.headerBadges} />
            <Text style={styles.headerName} numberOfLines={1}>{name}</Text>
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.headerAvatar} />
            ) : (
              <View style={[styles.headerAvatar, styles.headerAvatarPlaceholder]}>
                <User size={18} color={whiteAlpha(0.7)} strokeWidth={2} />
              </View>
            )}
          </View>
        </View>
      </LinearGradient>
    );
  };

  const renderBottom = () => {
    if (!currentStory) return null;
    if (isOwnStory) {
      return (
        <LinearGradient
          colors={[blackAlpha(0), StaticDesignTokens.colors.onMedia.scrimHalf]}
          style={[styles.bottomGradient, { paddingBottom: insets.bottom + 20 }]}
          pointerEvents="box-none"
        >
          <View style={styles.bottomActions} pointerEvents="box-none">
            <TouchableOpacity
              style={[styles.viewersPill, { backgroundColor: designTokens.colors.background.cardSolid }]}
              activeOpacity={0.8}
              onPress={openViewersSheet}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.screens__Stories__StoryViewerScreen.s3')}
            >
              <Text style={[styles.viewersText, { color: designTokens.colors.text.primary }]}>
                {viewersList.length > 0
                  ? `${viewersList.length.toLocaleString(appLocale())} ${i18n.t('auto.screens__Stories__StoryViewerScreen.s3')}`
                  : i18n.t('auto.screens__Stories__StoryViewerScreen.s3')}
              </Text>
              <Eye size={18} color={designTokens.colors.text.primary} strokeWidth={2} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtnRound, { backgroundColor: glassBg(designTokens.colors.background.cardSolid), overflow: 'hidden' }]}
              activeOpacity={0.8}
              onPress={openDeleteConfirm}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.screens__Stories__StoryViewerScreen.s4')}
            >
              <GlassBackdrop interactive radius={24} />
              <Trash2 size={19} color={designTokens.colors.danger.main} strokeWidth={2} />
            </TouchableOpacity>
          </View>
        </LinearGradient>
      );
    }
    return (
      <View style={[reactStyles.wrapper, { bottom: insets.bottom + 12 }]} pointerEvents="box-none">
        <View style={reactStyles.flyLayer} pointerEvents="none">
          {flyingEmojis.map((f) => (
            <FlyingEmojiItem key={f.id} emoji={f.emoji} startX={f.startX} onDone={() => removeFlying(f.id)} />
          ))}
        </View>
        <View
          style={[
            reactStyles.bar,
            { backgroundColor: designTokens.colors.background.cardSolid, borderColor: designTokens.colors.border.divider },
          ]}
          pointerEvents="box-none"
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
        >
          {STORY_REACTION_EMOJIS.map((emoji, i) => (
            <ReactionButton
              key={emoji}
              emoji={emoji}
              isSelected={myReaction === emoji}
              onPress={() => handleReactionPress(emoji, i)}
            />
          ))}
        </View>
      </View>
    );
  };

  const renderFace = (i: number) => {
    const id = userIds[i];
    if (!id) return null;
    const active = i === cur;
    const list = storiesMap?.[id] ?? [];
    const story = list[faceStoryIndex(i)];
    return (
      <CubeFace key={id} index={i} p={p}>
        <View style={styles.mediaLayer} pointerEvents="none">
          {/* רקע: אותה תמונה מטושטשת (כמו בפריוויו המדיה) במקום פסים שחורים */}
          {story?.media_type === 'image' && isPlayableMediaUri(story.media_url) ? (
            <>
              <ExpoImage
                source={{ uri: story.media_url }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                blurRadius={80}
                cachePolicy="memory"
                transition={0}
              />
              <View style={[StyleSheet.absoluteFill, styles.blurDim]} />
            </>
          ) : null}
          {story ? renderStoryMedia(story, active) : null}
          {story && (story.media_type !== 'text') && loaded[story.id] ? <StoryOverlays content={story.content} /> : null}
          {active && showMediaSpinner && spinnerDue && (
            <View style={[styles.center, StyleSheet.absoluteFill]}>
              <ActivityIndicator size="large" color={M.text} />
            </View>
          )}
          {active && mediaFailed && (
            <View style={[styles.center, StyleSheet.absoluteFill]}>
              <CloudOff size={48} color={whiteAlpha(0.4)} strokeWidth={2} />
              <Text style={styles.errorText}>{i18n.t('auto.screens__Stories__StoryViewerScreen.s5')}</Text>
            </View>
          )}
        </View>
        {renderHeader(id, story, active)}
      </CubeFace>
    );
  };

  if (!storiesMap) {
    return (
      <GestureHandlerRootView style={styles.root}>
        <StatusBar hidden />
        {/* בלי טבעת טעינה על השחור — הטעינה קצרה, וטבעת שמהבהבת נראית כמו תקיעה */}
        <Pressable style={[styles.center, styles.emptyRoot]} onPress={close} />

      </GestureHandlerRootView>
    );
  }

  if (userIds.length === 0 || !currentUserId) {
    return (
      <GestureHandlerRootView style={styles.root}>
        <StatusBar hidden />
        <Pressable style={[styles.center, styles.emptyRoot]} onPress={close}>
          {loadError ? <CloudOff size={48} color={whiteAlpha(0.3)} strokeWidth={1.5} /> : <Images size={48} color={whiteAlpha(0.3)} strokeWidth={1.5} />}
          <Text style={styles.emptyText}>{loadError ? i18n.t('auto.screens__Stories__StoryViewerScreen.s6') : i18n.t('auto.screens__Stories__StoryViewerScreen.s7')}</Text>
        </Pressable>
      </GestureHandlerRootView>
    );
  }

  if (__DEV__) {
    console.log('[story] render', {
      cur,
      users: userIds.length,
      story: currentStory?.id?.slice(0, 8),
      type: currentStory?.media_type,
      playable,
      mediaLoaded,
      mediaFailed,
      url: (currentStory?.media_url ?? '').slice(0, 60),
    });
  }

  return (
    <GestureHandlerRootView
      style={styles.root}
      onLayout={__DEV__ ? (e) => console.log('[story] root layout', e.nativeEvent.layout) : undefined}
    >
      <StatusBar hidden />
      <Reanimated.View style={[styles.backdrop, backdropAnim]} pointerEvents="none" />

      <GestureDetector gesture={gesture}>
        <Reanimated.View style={[styles.stage, stageAnim]} collapsable={false}>
          {/* השכנים קודם, הנוכחי אחרון (מעליהם) */}
          {renderFace(cur - 1)}
          {renderFace(cur + 1)}
          {renderFace(cur)}
        </Reanimated.View>
      </GestureDetector>

      {/* כפתורים — מחוץ לאזור המחוות (הקשה עליהם לא מעבירה סטורי). נעלמים בזמן סיבוב הקוביה */}
      <Reanimated.View style={[StyleSheet.absoluteFill, stageAnim]} pointerEvents="box-none">
        <TouchableOpacity
          onPress={requestClose}
          style={[styles.closeHit, { top: insets.top + 10 + 3.5 + 12 - 4 }]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel={i18n.t('auto.screens__Stories__StoryViewerScreen.s8')}
        />
        {!isOwnStory && currentStory && currentUserId ? (
          // דיווח / חסימה על סטורי של משתמש אחר
          <TouchableOpacity
            onPress={() => {
              setModerationOpen(true);
              void openContentActionsOverModal({
                targetType: 'story',
                targetId: String(currentStory.id),
                targetUserId: currentUserId,
                targetName: userInfo(currentUserId).name,
                snapshot: currentStory.media_url ?? null,
              }).finally(() => setModerationOpen(false));
            }}
            style={[styles.moreHit, { top: insets.top + 10 + 3.5 + 12 - 4 }]}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="אפשרויות: דיווח או חסימה"
          >
            {/* Same round chip as the close button — the two top controls read as one set */}
            <View style={[styles.closeBtn, LiquidGlassView ? styles.closeBtnGlass : null]}>
            <GlassFill />
              <MoreHorizontal size={20} color={M.text} strokeWidth={2} />
            </View>
          </TouchableOpacity>
        ) : null}
        <Reanimated.View style={[StyleSheet.absoluteFill, chromeAnim]} pointerEvents="box-none">
          {renderBottom()}
        </Reanimated.View>
      </Reanimated.View>

      {viewersSheetOpen && (
        <StoryViewersSheet
          insetsBottom={insets.bottom}
          insetsTop={insets.top}
          loading={viewersLoading}
          viewers={viewersList}
          reactions={reactionsList}
          tab={viewersTab}
          onChangeTab={setViewersTab}
          onClose={closeViewersSheet}
        />
      )}

      <InlineAppDialog
        visible={confirmDelete.visible}
        title={i18n.t('auto.screens__Stories__StoryViewerScreen.s9')}
        message={confirmDelete.error || i18n.t('auto.screens__Stories__StoryViewerScreen.s10')}
        icon="trash-outline"
        onBackdropPress={deleting ? undefined : closeDeleteConfirm}
        buttons={[
          { text: i18n.t('auto.screens__Stories__StoryViewerScreen.s11'), style: 'destructive', onPress: () => void confirmDeleteStory(), loading: deleting },
          { text: i18n.t('auto.screens__Stories__StoryViewerScreen.s12'), style: 'cancel', onPress: closeDeleteConfirm },
        ]}
      />
    </GestureHandlerRootView>
  );
}

/** פס התקדמות סטטי לפאה שכנה */
function StaticBar({ filled }: { filled: boolean }) {
  return (
    <View style={styles.staticBarTrack}>
      <View style={[styles.staticBarFill, { width: filled ? '100%' : '0%' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // שקוף: השחור מגיע מ-backdrop (דועך במשיכה). direction:ltr — הפריסה כמו בצופה הקודם
  root: {
    flex: 1,
    backgroundColor: 'transparent',
    direction: ROOT_DIR,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: M.base,
  },
  // פאה בקוביה — גלויה במנוחה גם בלי אנימציה (הנוכחית מרונדרת אחרונה, מעל השכנים)
  face: {
    ...StyleSheet.absoluteFill,
    backgroundColor: M.base,
    overflow: 'hidden',
  },
  // הצללה: אטימות בסיס 0 — אם העדכון המונפש לא מגיע למסך היא שקופה ולא מכסה את הסטורי
  cubeShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: M.base,
    opacity: 0,
  },
  blurDim: {
    backgroundColor: blackAlpha(0.35),
  },
  staticBarTrack: {
    flex: 1,
    marginHorizontal: 1.5,
    height: 3.5,
    backgroundColor: whiteAlpha(0.35),
    borderRadius: 2,
    overflow: 'hidden',
  },
  staticBarFill: {
    height: '100%',
    backgroundColor: M.text,
    borderRadius: 1.5,
  },
  stage: {
    flex: 1,
    backgroundColor: M.base,
    overflow: 'hidden',
  },
  mediaLayer: {
    ...StyleSheet.absoluteFill,
    backgroundColor: M.base,
  },
  emptyRoot: {
    backgroundColor: M.base,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    color: whiteAlpha(0.5),
    fontSize: 16,
    marginTop: 12,
  },
  errorText: {
    color: whiteAlpha(0.5),
    marginTop: 8,
    fontSize: 14,
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingHorizontal: 10,
    paddingBottom: 20,
  },
  progressRow: {
    flexDirection: 'row',
    direction: 'ltr',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  headerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-end',
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    marginLeft: 10,
    borderWidth: 1,
    borderColor: whiteAlpha(0.2),
  },
  headerAvatarPlaceholder: {
    backgroundColor: whiteAlpha(0.15),
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerBadges: {
    marginRight: 6,
  },
  // Same type scale as the rest of the app — card title for the name, caption for the time
  headerName: {
    color: M.text,
    fontSize: APP_TYPE.cardTitle.fontSize,
    lineHeight: APP_TYPE.cardTitle.lineHeight,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
    maxWidth: 180,
  },
  headerTime: {
    color: whiteAlpha(0.6),
    ...APP_TYPE.caption,
    fontVariant: ['tabular-nums'],
    marginRight: 8,
  },
  // iOS Liquid Glass: the glass layer replaces the dark disc
  closeBtnGlass: { backgroundColor: 'transparent', overflow: 'hidden' },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: blackAlpha(0.38),
  },
  closeHit: {
    position: 'absolute',
    left: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  moreHit: {
    position: 'absolute',
    left: 58,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingHorizontal: 20,
    paddingTop: 50,
  },
  // צפיות (עין) + מחיקה — שני עיגולים ממורכזים
  bottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 10,
  },
  // Same height as the reactions bar on other people's stories (46 + 6×2 padding ≈ 48–58)
  actionBtnRound: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewersPill: {
    height: 48,
    paddingHorizontal: 20,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  viewersText: { fontSize: 15, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
