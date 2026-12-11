import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { usePremiumAccess } from '../../hooks/usePremiumAccess';
import { GlassBackdrop, useGlassGold } from '../../components/ui/GlassBackdrop';
import { AppSearchField } from '../../components/ui/AppSearchField';
import { CollapsingTitleBar, LargeTitle, useCollapsingBarTop } from '../../components/ui/CollapsingTitleBar';
import { DarkPoolWordmark } from '../../components/ui/DarkPoolBrandMark';
import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
// ============================================
// Chat Groups List Screen - Modern Design (Exact Copy)
// ============================================

import { Image, Image as ExpoImage } from 'expo-image';
import { useToast } from '../../components/ui/Toast';
import React, { useMemo, useEffect, useLayoutEffect, useState, useCallback, useRef } from 'react';
import { Animated, View, FlatList, Text, StyleSheet, TouchableOpacity, Pressable, ScrollView, type ImageSourcePropType } from 'react-native';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { rootNavigationRef } from '../../navigation/rootNavigationRef';
import {
  discardPendingStory,
  getPendingStories,
  onPendingStoryPublished,
  retryPendingStory,
  subscribePendingStories,
  type PendingStory,
} from '../../lib/pendingStories';
import { useSlidingIndicator } from '../../components/ui/SlidingIndicator';
import { SafeAreaView as RNSafeAreaView } from 'react-native-safe-area-context';
import { useTabBarInset, useTabBarContainerInset, useTabBarScrollInset } from '../../navigation/tabBarInset';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { DayNavBlurButton, DRAWER_MENU_BUTTON_SIZE } from '../../components/ui/DayNavBlurButton';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import { MainDrawerScreenHeader } from '../../components/ui/MainDrawerScreenHeader';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { chatGroupDisplayName, groupChatIcon } from '../../assets/chatGroups/groupChatIcons';
import { useChat, useChatActions } from '../../context/ChatContext';
import { useNavigation, useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  dispatchOpenMainDrawer,
  consumePendingOpenMainDrawer,
  type DrawerParentNavigation,
} from '../../navigation/mainDrawerNav';
import { MainDrawerRegistration } from '../../navigation/MainDrawerRegistration';
import { supabase } from '../../lib/supabase';
import { ChatGroup, ChatMemberRole } from '../../types/chat.types';
import { Bell, BellOff, Pin, PinOff } from '../../components/ui/icons';
import ChatListSwipeRow from '../../components/chat/ChatListSwipeRow';
import { getCachedGroupMuteMap, setGroupMuted, subscribeGroupMutes, type GroupMuteMap } from '../../lib/notificationGroupMute';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Search } from '../../components/ui/icons';
import JoinGroupBottomSheet from '../../components/chat/JoinGroupBottomSheet';
import CreateGroupSheet from '../../components/chat/CreateGroupSheet';
import { ChatSheetEmptyState, ChatSheetTopoHeader } from '../../components/chat/ChatBottomSheet';
import BottomSheet from '../../components/ui/BottomSheet/BottomSheet';
import { ChatSearchResult } from '../../types/chat.types';
import { openStoryViewer } from '../../lib/storyViewerSession';
import StoryAvatarRing from '../../components/chat/StoryAvatarRing';
import { getUsersWithStories, prefetchStoriesForUsers, StoryWithUser } from '../../services/storiesService';
import { queryClient } from '../../lib/queryClient';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { schedulePrefetchChatMessages, warmChatGroupFromDisk, warmChatGroupOnPress } from '../../services/appPrefetch';
import { chatGroupOpenParams, type ChatOpenHint } from '../../lib/chatOpenPrime';
import { lockAndroidChatSoftInput } from '../../components/chat/androidChatKeyboard';
import { logger } from '../../utils/logger';
import { getChatMessagePreview } from '../../utils/chatMessagePreview';
import { isUsableChatDisplayName } from '../../lib/chatMessageIdentity';
import { isAnnouncementGroup } from '../../utils/isAnnouncementGroup';
import { getMyPinnedGroups, setGroupPinned, toggleGroupMute as toggleGroupMuteRemote } from '../../services/chat/chatGroupService';
import { showAppDialog, legacyAlert } from '../../utils/appDialog';
import { HapticFeedback, triggerDrawerMenuHaptic } from '../../utils/hapticFeedback';
import { ChatSessionBackdrop } from '../../components/chat/ChatSessionBackdrop';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';
import { SkeletonBox, SkeletonLine } from '../../components/ui/SkeletonLoader';
import { RefreshRing, useRefreshRing } from '../../components/ui/RefreshRing';
import { EmptyState } from '../../components/ui/EmptyState';
import { maybeAskForPushPermission } from '../../components/notifications/pushPrimer';
import type { ScrollViewInstance, TextInputInstance } from 'react-native';
import { silent } from '../../utils/silentError';
import { createStyles, HP } from './chatGroupsListStyles';

import { PURE_WHITE, lossRedAlpha } from '../../components/ui/designTokensStatic';
// RTL is configured once inside the component via useEffect (not at module level)

// Tab types
type TabType = 'all' | 'unread' | 'mentions';

interface GroupWithMembership extends Omit<ChatGroup, 'my_role'> {
  is_member: boolean;
  my_membership_id?: string;
  my_role?: ChatGroup['my_role'];
  last_message?: {
    content: string;
    sender_name: string;
    created_at: string;
    message_type?: string;
  } | null;
}


function contextGroupsToListRows(groups: ChatGroup[]): GroupWithMembership[] {
  return groups.map((cg) => {
    const hasPreview =
      cg.last_message_preview != null && String(cg.last_message_preview).length > 0;
    const hasActivity = Boolean(cg.last_message_at);
    return {
      ...cg,
      is_member: true,
      my_role: cg.my_role,
      last_message:
        hasPreview || hasActivity
          ? {
              content: hasPreview ? String(cg.last_message_preview) : '',
              sender_name: cg.last_message_sender_name || '',
              created_at: cg.last_message_at || '',
              message_type: cg.last_message_type,
            }
          : undefined,
    };
  });
}

function avatarUri(source: ImageSourcePropType | null): string | null {
  if (source && typeof source === 'object' && 'uri' in source && typeof source.uri === 'string') {
    return source.uri;
  }
  return null;
}

const GROUP_ICONS: { [key: string]: keyof typeof Ionicons.glyphMap } = {
  'הכרזות': 'megaphone',
  'דיונים - כללי': 'chatbubbles',
  'דיונים - כללי 🗣️': 'chatbubbles',
  'שאלות תשובות': 'help-circle',
  'שאלות תשובות ⁉️🗣️': 'help-circle',
  'שאלות ותשובות בשוק': 'help-circle',
  'דיוני - פניסטוקס': 'trending-up',
  'דיוני - פניסטוקס 🚨🗣️': 'trending-up',
  'סווינגים והשקעות': 'swap-horizontal',
  'סווינגים והשקעות 🌟🔇': 'swap-horizontal',
  'סווינגים וסטאפים': 'swap-horizontal',
  'ניתוחים ורעיונות שלכם': 'analytics',
  'ניתוחים ורעיונות שלכם 🗣️': 'analytics',
  'נטו ניתוחים!': 'analytics',
  'רווחים והצלחות': 'trophy',
  'רווחים והצלחות 💰': 'trophy',
  'שאלות בלייבים': 'videocam',
  'שאלות בלייבים 🎥🗣️': 'videocam',
  'מסחר יומי': 'flash',
  'מסחר יומי 🌟🔇': 'flash',
  'עסקאות מסחר יומי': 'flash',
  'בורסה ישראלית': 'flag',
  'בורסה ישראלית 🇮🇱🗣️': 'flag',
  'פניסטוקס (סיכון גבוה)': 'warning',
  'פניסטוקס (סיכון גבוה)🌟🔇': 'warning',
  'מסחר פניסטוקס - סיכון גבוה': 'warning',
};

// When the last message was sent — like WhatsApp: today the clock time, then «Yesterday», this week the weekday,
// older a date (the «3ש׳ / 1ד׳» short forms read as noise). Locale-aware (he / en / ar).
const formatRelativeTime = (dateStr: string): string => {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86400000);
  const locale = appLocale();
  if (days <= 0) return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  if (days === 1) return i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.yesterday');
  if (days < 7) return date.toLocaleDateString(locale, { weekday: 'long' });
  return date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: '2-digit' });
};

export default function ChatGroupsListScreen() {
  const refreshRing = useRefreshRing();
  const tokens = useDesignTokens();
  const tabBarInset = useTabBarInset();
  const goldGlass = useGlassGold();
  const tabBarContainerInset = useTabBarContainerInset();
  const tabBarScrollInset = useTabBarScrollInset();
  const collapsingBarTop = useCollapsingBarTop();
  const collapseScrollY = useRef(new Animated.Value(0)).current;
  const collapseOnScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: collapseScrollY } } }], {
        useNativeDriver: true,
        listener: refreshRing.onScroll as (e: unknown) => void,
      }),
    [collapseScrollY, refreshRing.onScroll],
  );
  const { isDarkMode } = useTheme();
  const navigation = useNavigation();
  const { user } = useAuth();
  const { showToast } = useToast();
  // אבחון «קפיאה» אחרי סטורי (dev): האם המסך מתרנדר ומה מצב הפוקוס
  const diagFocused = useIsFocused();
  const diagRenders = useRef(0);
  diagRenders.current += 1;
  if (__DEV__ && diagRenders.current % 5 === 1) console.log('[story] community render', diagRenders.current, 'focused=', diagFocused);
  // כניסה לצ'אט — הצעה להפעיל התראות להודעות (פעם ב-14 יום לכל היותר, אחרי הסבר)
  useEffect(() => {
    const t = setTimeout(() => void maybeAskForPushPermission('chat'), 1500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (__DEV__) console.log('[story] community focus ->', diagFocused);
  }, [diagFocused]);
  /** קבוצות נעוצות (פר משתמש): groupId → pinned_at */
  const [pinnedMap, setPinnedMap] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!user?.id) {
      setPinnedMap({});
      return;
    }
    let alive = true;
    void getMyPinnedGroups(user.id).then((m) => {
      if (alive) setPinnedMap(m);
    });
    return () => {
      alive = false;
    };
  }, [user?.id]);
  const { groups: contextGroups } = useChat();
  const { primeGroupForOpen } = useChatActions();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  const openMainDrawer = useCallback(() => {
    void triggerDrawerMenuHaptic();
    try {
      dispatchOpenMainDrawer(navigation as unknown as DrawerParentNavigation);
    } catch {
      /* noop */
    }
  }, [navigation]);

  /**
   * כש־Profile לחץ על תפריט, הדגל pendingOpenMainDrawer מוצב + ניווט חוזר ל־Main.
   * כאן (מסך ברירת המחדל של ה־drawer) צורכים את הדגל ופותחים את המגירה מהנאב שלנו.
   */
  useFocusEffect(
    useCallback(() => {
      if (!consumePendingOpenMainDrawer()) return;
      const timer = setTimeout(() => {
        try {
          dispatchOpenMainDrawer(navigation as unknown as DrawerParentNavigation);
        } catch {
          /* noop */
        }
      }, 60);
      return () => clearTimeout(timer);
    }, [navigation])
  );

  const allGroupsInitiallyEmptyRef = useRef(true);
  const [allGroups, setAllGroups] = useState<GroupWithMembership[]>(() => {
    if (!user?.id) return [];
    const cached = queryClient.getQueryData<ChatGroup[]>(appQueryKeys.chatGroups(user.id));
    allGroupsInitiallyEmptyRef.current = !cached?.length;
    return cached?.length ? contextGroupsToListRows(cached) : [];
  });
  // בלי שורות מה-cache — שלד מהפריים הראשון (לא הבזק של «אין קבוצות» עד שהטעינה מתחילה)
  const [isLoading, setIsLoading] = useState(() => allGroupsInitiallyEmptyRef.current);
  const imageErrorsRef = useRef<Set<string>>(new Set());
  const searchInputRef = useRef<TextInputInstance>(null);
  const isLoadingRef = useRef(false);
  const [imageErrorCount, setImageErrorCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSheetVisible, setSearchSheetVisible] = useState(false);
  const [messageResults, setMessageResults] = useState<ChatSearchResult[]>([]);
  const [searchingMessages, setSearchingMessages] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const filterIndicator = useSlidingIndicator<TabType>(activeTab);
  const [joinGroupSheet, setJoinGroupSheet] = useState<{ visible: boolean; group: GroupWithMembership | null }>({ visible: false, group: null });
  const [isJoining, setIsJoining] = useState(false);
  // מסך היצירה המלא (מצלמה, גלריה, טקסט, ציור) — מסך AddStory בסטאק הראשי, לא Modal
  const openAddStoryScreen = useCallback(() => {
    if (!rootNavigationRef.isReady()) return;
    (rootNavigationRef.navigate as (name: string) => void)('AddStory');
  }, []);
  // זריעה אופטימית מה-cache (בזיכרון) — שורת ה-Stories מופיעה מיד בכניסה חוזרת
  const [usersWithStories, setUsersWithStories] = useState<StoryWithUser[]>(
    () => queryClient.getQueryData<StoryWithUser[]>(appQueryKeys.storiesUsers) ?? []
  );
  // טעינה מראש של הסטוריז הראשונים (רשימה + URL + תמונה ראשונה) — פתיחת הצופה מיידית
  useEffect(() => {
    const ids = usersWithStories.slice(0, 6).map((u) => u.user_id);
    if (!ids.length) return;
    void prefetchStoriesForUsers(ids, (uri) => {
      // לקאש של expo-image — הצופה מציג דרכו
      ExpoImage.prefetch(uri, 'memory-disk').catch(silent('ChatGroupsListScreen'));
    });
  }, [usersWithStories]);
  const storiesScrollRef = useRef<ScrollViewInstance>(null);
  const [createGroupSheetVisible, setCreateGroupSheetVisible] = useState(false);

  // בדיקת admin — האם המשתמש admin בלפחות קבוצה אחת
  const { isAdmin: isAppAdmin } = useIsAdmin();
  const { hasAccess: isPremiumUser } = usePremiumAccess();
  // אדמין אפליקציה או אדמין באחת הקבוצות — יכול ליצור קבוצה
  const isGlobalAdmin = useMemo(
    () => isAppAdmin || allGroups.some(g => g.my_role === 'admin'),
    [allGroups, isAppAdmin]
  );

  const loadGroups = async () => {
    if (!user) return;
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    const hasLocalRows =
      allGroups.length > 0 ||
      Boolean(user?.id && queryClient.getQueryData(appQueryKeys.chatGroups(user.id)));
    if (!hasLocalRows) setIsLoading(true);
    try {
      const { data: groups, error: groupsError } = await supabase
        .from('chat_groups')
        .select('*')
        .order('created_at', { ascending: true });

      if (groupsError) {
        isLoadingRef.current = false;
        setIsLoading(false);
        legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s5'), i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s6'));
        return;
      }

      // סנן קבוצות דמה שנוצרו במיגרציה
      const realGroups = groups?.filter(group => {
        const name = group.name || '';
        // סנן קבוצות מיגרציה
        if (name.includes('מיגרציה') || name.includes('מיגרציה - לא בשימוש')) {
          return false;
        }
        // סנן קבוצות ללא שם או עם שם ריק
        if (!name.trim()) {
          return false;
        }
        return true;
      }) || [];

      const { data: memberships } = await supabase
        .from('chat_group_members')
        .select('id, group_id, unread_count, mentioned_count, role')
        .eq('user_id', user.id);

      const myGroupIds = new Set(memberships?.map(m => m.group_id) || []);
      const membershipMap = new Map(memberships?.map(m => [m.group_id, m.id]) || []);
      const unreadCountMap = new Map(memberships?.map(m => [m.group_id, m.unread_count || 0]) || []);
      const mentionedCountMap = new Map(memberships?.map(m => [m.group_id, m.mentioned_count || 0]) || []);
      const roleMap = new Map(memberships?.map(m => [m.group_id, m.role]) || []);

      // Batch-load last messages for all groups in a single query using DISTINCT ON
      const groupIds = realGroups.map(g => g.id);
      const { data: lastMessages } = await supabase
        .rpc('get_last_messages_for_groups', { group_ids: groupIds })
        .select('*');

      // Fallback: if RPC doesn't exist yet, load with a single query per approach
      let lastMessageMap = new Map<string, any>();
      if (lastMessages && lastMessages.length > 0) {
        for (const msg of lastMessages) {
          lastMessageMap.set(msg.group_id, msg);
        }
      } else {
        // Fallback: single batch query for all groups – limit to 1 per group via a subquery approach.
        // We load the most recent 1 message per group by fetching groupIds.length records max.
        const { data: batchMessages } = await supabase
          .from('chat_messages')
          .select(`
            group_id,
            content,
            message_type,
            created_at,
            sender_id,
            users!chat_messages_sender_id_fkey(id, display_name, full_name)
          `)
          .in('group_id', groupIds)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false })
          .limit(groupIds.length * 5); // at most 5 recent msgs per group to find latest

        if (batchMessages) {
          for (const msg of batchMessages) {
            if (!lastMessageMap.has(msg.group_id)) {
              lastMessageMap.set(msg.group_id, msg);
            }
          }
        }
      }

      const getMessagePreview = (msg: any): string =>
        getChatMessagePreview(msg.message_type, msg.content);

      // RPC מחזיר sender_id בלי join ל-users — שולפים שמות ב-batch (SECURITY DEFINER)
      const senderIds = [
        ...new Set(
          [...lastMessageMap.values()]
            .map((m: { sender_id?: string }) => m.sender_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];
      const senderNameById: Record<string, string> = {};
      if (senderIds.length > 0) {
        const { data: nameRows } = await supabase.rpc('get_user_display_names', {
          user_ids: senderIds,
        });
        for (const row of (nameRows || []) as Array<{ id: string; display_name: string }>) {
          if (row?.id && isUsableChatDisplayName(row.display_name)) {
            senderNameById[row.id] = row.display_name;
          }
        }
      }

      const resolveSenderName = (lastMessage: any): string => {
        const users = lastMessage?.users ?? lastMessage?.sender;
        if (users) {
          const userData = Array.isArray(users) ? users[0] : users;
          const fromJoin = userData?.display_name || userData?.full_name;
          if (fromJoin) return fromJoin;
        }
        if (lastMessage?.sender_id && senderNameById[lastMessage.sender_id]) {
          return senderNameById[lastMessage.sender_id];
        }
        return '';
      };

      const groupsWithLastMessage = realGroups.map((g) => {
        const lastMessage = lastMessageMap.get(g.id);

        return {
          ...g,
          is_member: myGroupIds.has(g.id),
          my_membership_id: membershipMap.get(g.id),
          my_role: roleMap.get(g.id),
          unread_count: unreadCountMap.get(g.id) || 0,
          mentioned_count: mentionedCountMap.get(g.id) || 0,
          last_message: lastMessage
            ? {
                content: getMessagePreview(lastMessage),
                sender_name: resolveSenderName(lastMessage),
                created_at: lastMessage.created_at,
                message_type: lastMessage.message_type,
              }
            : null,
        };
      });

      setAllGroups(groupsWithLastMessage);
      if (user?.id) {
        queryClient.setQueryData(appQueryKeys.chatGroups(user.id), groupsWithLastMessage);
        // חימום הודעות (עדיפות ל-unread) — כניסה מיידית כמו WhatsApp
        const unreadIds = groupsWithLastMessage
          .filter((g) => (g.unread_count || 0) > 0)
          .map((g) => g.id);
        if (unreadIds.length > 0) {
          schedulePrefetchChatMessages(user.id, { groupIds: unreadIds });
        } else {
          schedulePrefetchChatMessages(user.id);
        }
      }
    } catch (error) {
      logger.error('ChatGroupsListScreen', 'loadGroups failed', error);
      legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s5'), i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s7'));
    } finally {
      isLoadingRef.current = false;
      setIsLoading(false);
    }
  };

  const loadStories = useCallback(async () => {
    try {
      const data = await getUsersWithStories(user?.id);
      setUsersWithStories(data);
      queryClient.setQueryData(appQueryKeys.storiesUsers, data);
    } catch (error) {
      // שומרים את הרשימה הקודמת — ריקון בשגיאה רגעית העלים את «שלי» והלחיצה לא פתחה כלום
      logger.error('ChatGroupsListScreen', 'Failed to load stories', error);
    }
  }, [user?.id]);

  // סטוריז שעולים ברקע (העלאה אופטימית) — מוצגים מיד בשורה; בסיום מרעננים
  const [pendingStories, setPendingStories] = useState<PendingStory[]>(() => getPendingStories(user?.id));
  useEffect(() => {
    const sync = () => setPendingStories(getPendingStories(user?.id));
    sync();
    return subscribePendingStories(sync);
  }, [user?.id]);
  useEffect(
    () =>
      onPendingStoryPublished((story) => {
        // «שלי» נכנס לשורה מיד עם הסטורי שנוצר — הלחיצה פותחת את הצופה בלי לחכות לטעינה
        if (user?.id && story?.user_id === user.id) {
          setUsersWithStories((prev) => {
            const i = prev.findIndex((u) => u.user_id === user.id);
            if (i >= 0) {
              const next = [...prev];
              next[i] = { ...next[i], story_count: (next[i].story_count ?? 0) + 1, has_viewed: false };
              return next;
            }
            return [
              ...prev,
              {
                ...story,
                has_viewed: false,
                story_count: 1,
                user: {
                  id: user.id,
                  display_name: (user as { display_name?: string | null }).display_name ?? null,
                  full_name: (user as { full_name?: string | null }).full_name ?? null,
                  profile_picture: user.profile_picture ?? null,
                },
              },
            ];
          });
        }
        void loadStories();
      }),
    [loadStories, user]
  );
  const onPendingPress = useCallback((p: PendingStory) => {
    if (p.status !== 'failed') return;
    void showAppDialog({
      title: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s8'),
      message: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s9'),
      type: 'error',
      buttons: [
        { text: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s10'), style: 'default' },
        { text: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s11'), style: 'destructive' },
      ],
    }).then((idx) => {
      if (idx === 0) retryPendingStory(p.id);
      else if (idx === 1) discardPendingStory(p.id);
    });
  }, []);
  const renderPendingOverlay = () => {
    if (pendingStories.length === 0) return null;
    const failed = pendingStories.some((p) => p.status === 'failed');
    return (
      <View
        style={[
          StyleSheet.absoluteFill,
          styles.pendingStoryOverlay,
          failed && { backgroundColor: lossRedAlpha(0.55) },
        ]}
        pointerEvents="none"
      >
        {failed ? (
          <Ionicons name="alert-circle" size={22} color={PURE_WHITE} />
        ) : (
          <ActivityIndicator size="small" color={PURE_WHITE} />
        )}
      </View>
    );
  };

  useEffect(() => {
    if (!user?.id) return;
    // רק טעינת הרשימה המקומית — ChatContext כבר טוען groups ב-mount לפי user.id
    // (syncContextGroups כפול היה מייצר שני fetch-ים מקבילים ומכביד על הכניסה).
    void loadGroups();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remount/reload רק כשמשתנה זהות המשתמש
  }, [user?.id]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  useFocusEffect(useCallback(() => { loadStories(); }, [loadStories]));

  // חימום אגרסיבי כשהרשימה גלויה — קבוצות עם unread + האחרונות
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) return;
      schedulePrefetchChatMessages(user.id, { limit: 12 });
    }, [user?.id]),
  );

  // M8: removed useFocusEffect – realtime updates from contextGroups replace manual re-fetch on focus

  // M8: contextGroups is the single source of truth for live data; merge all fields on change
  useLayoutEffect(() => {
    if (allGroups.length > 0) return;
    const source =
      contextGroups?.length
        ? contextGroups
        : user?.id
          ? queryClient.getQueryData<ChatGroup[]>(appQueryKeys.chatGroups(user.id))
          : undefined;
    if (source?.length) {
      setAllGroups(contextGroupsToListRows(source));
    }
  }, [allGroups.length, contextGroups, user?.id]);

  useEffect(() => {
    if (!contextGroups || contextGroups.length === 0) return;

    setAllGroups(prev => {
      if (prev.length === 0) {
        return contextGroupsToListRows(contextGroups);
      }
      let changed = false;
      const next = prev.map(group => {
        const cg = contextGroups.find(c => c.id === group.id);
        if (!cg) return group;

        const nextSenderName = isUsableChatDisplayName(cg.last_message_sender_name)
          ? String(cg.last_message_sender_name)
          : group.last_message_at !== cg.last_message_at
            ? ''
            : group.last_message?.sender_name || '';
        const nextType = cg.last_message_type ?? group.last_message?.message_type;
        const hasChange =
          group.unread_count !== (cg.unread_count || 0) ||
          group.mentioned_count !== (cg.mentioned_count || 0) ||
          group.last_message_at !== cg.last_message_at ||
          group.last_message_preview !== cg.last_message_preview ||
          group.last_message?.sender_name !== nextSenderName ||
          group.last_message?.message_type !== nextType ||
          (group as any).is_muted !== (cg as any).is_muted;

        if (!hasChange) return group;
        changed = true;
        const hasPreview =
          cg.last_message_preview != null && String(cg.last_message_preview).length > 0;
        const hasActivity = Boolean(cg.last_message_at);
        return {
          ...group,
          unread_count: cg.unread_count || 0,
          mentioned_count: cg.mentioned_count || 0,
          last_message_at: cg.last_message_at,
          last_message_preview: cg.last_message_preview,
          last_message_sender_name: cg.last_message_sender_name ?? group.last_message_sender_name,
          is_muted: (cg as any).is_muted,
          last_message:
            hasPreview || hasActivity
              ? {
                  content: hasPreview
                    ? String(cg.last_message_preview)
                    : group.last_message?.content || '',
                  sender_name: nextSenderName,
                  created_at: cg.last_message_at ?? group.last_message?.created_at ?? '',
                  message_type: nextType,
                }
              : group.last_message,
        };
      });
      return changed ? next : prev; // avoid re-render if nothing changed
    });
  }, [contextGroups]);

  // פונקציה להחזרת אייקון לפי סוג ההודעה (מזהה הקלטה גם מתוכן JSON ללא message_type)
  const getMessageTypeIcon = (messageType?: string, content?: string): string | null => {
    switch (messageType) {
      case 'image': return 'image-outline';
      case 'video': return 'videocam-outline';
      case 'audio': return 'mic-outline';
      case 'document': return 'document-text-outline';
      // שיתוף (דוח / חדשה / פרופיל) — אייקון attach במקום אימוג׳י 📎
      case 'entity': return 'attach-outline';
    }
    const trimmed = (content ?? '').trim();
    if (trimmed.startsWith('{') && trimmed.includes('"attachment"')) return 'attach-outline';
    if (
      trimmed.startsWith('{') &&
      (trimmed.includes('waveformData') || trimmed.includes('"waveform"'))
    ) {
      return 'mic-outline';
    }
    return null;
  };

  // Filter groups - פיצול ל-2 sections: הקבוצות שלי + קבוצות זמינות להצטרפות
  /** קבוצת פרימיום בלבד — למשתמש חינמי מוצגת נעולה ומפנה להצטרפות לפרימיום */
  const isPremiumLockedGroup = useCallback(
    (g: GroupWithMembership) => {
      if (isPremiumUser || isGlobalAdmin || g.is_member) return false;
      const s = (g as any).settings as { is_public?: boolean; allowed_tiers?: string[] } | undefined;
      if (s?.is_public === false) return false;
      const tiers = Array.isArray(s?.allowed_tiers) ? s!.allowed_tiers : null;
      return !!tiers && tiers.length > 0 && !tiers.includes('free') && tiers.includes('premium');
    },
    [isPremiumUser, isGlobalAdmin],
  );

  const { myFilteredGroups, joinableFilteredGroups, myAnnouncementCount } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery = (g: GroupWithMembership) => {
      if (!q) return true;
      return (
        (g.name || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q)
      );
    };

    // is_public מוגדר ב-settings JSONB. ברירת מחדל: קבוצה גלויה = ניתנת להצטרפות.
    // רק אם מפורש `is_public === false` נסתיר אותה מהסקשן של joinable.
    const isJoinablePublic = (g: GroupWithMembership) => {
      const s = (g as any).settings as { is_public?: boolean; allowed_tiers?: string[] } | undefined;
      if (s?.is_public === false) return false;
      // מסלולים מורשים (חינמי/פרימיום) — אדמין רואה הכול
      const tiers = Array.isArray(s?.allowed_tiers) ? s!.allowed_tiers : null;
      if (tiers && tiers.length > 0 && !isGlobalAdmin) {
        return tiers.includes(isPremiumUser ? 'premium' : 'free');
      }
      return true;
    };

    const my = allGroups.filter(g => g.is_member && matchesQuery(g));
    // משתמש חינמי רואה גם את קבוצות הפרימיום (נעולות) — מתחת לקבוצות הפתוחות לו
    const joinable = allGroups.filter(
      g => !g.is_member && (isJoinablePublic(g) || isPremiumLockedGroup(g)) && matchesQuery(g)
    );

    let myFiltered = my;
    switch (activeTab) {
      case 'unread':
        myFiltered = my.filter(g => (g.unread_count || 0) > 0);
        break;
      case 'mentions':
        myFiltered = my.filter(g => (g.mentioned_count || 0) > 0);
        break;
      case 'all':
      default:
        break;
    }

    // מיון "הקבוצות שלי": הכרזות למעלה, ואחר כך לפי last_message_at (חדש קודם)
    const sortByLastMessage = (groups: GroupWithMembership[]) =>
      [...groups].sort((a, b) => {
        const timeA = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
        const timeB = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
        return timeB - timeA;
      });

    const announcements = sortByLastMessage(
      myFiltered.filter(g => isAnnouncementGroup(g.name, g.id))
    );
    const nonAnnouncement = myFiltered.filter(g => !isAnnouncementGroup(g.name, g.id));
    // נעוצות — מיד אחרי ההכרזות, לפי סדר הנעיצה
    const pinned = nonAnnouncement
      .filter(g => !!pinnedMap[g.id])
      .sort((a, b) => new Date(pinnedMap[a.id]).getTime() - new Date(pinnedMap[b.id]).getTime());
    const regular = sortByLastMessage(nonAnnouncement.filter(g => !pinnedMap[g.id]));
    const mySorted = [...announcements, ...pinned, ...regular];

    // Joinable מוצגות רק בטאב 'all' — 'unread'/'mentions' לא רלוונטיות
    const joinableSorted =
      activeTab === 'all'
        ? [...joinable].sort((a, b) => {
            const la = isPremiumLockedGroup(a) ? 1 : 0;
            const lb = isPremiumLockedGroup(b) ? 1 : 0;
            if (la !== lb) return la - lb;
            return (a.name || '').localeCompare(b.name || '', 'he');
          })
        : [];

    return {
      myFilteredGroups: mySorted,
      joinableFilteredGroups: joinableSorted,
      myAnnouncementCount: announcements.length,
    };
  }, [allGroups, searchQuery, activeTab, isGlobalAdmin, isPremiumUser, pinnedMap, isPremiumLockedGroup]);

  // רשימה מאוחדת לצורכי חיפוש-שיט וספירות empty-state
  const filteredGroups = useMemo(
    () => [...myFilteredGroups, ...joinableFilteredGroups],
    [myFilteredGroups, joinableFilteredGroups]
  );

  // מבנה נתונים לרשימה עצמה (עם section headers)
  type ListRow =
    | { type: 'section-header'; id: string; title: string; count: number }
    | {
        type: 'my-group';
        id: string;
        group: GroupWithMembership;
        isLastAnnouncement: boolean;
        isLastInSection: boolean;
      }
    | {
        type: 'joinable-group';
        id: string;
        group: GroupWithMembership;
        isLastInSection: boolean;
      };

  const listData = useMemo<ListRow[]>(() => {
    const rows: ListRow[] = [];

    if (myFilteredGroups.length > 0) {
      rows.push({
        type: 'section-header',
        id: 'hdr-my',
        title: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s12'),
        count: myFilteredGroups.length,
      });
      myFilteredGroups.forEach((g, i) => {
        rows.push({
          type: 'my-group',
          id: `my-${g.id}`,
          group: g,
          isLastAnnouncement:
            myAnnouncementCount > 0 && i === myAnnouncementCount - 1,
          isLastInSection: i === myFilteredGroups.length - 1,
        });
      });
    }

    if (joinableFilteredGroups.length > 0) {
      rows.push({
        type: 'section-header',
        id: 'hdr-joinable',
        title: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s13'),
        count: joinableFilteredGroups.length,
      });
      joinableFilteredGroups.forEach((g, i) => {
        rows.push({
          type: 'joinable-group',
          id: `join-${g.id}`,
          group: g,
          isLastInSection: i === joinableFilteredGroups.length - 1,
        });
      });
    }

    return rows;
  }, [myFilteredGroups, joinableFilteredGroups, myAnnouncementCount]);

  const unreadCount = useMemo(() => 
    allGroups.filter(g => g.is_member && (g.unread_count || 0) > 0).length, 
    [allGroups]
  );

  const mentionsCount = useMemo(() =>
    allGroups.filter(g => g.is_member && (g.mentioned_count || 0) > 0).length,
    [allGroups]
  );

  // תווית הצ'יפ (כולל מונה) — משותפת לצ'יפ ולעותק המחליק
  const filterTabLabel = useCallback(
    (tab: TabType) => {
      const label = tab === 'all' ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s14') : tab === 'unread' ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s15') : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s16');
      const count = tab === 'unread' ? unreadCount : tab === 'mentions' ? mentionsCount : 0;
      return count > 0 ? `${label} · ${count}` : label;
    },
    [unreadCount, mentionsCount]
  );

  const handleJoinGroup = async (group: GroupWithMembership) => {
    if (!user) return;

    setIsJoining(true);
    try {
      const { error } = await supabase
        .from('chat_group_members')
        .insert({
          group_id: group.id,
          user_id: user.id,
          role: 'member',
        });

      if (error) {
        void HapticFeedback.error();
        legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s5'), i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s17'));
        setIsJoining(false);
        return;
      }

      void HapticFeedback.success();
      // סגור את ה-BottomSheet ונווט לקבוצה
      setJoinGroupSheet({ visible: false, group: null });
      setIsJoining(false);
      setAllGroups((prev) =>
        prev.map((g) =>
          g.id === group.id ? { ...g, is_member: true, my_role: ChatMemberRole.MEMBER } : g,
        ),
      );
      void HapticFeedback.impactLight();
      prepareChatOpen(group);
      (navigation as any).navigate('ChatGroup', chatGroupOpenParams(group));
      void loadGroups();
    } catch (error: any) {
      setIsJoining(false);
      legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s5'), error?.message || i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s18'));
    }
  };

  const prepareChatOpen = useCallback((group: Pick<GroupWithMembership, 'id' | 'name' | 'avatar_url' | 'unread_count' | 'last_read_message_id' | 'my_role'>) => {
    lockAndroidChatSoftInput();
    const hint: ChatOpenHint = {
      name: chatGroupDisplayName(group.name),
      avatar_url: group.avatar_url,
      unread_count: group.unread_count,
      last_read_message_id: group.last_read_message_id,
      my_role: group.my_role,
    };
    primeGroupForOpen(group.id, hint);
    if (user?.id) warmChatGroupOnPress(user.id, group.id);
  }, [primeGroupForOpen, user?.id]);

  /** נעיצה / ביטול נעיצה — אופטימי (לחיצה ארוכה עם דיאלוג, החלקה בלי) */
  const toggleGroupPin = useCallback(
    async (group: GroupWithMembership) => {
      if (!user?.id) return;
      const isPinned = !!pinnedMap[group.id];
      const prev = pinnedMap;
      setPinnedMap((m) => {
        const next = { ...m };
        if (isPinned) delete next[group.id];
        else next[group.id] = new Date().toISOString();
        return next;
      });
      const { error } = await setGroupPinned(group.id, user.id, !isPinned);
      if (error) setPinnedMap(prev);
    },
    [user?.id, pinnedMap]
  );

  // השתקה — אותו store כמו בהגדרות הקבוצה (מתעדכן חי בין המסכים)
  const [muteMap, setMuteMap] = useState<GroupMuteMap>(() => getCachedGroupMuteMap());
  useEffect(() => subscribeGroupMutes((_id, _muted, map) => setMuteMap(map)), []);
  const isRowMuted = useCallback(
    (group: GroupWithMembership) =>
      Object.prototype.hasOwnProperty.call(muteMap, group.id)
        ? muteMap[group.id] === true
        : !!(group as any).is_muted,
    [muteMap]
  );
  const toggleGroupMute = useCallback(
    async (group: GroupWithMembership) => {
      if (!user?.id) return;
      const next = !isRowMuted(group);
      await setGroupMuted(group.id, next, (id, mutedValue) =>
        toggleGroupMuteRemote(id, user.id, mutedValue),
      );
    },
    [user?.id, isRowMuted]
  );

  /** לחיצה ארוכה על קבוצה שלי — נעיצה למעלה / ביטול נעיצה */
  const handleGroupLongPress = useCallback(
    async (group: GroupWithMembership) => {
      if (!user?.id || !group.is_member || isAnnouncementGroup(group.name, group.id)) return;
      void HapticFeedback.impactLight();
      const isPinned = !!pinnedMap[group.id];
      const choice = await showAppDialog({
        title: chatGroupDisplayName(group.name),
        message: isPinned ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s19') : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s20'),
        type: 'info',
        buttons: [
          { text: isPinned ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s21') : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s22'), style: 'default' },
          { text: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s23'), style: 'cancel' },
        ],
      });
      if (choice !== 0) return;
      await toggleGroupPin(group);
    },
    [user?.id, pinnedMap, toggleGroupPin]
  );

  const handleGroupPress = useCallback((group: GroupWithMembership) => {
    setSearchSheetVisible(false);
    if (!group.is_member) {
      void HapticFeedback.selection();
      // Premium-locked: straight to the Premium page (no join sheet in between)
      if (isPremiumLockedGroup(group)) {
        (navigation as any).navigate('Profile', { screen: 'PremiumIntro' });
        return;
      }
      setJoinGroupSheet({ visible: true, group });
      return;
    }
    // אל תסגור מקלדת לפני navigate — באנדרואיד Keyboard.dismiss + adjustResize
    // דוחים את first paint של ה-thread ב-300–400ms. ADJUST_NOTHING כבר ננעל ב-onPressIn.
    void HapticFeedback.impactLight();
    prepareChatOpen(group);
    (navigation as any).navigate('ChatGroup', chatGroupOpenParams(group));
  }, [prepareChatOpen, navigation, isPremiumLockedGroup]);

  const openJoinSheet = useCallback((group: GroupWithMembership) => {
    void HapticFeedback.selection();
    if (isPremiumLockedGroup(group)) {
      (navigation as any).navigate('Profile', { screen: 'PremiumIntro' });
      return;
    }
    setJoinGroupSheet({ visible: true, group });
  }, [isPremiumLockedGroup, navigation]);

  const closeSearchSheet = useCallback(() => {
    setSearchSheetVisible(false);
    setSearchQuery('');
    setMessageResults([]);
  }, []);

  const handleMessageResultPress = useCallback((result: ChatSearchResult) => {
    setSearchSheetVisible(false);
    void HapticFeedback.impactLight();
    const group = result.group;
    if (group?.id) prepareChatOpen(group);
    (navigation as any).navigate('ChatGroup', chatGroupOpenParams(group ?? { id: '' }, {
      scrollToMessageId: result.message?.id,
    }));
  }, [prepareChatOpen, navigation]);

  useEffect(() => {
    if (!searchSheetVisible) return;
    const t = setTimeout(() => {
      try {
        searchInputRef.current?.focus();
      } catch {
        /* non-critical */
      }
    }, 350);
    return () => clearTimeout(t);
  }, [searchSheetVisible]);

  // חיפוש תוכן הודעות (חוצה קבוצות) — debounced, רק כשהשיט פתוח
  useEffect(() => {
    if (!searchSheetVisible) return;
    const term = searchQuery.trim();
    if (!user?.id || term.length < 2) {
      setMessageResults([]);
      setSearchingMessages(false);
      return;
    }

    let cancelled = false;
    setSearchingMessages(true);
    const t = setTimeout(async () => {
      try {
        const memberGroups = allGroups.filter((g) => g.is_member);
        const groupIds = memberGroups.map((g) => g.id);
        if (groupIds.length === 0) {
          if (!cancelled) setMessageResults([]);
          return;
        }
        const groupMap = new Map(memberGroups.map((g) => [g.id, g]));
        const escaped = term.replace(/[%_\\]/g, '\\$&');

        const { data, error } = await supabase
          .from('chat_messages')
          .select(`
            id, content, message_type, created_at, group_id,
            sender:users!chat_messages_sender_id_fkey (id, display_name, profile_picture)
          `)
          .in('group_id', groupIds)
          .eq('is_deleted', false)
          .ilike('content', `%${escaped}%`)
          .order('created_at', { ascending: false })
          .limit(50);

        if (cancelled) return;
        if (error || !data) {
          if (error) logger.warn('ChatGroupsList', 'message search failed', error);
          setMessageResults([]);
          return;
        }

        const results: ChatSearchResult[] = (data as any[]).map((msg) => {
          const g = groupMap.get(msg.group_id) as GroupWithMembership | undefined;
          const content: string = msg.content || '';
          const idx = content.toLowerCase().indexOf(term.toLowerCase());
          const start = Math.max(0, idx - 40);
          const end = Math.min(content.length, idx + term.length + 60);
          const highlight = idx >= 0 ? `${start > 0 ? '…' : ''}${content.substring(start, end)}` : content;
          return {
            message: msg,
            group: { id: g?.id ?? msg.group_id, name: g?.name ?? '', avatar_url: g?.avatar_url ?? null } as any,
            highlights: [highlight],
          } as ChatSearchResult;
        });

        setMessageResults(results);
      } catch (e) {
        if (!cancelled) {
          logger.warn('ChatGroupsList', 'message search error', e);
          setMessageResults([]);
        }
      } finally {
        if (!cancelled) setSearchingMessages(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [searchQuery, searchSheetVisible, user?.id, allGroups]);

  type SearchRow =
    | { type: 'header'; id: string; title: string }
    | { type: 'group'; id: string; group: GroupWithMembership }
    | { type: 'message'; id: string; result: ChatSearchResult }
    | { type: 'loading'; id: string }
    | { type: 'empty'; id: string };

  const searchSheetRows = useMemo<SearchRow[]>(() => {
    const rows: SearchRow[] = [];
    if (filteredGroups.length > 0) {
      rows.push({ type: 'header', id: 'h-groups', title: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s24') });
      for (const g of filteredGroups) rows.push({ type: 'group', id: `g-${g.id}`, group: g });
    }
    const term = searchQuery.trim();
    if (term.length >= 2) {
      rows.push({ type: 'header', id: 'h-msgs', title: i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s25') });
      if (searchingMessages) {
        rows.push({ type: 'loading', id: 'msgs-loading' });
      } else if (messageResults.length > 0) {
        messageResults.forEach((r, i) =>
          rows.push({ type: 'message', id: `m-${r.message?.id ?? i}-${i}`, result: r })
        );
      } else {
        rows.push({ type: 'empty', id: 'msgs-empty' });
      }
    }
    return rows;
  }, [filteredGroups, searchQuery, searchingMessages, messageResults]);

  const renderSearchRow = useCallback(({ item }: { item: SearchRow }) => {
    if (item.type === 'header') {
      return <Text style={styles.searchSectionHeader}>{item.title}</Text>;
    }
    if (item.type === 'loading') {
      // תוצאות ההודעות בחיפוש — שורות שלד באותה פריסה כמו שורת תוצאה (אווטאר 48, שם קבוצה + שעה, תצוגה מקדימה)
      return (
        <View pointerEvents="none">
          {[64, 52, 58].map((w, i) => (
            <View key={i} style={styles.searchRowItem}>
              <SkeletonBox width={48} height={48} borderRadius={24} />
              <View style={styles.searchRowBody}>
                <View style={styles.searchRowMsgHead}>
                  <SkeletonLine lineHeight={APP_TYPE.cardTitle.lineHeight} width={`${w}%`} box={14} style={{ flex: 1 }} />
                  <SkeletonLine lineHeight={APP_TYPE.caption2.lineHeight} width={28} box={9} />
                </View>
                <SkeletonLine
                  lineHeight={APP_TYPE.cardSubtitle.lineHeight}
                  width={`${w + 22}%`}
                  box={11}
                  style={{ marginTop: APP_LAYOUT.cardTitleToSubtitleGap }}
                />
              </View>
            </View>
          ))}
        </View>
      );
    }
    if (item.type === 'empty') {
      return (
        <Text style={styles.searchNoResults}>{i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s27')}</Text>
      );
    }
    if (item.type === 'group') {
      const group = item.group;
      const imageSource =
        groupChatIcon(group.name, isDarkMode) ||
        (group.avatar_url ? { uri: group.avatar_url } : null);
      const imageUri = avatarUri(imageSource);
      const hasImageError = imageUri ? imageErrorsRef.current.has(imageUri) : false;
      const preview = group.is_member && group.last_message
        ? getChatMessagePreview(group.last_message.message_type, group.last_message.content)
        : group.is_member
          ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s28')
          : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s29', { v0: group.members_count || 0 });
      return (
        <TouchableOpacity
          style={styles.searchRowItem}
          activeOpacity={0.6}
          delayPressIn={0}
          onPress={() => handleGroupPress(group)}
          onPressIn={() => {
            if (group.is_member) prepareChatOpen(group);
          }}
        >
          {imageSource && !hasImageError ? (
            <Image source={imageSource} style={styles.searchRowAvatar} contentFit="cover" />
          ) : (
            <View style={[styles.searchRowAvatar, styles.searchRowAvatarPlaceholder]}>
              <Ionicons name={GROUP_ICONS[group.name] || 'chatbubbles'} size={22} color={tokens.colors.text.secondary} />
            </View>
          )}
          <View style={styles.searchRowBody}>
            <Text
              style={[
                styles.searchRowTitle,
              ]}
              numberOfLines={1}
            >
              {chatGroupDisplayName(group.name)}
            </Text>
            <Text style={styles.searchRowSubtitle} numberOfLines={1}>{preview}</Text>
          </View>
        </TouchableOpacity>
      );
    }
    // message
    const msg = item.result.message as any;
    const group = item.result.group as any;
    const senderName = msg?.sender?.display_name || i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s30');
    const groupName = group?.name || '';
    const groupImage =
      (groupName ? groupChatIcon(groupName, isDarkMode) : null) ||
      (group?.avatar_url ? { uri: group.avatar_url } : null);
    const preview = item.result.highlights?.[0]
      || (msg?.message_type && msg.message_type !== 'text'
        ? getChatMessagePreview(msg.message_type, msg?.content)
        : msg?.content || '');
    const timeLabel = msg?.created_at ? formatRelativeTime(msg.created_at) : '';
    return (
      <TouchableOpacity
        style={styles.searchRowItem}
        activeOpacity={0.6}
        delayPressIn={0}
        onPress={() => handleMessageResultPress(item.result)}
        onPressIn={() => {
          const g = item.result.group;
          if (g?.id) prepareChatOpen(g);
        }}
      >
        {groupImage ? (
          <Image source={groupImage} style={styles.searchRowAvatar} contentFit="cover" />
        ) : (
          <View style={[styles.searchRowAvatar, styles.searchRowAvatarPlaceholder]}>
            <Ionicons name="chatbubbles" size={22} color={tokens.colors.text.secondary} />
          </View>
        )}
        <View style={styles.searchRowBody}>
          <View style={styles.searchRowMsgHead}>
            <Text style={styles.searchRowTitle} numberOfLines={1}>{chatGroupDisplayName(groupName)}</Text>
            {timeLabel ? <Text style={styles.searchRowTime}>{timeLabel}</Text> : null}
          </View>
            <Text style={styles.searchRowSubtitle} numberOfLines={2}>
            <Text style={styles.searchSenderName}>{senderName}: </Text>
            {preview}
          </Text>
        </View>
      </TouchableOpacity>
    );
  }, [handleGroupPress, handleMessageResultPress, prepareChatOpen, tokens, styles, isDarkMode]);

  const renderMyGroup = useCallback(
    (item: GroupWithMembership, isLastAnnouncement: boolean, isLastInSection: boolean) => {
      const iconName = GROUP_ICONS[item.name] || 'chatbubbles';
      const hasUnread = (item.unread_count || 0) > 0;
      const hasMentions = (item.mentioned_count || 0) > 0;
      const imageSource =
        groupChatIcon(item.name, isDarkMode) ||
        (item.avatar_url ? { uri: item.avatar_url } : null);
      const imageUri = avatarUri(imageSource);
      const hasImageError = imageUri ? imageErrorsRef.current.has(imageUri) : false;

      const previewBody =
        (item.last_message_preview
          ? getChatMessagePreview(item.last_message?.message_type, item.last_message_preview)
          : '') ||
        (item.last_message
          ? getChatMessagePreview(item.last_message.message_type, item.last_message.content)
          : '');
      const senderLabel =
        item.last_message_sender_name || item.last_message?.sender_name || '';
      // my own last message reads «You:» (like WhatsApp), not my name — the list only keeps the sender's name
      const myNames = [user?.display_name, user?.full_name].map((n) => (n ?? '').trim()).filter(Boolean);
      const sentByMe = !!senderLabel && myNames.includes(senderLabel.trim());
      // «sender: » · [type icon] · content — the icon belongs to the content, after the sender's name
      const previewPrefix = item.last_message
        ? sentByMe
          ? `${i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.you')}: `
          : isUsableChatDisplayName(senderLabel)
            ? `${senderLabel}: `
            : ''
        : '';
      const lastMsgPreview = item.last_message
        ? previewBody || (previewPrefix ? '' : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s28'))
        : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s28');

      const timeLabel = item.last_message_at
        ? formatRelativeTime(item.last_message_at)
        : item.last_message
          ? formatRelativeTime(item.last_message.created_at)
          : '';

      const swipeEnabled = !!item.is_member && !isAnnouncementGroup(item.name, item.id);
      const rowPinned = !!pinnedMap[item.id];
      const rowMuted = isRowMuted(item);
      return (
        <View key={`group-wrapper-${item.id}`}>
          <ChatListSwipeRow
            enabled={swipeEnabled}
            debugName={__DEV__ ? `${item.name} member=${item.is_member} enabled=${swipeEnabled}` : undefined}
            revealBackgroundColor={tokens.colors.background.cardSolid}
            revealInset={HP}
            actions={[
              {
                key: 'pin',
                label: rowPinned ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s21') : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s31'),
                // עיגול ניטרלי ואייקון באותו צבע כמו ההשתקה
                icon: rowPinned
                  ? <PinOff size={20} strokeWidth={SWIPE_ICON_STROKE} color={tokens.colors.text.primary} />
                  : <Pin size={20} strokeWidth={SWIPE_ICON_STROKE} color={tokens.colors.text.primary} />,
                backgroundColor: tokens.colors.background.primary,
                color: tokens.colors.text.primary,
                onPress: () => { void toggleGroupPin(item); },
              },
              {
                key: 'mute',
                label: rowMuted ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s32') : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s33'),
                icon: rowMuted
                  ? <Bell size={20} strokeWidth={SWIPE_ICON_STROKE} color={tokens.colors.text.primary} />
                  : <BellOff size={20} strokeWidth={SWIPE_ICON_STROKE} color={tokens.colors.text.primary} />,
                // על רקע כרטיס — עיגול ברקע המסך כדי שיבלוט
                backgroundColor: tokens.colors.background.primary,
                color: tokens.colors.text.primary,
                onPress: () => { void toggleGroupMute(item); },
              },
            ]}
          >
          <TouchableOpacity
            style={styles.chatRow}
            onPress={() => handleGroupPress(item)}
            onLongPress={() => { void handleGroupLongPress(item); }}
            delayLongPress={350}
            onPressIn={() => {
              if (item.is_member) prepareChatOpen(item);
            }}
            delayPressIn={0}
            activeOpacity={0.6}
          >
            <View style={styles.avatarWrap}>
              {imageSource && !hasImageError ? (
                <Image
                  source={imageSource}
                  style={styles.avatar}
                  contentFit="cover"
                  onError={() => {
                    if (imageUri && !imageErrorsRef.current.has(imageUri)) {
                      imageErrorsRef.current.add(imageUri);
                      setImageErrorCount(c => c + 1);
                    }
                  }}
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <Ionicons name={iconName} size={22} color={tokens.colors.text.secondary} />
                </View>
              )}
            </View>

            <View style={styles.chatBody}>
              <View style={styles.chatRow1}>
                <Text
                  style={styles.chatName}
                  numberOfLines={1}
                >
                  {chatGroupDisplayName(item.name)}
                </Text>
                <View style={styles.chatTimeWrap}>
                  {rowMuted ? (
                    <Ionicons name="notifications-off" size={13} color={tokens.colors.text.secondary} />
                  ) : null}
                  {pinnedMap[item.id] ? (
                    // נעץ (pushpin) של MaterialCommunityIcons — Ionicons «pin» הוא סיכת מפה; ירוק המותג = מוצמד
                    <MaterialCommunityIcons name="pin" size={15} color={tokens.colors.primary.main} style={styles.pinIcon} />
                  ) : null}
                  {!!timeLabel && (
                    <Text style={[styles.chatTime, hasUnread && styles.chatTimeUnread]}>
                      {timeLabel}
                    </Text>
                  )}
                </View>
              </View>
              <View style={styles.chatRow2}>
                <Text
                  style={[styles.chatPreview, hasUnread && styles.chatPreviewUnread]}
                  numberOfLines={1}
                >
                  {/* «sender: content 🖼» — the type icon follows the content (left of it in Hebrew / Arabic, right in English) */}
                  {previewPrefix}
                  {lastMsgPreview}
                  {item.last_message && getMessageTypeIcon(item.last_message.message_type, item.last_message.content || item.last_message_preview) ? (
                    <>
                      {' '}
                      <Ionicons
                        name={getMessageTypeIcon(item.last_message.message_type, item.last_message.content || item.last_message_preview) as any}
                        size={13}
                        color={hasUnread ? tokens.colors.text.primary : tokens.colors.text.secondary}
                      />
                    </>
                  ) : null}
                </Text>
                {hasUnread ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {item.unread_count! > 99 ? '99+' : item.unread_count}
                    </Text>
                  </View>
                ) : hasMentions ? (
                  <View style={styles.mentionBadge}>
                    <Text style={styles.mentionBadgeText}>@</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </TouchableOpacity>
          </ChatListSwipeRow>

          {isLastAnnouncement ? (
            <View style={styles.sectionDivider} />
          ) : !isLastInSection ? (
            <View style={styles.rowSeparator} />
          ) : null}
        </View>
      );
    },
    [styles, tokens, handleGroupPress, handleGroupLongPress, pinnedMap, prepareChatOpen, imageErrorCount, isDarkMode, isRowMuted, toggleGroupPin, toggleGroupMute]
  );

  const renderJoinableGroup = useCallback(
    (item: GroupWithMembership, isLastInSection: boolean) => {
      const iconName = GROUP_ICONS[item.name] || 'chatbubbles';
      const imageSource =
        groupChatIcon(item.name, isDarkMode) ||
        (item.avatar_url ? { uri: item.avatar_url } : null);
      const imageUri = avatarUri(imageSource);
      const hasImageError = imageUri ? imageErrorsRef.current.has(imageUri) : false;
      const locked = isPremiumLockedGroup(item);

      return (
        <View key={`joinable-wrapper-${item.id}`}>
          <TouchableOpacity
            style={[styles.chatRow, styles.joinableRow]}
            onPress={() => handleGroupPress(item)}
            activeOpacity={0.6}
            accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s34', { v0: chatGroupDisplayName(item.name) })}
          >
            <View style={styles.avatarWrap}>
              {imageSource && !hasImageError ? (
                <Image
                  source={imageSource}
                  style={[styles.avatar, styles.joinableAvatar]}
                  contentFit="cover"
                  onError={() => {
                    if (imageUri && !imageErrorsRef.current.has(imageUri)) {
                      imageErrorsRef.current.add(imageUri);
                      setImageErrorCount(c => c + 1);
                    }
                  }}
                />
              ) : (
                <View style={[styles.avatarFallback, styles.joinableAvatar]}>
                  <Ionicons name={iconName} size={22} color={tokens.colors.text.secondary} />
                </View>
              )}
            </View>

            <View style={styles.chatBody}>
              <View style={styles.chatRow1}>
                <Text style={styles.chatName} numberOfLines={1}>
                  {chatGroupDisplayName(item.name)}
                </Text>
              </View>
              <Text style={styles.joinableSubtitle} numberOfLines={1}>
                {locked
                  ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.prem1')
                  : i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s35')}
              </Text>
            </View>

            {locked ? (
              // נעולה — תגית Premium זהובה; לחיצה פותחת את שיט הפרימיום
              <TouchableOpacity
                style={styles.premiumPill}
                onPress={() => openJoinSheet(item)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                {/* gold-tinted glass, like the green actions */}
                <GlassBackdrop interactive tint={goldGlass} />
                {/* The lock comes after the words, in reading order */}
                <Text pointerEvents="none" style={styles.premiumPillText}>{i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.prem2')}</Text>
                <Ionicons pointerEvents="none" name="lock-closed" size={11} color={PURE_WHITE} />
              </TouchableOpacity>
            ) : (
            <TouchableOpacity
              style={styles.joinablePill}
              onPress={() => openJoinSheet(item)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s36', { v0: chatGroupDisplayName(item.name) })}
            >
              <Text style={styles.joinablePillText}>{i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s37')}</Text>
            </TouchableOpacity>
            )}
          </TouchableOpacity>

          {!isLastInSection ? <View style={styles.rowSeparator} /> : null}
        </View>
      );
    },
    [styles, tokens, handleGroupPress, openJoinSheet, imageErrorCount, isDarkMode, isPremiumLockedGroup]
  );

  const renderSectionHeader = useCallback(
    (title: string, count: number) => (
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionHeaderText}>
          {title}
          <Text style={styles.sectionHeaderDot}>{' · '}</Text>
          {count}
        </Text>
      </View>
    ),
    [styles]
  );

  const renderRow = useCallback(
    ({ item }: { item: ListRow }) => {
      if (item.type === 'section-header') {
        return renderSectionHeader(item.title, item.count);
      }
      if (item.type === 'my-group') {
        return renderMyGroup(item.group, item.isLastAnnouncement, item.isLastInSection);
      }
      return renderJoinableGroup(item.group, item.isLastInSection);
    },
    [renderMyGroup, renderJoinableGroup, renderSectionHeader]
  );

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 55 }).current;
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ item?: ListRow }> }) => {
      const uid = userIdRef.current;
      if (!uid) return;
      for (const token of viewableItems) {
        const row = token.item;
        if (row?.type === 'my-group' && row.group?.id) {
          warmChatGroupFromDisk(uid, row.group.id);
        }
      }
    },
  ).current;

  /**
   * רשימה בטעינה — באותו מבנה כמו הרשימה האמיתית: כותרת «הקבוצות שלי» אמיתית (רק המונה נטען),
   * ושורות בגובה chatRow המדויק (אווטאר 56, שורת שם בגובה cardTitle, שורת תצוגה מקדימה בגובה cardSubtitle).
   */
  const renderListSkeleton = () => (
    <View style={{ paddingTop: 4 }} pointerEvents="none">
      <View style={styles.sectionHeaderRow}>
        <View style={styles.skeletonHeaderLine}>
          <Text style={[styles.sectionHeaderText, { width: 'auto', alignSelf: 'auto' }]}>
            {i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s12')}
            <Text style={styles.sectionHeaderDot}>{' · '}</Text>
          </Text>
          <SkeletonBox width={14} height={14} borderRadius={4} />
        </View>
      </View>
      {[72, 58, 66, 50, 62, 54].map((w, i, arr) => (
        <View key={i}>
          <View style={styles.chatRow}>
            <View style={[styles.avatarWrap, { backgroundColor: 'transparent' }]}>
              <SkeletonBox width={56} height={56} borderRadius={28} />
            </View>
            <View style={styles.chatBody}>
              <View style={styles.chatRow1}>
                <SkeletonLine lineHeight={APP_TYPE.cardTitle.lineHeight} width={`${w}%`} box={14} align="flex-end" style={{ flex: 1 }} />
                <SkeletonLine lineHeight={APP_TYPE.caption.lineHeight} width={30} box={10} style={{ marginRight: 10 }} />
              </View>
              <SkeletonLine lineHeight={APP_TYPE.cardSubtitle.lineHeight} width={`${w + 18}%`} box={11} align="flex-end" />
            </View>
          </View>
          {i < arr.length - 1 ? <View style={styles.rowSeparator} /> : null}
        </View>
      ))}
    </View>
  );

  const renderEmpty = () =>
    isLoading ? (
      renderListSkeleton()
    ) : (
    searchQuery ? (
      <EmptyState icon="search-outline" title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s38')} subtitle={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s39')} />
    ) : activeTab === 'unread' ? (
      <EmptyState
        icon="checkmark-done-circle-outline"
        iconColor={tokens.colors.text.success}
        title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s40')}
        subtitle={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s41')}
      />
    ) : activeTab === 'mentions' ? (
      <EmptyState icon="at-outline" title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s42')} subtitle={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s43')} />
    ) : (
      <EmptyState icon="chatbubbles-outline" title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s44')} />
    )
    );

  // Collapsing large title (WhatsApp / iOS style): the title, stories and filters scroll with the list;
  // the fixed bar on top keeps the buttons and shows a small title on glass once the big one is gone
  const barActions = (
    <>
              <View style={styles.headerEndActions}>
                <DayNavBlurButton
                  onPress={() => {
                    void HapticFeedback.selection();
                    setSearchSheetVisible(true);
                  }}
                  glass
                  glassIntensity="subtle"
                  size={DRAWER_MENU_BUTTON_SIZE}
                  accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s47')}
                >
                  <Search
                    size={20}
                    strokeWidth={2}
                    color={tokens.colors.text.primary}
                  />
                </DayNavBlurButton>
              </View>
              {isGlobalAdmin ? (
                // + ליצירת קבוצה — בשורת הכותרת, מתחת לכפתור החיפוש
                <DayNavBlurButton
                  onPress={() => {
                    void HapticFeedback.selection();
                    setCreateGroupSheetVisible(true);
                  }}
                  glass
                  glassIntensity="subtle"
                  size={DRAWER_MENU_BUTTON_SIZE}
                  accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s46')}
                >
                  <Ionicons name="add" size={24} color={tokens.colors.text.primary} />
                </DayNavBlurButton>
              ) : undefined}
    </>
  );
  // Large title: the + sits under the search (vertical) — in the row it ran into the centred wordmark
  const largeTitleActions = (
    <View>
        <View style={styles.headerEndActions}>
                <DayNavBlurButton
                  onPress={() => {
                    void HapticFeedback.selection();
                    setSearchSheetVisible(true);
                  }}
                  glass
                  glassIntensity="subtle"
                  size={DRAWER_MENU_BUTTON_SIZE}
                  accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s47')}
                >
                  <Search
                    size={20}
                    strokeWidth={2}
                    color={tokens.colors.text.primary}
                  />
                </DayNavBlurButton>
              </View>
      {isGlobalAdmin ? (
        <View style={{ position: 'absolute', top: DRAWER_MENU_BUTTON_SIZE + 8, start: 0 }}>
<DayNavBlurButton
                  onPress={() => {
                    void HapticFeedback.selection();
                    setCreateGroupSheetVisible(true);
                  }}
                  glass
                  glassIntensity="subtle"
                  size={DRAWER_MENU_BUTTON_SIZE}
                  accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s46')}
                >
                  <Ionicons name="add" size={24} color={tokens.colors.text.primary} />
                </DayNavBlurButton>
        </View>
      ) : null}
    </View>
  );
  const listHeader = (
    <View>
      {/* The list sits 6 (listCard margin) + 4 (content padding) lower than the screen top */}
      <View style={{ height: collapsingBarTop - 10 }} />
      <LargeTitle
        title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s45')}
        actions={largeTitleActions}
        brand={<DarkPoolWordmark height={26} color={String(tokens.colors.primary.lightCta)} />}
      />
          {/* שורת סטטוסים */}
          <View style={styles.statusRow}>
            {/*
              העיגול של «הוסף» הוא גם הסטורי שלי (כמו אינסטגרם): כשיש לי סטורי / העלאה —
              הקווקווים הופכים לטבעת הסטורי (לא נצפה / נצפה) והפלוס נשאר. לחיצה על העיגול פותחת
              את הסטורי שלי, הפלוס מוסיף עוד. אין טבעת «שלי» נפרדת בשורה.
            */}
            {(() => {
              const ownIdx = usersWithStories.findIndex((u) => u.user_id === user?.id);
              const own = ownIdx >= 0 ? usersWithStories[ownIdx] : null;
              const hasOwn = !!own || pendingStories.length > 0;
              const openAdd = () => {
                void HapticFeedback.selection();
                openAddStoryScreen();
              };
              const avatarInner = user?.profile_picture ? (
                <Image source={{ uri: user.profile_picture }} style={styles.statusCircleImage} contentFit="cover" />
              ) : !own && pendingStories[0]?.mediaType === 'image' && pendingStories[0].localUri ? (
                // expo-image: מוקטן לגודל העיגול (Image של RN פענח את התמונה המלאה ~24MP מהמצלמה)
                <ExpoImage source={{ uri: pendingStories[0].localUri }} style={styles.statusCircleImage} contentFit="cover" transition={0} />
              ) : (
                <View style={styles.storyAvatarPlaceholder}>
                  <Ionicons name="person" size={22} color={tokens.colors.text.secondary} />
                </View>
              );
              if (!hasOwn) {
                return (
                  <Pressable
                    style={({ pressed }) => [
                      styles.statusCircle,
                      pressed && { opacity: 0.72, transform: [{ scale: 0.94 }] },
                    ]}
                    onPress={openAdd}
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s48')}
                  >
                    <View style={styles.statusAddOuter}>
                      {/* כמו באינסטגרם: תמונת הפרופיל שלי + פלוס קטן בפינה (בלי תמונה — אייקון פלוס) */}
                      <View style={[styles.statusCircleInner, { overflow: 'hidden' }]}>
                        {user?.profile_picture ? (
                          <Image source={{ uri: user.profile_picture }} style={styles.statusCircleImage} contentFit="cover" />
                        ) : (
                          <Ionicons name="add" size={24} color={tokens.colors.text.primary} />
                        )}
                      </View>
                      <View style={styles.statusAddBadge}>
                        <Ionicons name="add" size={13} color={tokens.colors.text.inverse} />
                      </View>
                    </View>
                    <Text style={[styles.statusLabel, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s49')}</Text>
                  </Pressable>
                );
              }
              return (
                <View style={styles.statusCircle}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.statusCircle,
                      pressed && { opacity: 0.72, transform: [{ scale: 0.94 }] },
                    ]}
                    onPress={() => {
                      const failed = pendingStories.find((p) => p.status === 'failed');
                      if (failed) {
                        onPendingPress(failed);
                        return;
                      }
                      if (ownIdx < 0) {
                        // עוד עולה — הצופה נפתח מיד עם הקובץ המקומי (אופטימי)
                        if (pendingStories.length && user?.id) {
                          void HapticFeedback.selection();
                          openStoryViewer(
                            [
                              ...usersWithStories,
                              {
                                user_id: user.id,
                                user: {
                                  display_name: (user as { display_name?: string | null }).display_name ?? null,
                                  full_name: (user as { full_name?: string | null }).full_name ?? null,
                                  profile_picture: user.profile_picture ?? null,
                                },
                              },
                            ],
                            user.id,
                          );
                        }
                        return;
                      }
                      void HapticFeedback.selection();
                      openStoryViewer(usersWithStories, usersWithStories[ownIdx].user_id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s50')}
                  >
                    {/* מסגרת בגודל העיגול — הפלוס ממוקם ביחס אליה, בדיוק כמו בעיגול «הוסף» */}
                    <View style={styles.statusOwnRingWrap}>
                      <StoryAvatarRing
                        size={68}
                        storyCount={Math.max(1, own?.story_count || pendingStories.length || 1)}
                        hasViewed={own ? own.has_viewed !== false : false}
                      >
                        {avatarInner}
                        {renderPendingOverlay()}
                      </StoryAvatarRing>
                      {/* הפלוס — הוספת סטורי נוסף */}
                      <Pressable
                        onPress={openAdd}
                        hitSlop={8}
                        style={[styles.statusAddBadge, styles.statusOwnAddBadge]}
                        accessibilityRole="button"
                        accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s48')}
                      >
                        <Ionicons name="add" size={13} color={tokens.colors.text.inverse} />
                      </Pressable>
                    </View>
                    <Text style={[styles.statusLabel, { color: tokens.colors.text.primary }]} numberOfLines={1}>{i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s51')}</Text>
                  </Pressable>
                </View>
              );
            })()}
            <View style={styles.statusStoryGap} />
            <ScrollView
              ref={storiesScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flex: 1 }}
              contentContainerStyle={styles.statusRowScroll}
              onContentSizeChange={() => {
                storiesScrollRef.current?.scrollToEnd({ animated: false });
              }}
            >
            {usersWithStories.map((s, idx) => {
              // הסטורי שלי מוצג בעיגול «הוסף» — לא כאן
              if (s.user_id === user?.id) return null;
              const firstShownIdx = usersWithStories.findIndex((u) => u.user_id !== user?.id);
              const avatar = s.user?.profile_picture;
              const displayName = s.user?.display_name || s.user?.full_name || i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s30');
              const isUnread = s.has_viewed === false;
              const isOwn = s.user_id === user?.id;
              const count = Math.max(1, s.story_count || 1);
              return (
                <View key={s.user_id} style={styles.statusStorySlot}>
                {idx > firstShownIdx ? <View style={styles.statusStoryGap} /> : null}
                <Pressable
                  style={({ pressed }) => [
                    styles.statusStoryItem,
                    pressed && { opacity: 0.72, transform: [{ scale: 0.94 }] },
                  ]}
                  onPress={() => {
                    const failed = isOwn ? pendingStories.find((p) => p.status === 'failed') : undefined;
                    if (failed) {
                      onPendingPress(failed);
                      return;
                    }
                    void HapticFeedback.selection();
                    openStoryViewer(usersWithStories, s.user_id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={isOwn ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s50') : displayName}
                >
                  <StoryAvatarRing
                    size={68}
                    storyCount={count}
                    hasViewed={!isUnread}
                  >
                    {avatar ? (
                      <Image source={{ uri: avatar }} style={styles.statusCircleImage} contentFit="cover" />
                    ) : (
                      <View style={styles.storyAvatarPlaceholder}>
                        <Ionicons
                          name="person"
                          size={22}
                          color={
                            isUnread
                              ? tokens.colors.text.secondary
                              : tokens.colors.text.tertiary
                          }
                        />
                      </View>
                    )}
                    {/* העלאה אופטימית — המצב על טבעת «שלי» עצמה */}
                    {isOwn ? renderPendingOverlay() : null}
                  </StoryAvatarRing>
                  <Text style={[styles.statusLabel, isOwn && { color: tokens.colors.text.primary }]} numberOfLines={1}>
                    {isOwn ? i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s51') : displayName}
                  </Text>
                </Pressable>
                </View>
              );
            })}
            </ScrollView>
          </View>

          <View style={styles.storiesDivider} />
          {/* Filters – Instagram style (search moved to header button → bottom sheet) */}
          <View style={styles.searchSection}>
            {/* סרגל הטאבים האחיד — רקע מחליק כמו בדף המסלול */}
            <SegmentedTabs
              options={(['all', 'unread', 'mentions'] as TabType[]).map((tab) => ({ id: tab, label: filterTabLabel(tab) }))}
              value={activeTab}
              onChange={setActiveTab}
            />
          </View>
    </View>
  );

  return (
    <View
      style={{ flex: 1, backgroundColor: 'transparent' }}
      // אבחון «קפיאה»: נגיעה שמגיעה למסך הקהילה (אם לא מודפס — שכבה אחרת בולעת את הנגיעות)
      onTouchStart={__DEV__ ? () => console.log('[story] touch reached community') : undefined}
    >
      <ChatSessionBackdrop />
      <MainDrawerRegistration />
      <CollapsingTitleBar
        title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s45')}
        scrollY={collapseScrollY}
        actions={barActions}
      />
      <RNSafeAreaView style={[styles.safeArea, tabBarContainerInset ? { paddingBottom: tabBarContainerInset + 1 } : null]} edges={tabBarInset ? [] : ['bottom']}>
        <View style={styles.container}>


          {/* Chat list card – raised surface with rounded top corners */}
          <View style={styles.listCard}>

          {/* Offline banner hidden globally per product decision */}

          {/* Chat List */}
          <View style={{ flex: 1, minHeight: 0 }}>
            <Animated.FlatList onScroll={collapseOnScroll} onLayout={refreshRing.onLayout} scrollEventThrottle={16}
              ListHeaderComponent={listHeader}
              data={listData}
              renderItem={renderRow}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={renderEmpty}
              refreshControl={
                <RefreshControl hideNative
                  // בטעינה הראשונה מוצג שלד הרשימה — בלי ספינר נוסף מעליו
                  refreshing={false}
                  onRefresh={async () => {
                    try {
                      await loadGroups();
                    } finally {
                      void HapticFeedback.impactLight();
                    }
                  }}
                  tintColor={tokens.colors.primary.main}
                />
              }
              showsVerticalScrollIndicator={false}
              contentContainerStyle={
                listData.length === 0
                  ? styles.emptyListContainer
                  : { paddingTop: 4, paddingBottom: 20 + tabBarScrollInset }
              }
              keyboardShouldPersistTaps="handled"
              initialNumToRender={16}
              maxToRenderPerBatch={10}
              windowSize={9}
              // off: on iOS a row detached by clipping comes back with a dead swipe (RNGH) — the groups further down
              // couldn't be swiped to mute / pin. The list is a few dozen rows; nothing to gain from clipping
              removeClippedSubviews={false}
              viewabilityConfig={viewabilityConfig}
              onViewableItemsChanged={onViewableItemsChanged}
            />
<RefreshRing ring={refreshRing} />
          </View>
          </View>
        </View>
      </RNSafeAreaView>

      {/* Join Group Bottom Sheet */}
      <JoinGroupBottomSheet
        visible={joinGroupSheet.visible}
        onClose={() => setJoinGroupSheet({ visible: false, group: null })}
        onJoin={() => joinGroupSheet.group && handleJoinGroup(joinGroupSheet.group)}
        group={joinGroupSheet.group}
        isJoining={isJoining}
        premiumLocked={!!joinGroupSheet.group && isPremiumLockedGroup(joinGroupSheet.group)}
        onUpgrade={() => {
          setJoinGroupSheet({ visible: false, group: null });
          (navigation as any).navigate('Profile', { screen: 'PremiumIntro' });
        }}
      />

      {/* Create Group Sheet — admins only */}
      <CreateGroupSheet
        visible={createGroupSheetVisible}
        onClose={() => setCreateGroupSheetVisible(false)}
        onCreated={() => {
          // בלי Alert (רטט ההצלחה כבר ניתן) — הקבוצה מופיעה ברשימה
          void loadGroups();
        }}
      />

      {/* Search Sheet — חיפוש בצ'אטים ובתוכן ההודעות */}
      {/* לפי הטופו (כמו «קבוצה חדשה»): קנבס ערכת הנושא, פינות xl, כותרת עם שברון */}
      <BottomSheet
        isOpen={searchSheetVisible}
        onClose={closeSearchSheet}
        snapPoints={[0.92]}
        edgeToEdge
        showHandle
        enablePanDownToClose
        useModal
        showBrandBackground={false}
        showBrandWatermark={false}
        backgroundColor={tokens.colors.background.primary}
        topCornerRadius={tokens.borderRadius.xl}
        contentPaddingBottom={0}
      >
        <View style={styles.searchSheetRoot}>
          <ChatSheetTopoHeader title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s47')} onClose={closeSearchSheet} />
          <AppSearchField
            ref={searchInputRef}
            placeholder={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s52')}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          <FlatList
            data={searchSheetRows}
            renderItem={renderSearchRow}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
            contentContainerStyle={{ paddingBottom: 24 }}
            ListEmptyComponent={
              <ChatSheetEmptyState
                icon="search-outline"
                title={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s53')}
                subtitle={i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.s54')}
              />
            }
          />
        </View>
      </BottomSheet>

      {/* יצירת סטורי — מסך AddStory בסטאק הראשי (openAddStoryScreen) */}

      {/* צופה הסטוריז — מסך StoryViewer בסטאק הראשי (openStoryViewer); בחזרה useFocusEffect מרענן את השורה */}
    </View>
  );
}

// ============================================
// Styles – Instagram DM inspired design
// ============================================

/** אייקוני ההחלקה — אותה ספרייה ואותו עובי קו (נעיצה / השתקה) */
const SWIPE_ICON_STROKE = 1.9;

