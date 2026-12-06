import { dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ActivityIndicator } from '../ui/AppSpinner';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import {
  AndroidSoftInputModes,
  KeyboardController,
  useGenericKeyboardHandler,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ChatComposerDock } from '../../components/chat/ChatComposerDock';
import { restoreAndroidSoftInputIfUnlocked } from '../../components/chat/androidChatKeyboard';
import {
  CHAT_COMPOSER_KEYBOARD_GAP,
  chatComposerSafeBottomInset,
} from '../../components/chat/chatInputLayout';
import { repliesSheetKeyboardShrink } from '../../screens/Tweets/repliesSheetKeyboard';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';
import { UserBadges, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import UICard from '../../components/ui/UICard';
import BottomSheet, {
  useBottomSheetClose,
} from '../../components/ui/BottomSheet/BottomSheet';
import { DayNavBlurButton, DAY_NAV_BUTTON_SIZE } from '../../components/ui/DayNavBlurButton';
import { useAuth } from '../../context/AuthContext';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import { openUserProfile } from '../../lib/openUserProfile';
import { InlineAppDialog } from '../../components/ui/InlineAppDialog';
import { formatPostTime } from '../../services/tweetsService';
import {
  MESSAGE_COMMENT_MAX_LEN,
  addMessageComment,
  deleteMessageComment,
  fetchMessageCommentById,
  fetchMessageComments,
  type MessageComment,
} from '../../services/chat/messageCommentsService';
import { subscribeToMessageComments } from '../../services/chat/chatRealtimeService';
import { HapticFeedback } from '../../utils/hapticFeedback';
import UserAvatarButton from '../../components/profile/UserAvatarButton';
import UserNameButton from '../../components/profile/UserNameButton';
import { EmptyState } from '../../components/ui/EmptyState';
import { openContentActionsOverModal } from '../moderation/contentActions';
import { useBlockedUsers } from '../../hooks/useBlockedUsers';
import { ensureUgcTermsAccepted } from '../moderation/ugcTermsGate';

import { PURE_WHITE } from '../ui/designTokensStatic';
/** ההודעה שמגיבים עליה (הכרזה) */
export type CommentTarget = { id: string; groupId: string };

type Props = {
  visible: boolean;
  post: CommentTarget | null;
  onClose: () => void;
  /** מנהל הקבוצה — יכול למחוק כל תגובה (בנוסף למנהל האפליקציה) */
  isGroupAdmin?: boolean;
};

const MAX_LEN = MESSAGE_COMMENT_MAX_LEN;
/**
 * fitContent + snapPoints = גובה השיט = גובה ה-snap (מעוגן לתחתית).
 * בלי fitContent ה-container בגובה מסך מלא + translateY חותך את ה-composer.
 */
const SHEET_SNAP = 0.9;

/**
 * תגובות להודעה בקבוצת הכרזות (שרשור, כמו וואטסאפ) — אותו מבנה ומקלדת כמו תגובות לציוץ.
 */
export default function MessageCommentsSheet({
  visible,
  post,
  onClose,
  isGroupAdmin = false,
}: Props) {
  const [panEnabled, setPanEnabled] = useState(true);
  const onBusyChange = useCallback((busy: boolean) => {
    setPanEnabled(!busy);
  }, []);

  return (
    <BottomSheet
      isOpen={visible}
      onClose={onClose}
      // המקלדת מנוהלת כאן (כיווץ הרשימה + ChatComposerDock) — בלי הרמה כפולה של השיט
      avoidKeyboard={false}
      snapPoints={[SHEET_SNAP]}
      fitContent
      enablePanDownToClose={panEnabled}
      edgeToEdge
      showHandle
      showBrandBackground={false}
      showBrandWatermark={false}
      contentPaddingBottom={0}
      topCornerRadius={28}
    >
      <MessageCommentsSheetBody
        visible={visible}
        post={post}
        onClose={onClose}
        isGroupAdmin={isGroupAdmin}
        onBusyChange={onBusyChange}
      />
    </BottomSheet>
  );
}

function MessageCommentsSheetBody({
  visible,
  post,
  onClose,
  isGroupAdmin = false,
  onBusyChange,
}: Props & { onBusyChange?: (busy: boolean) => void }) {
  const tokens = useDesignTokens();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const animatedClose = useBottomSheetClose();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  const [replies, setReplies] = useState<MessageComment[]>([]);
  const blockedUsers = useBlockedUsers();
  // תגובות של משתמשים חסומים מוסתרות
  const visibleReplies = useMemo(
    () => (blockedUsers.size === 0 ? replies : replies.filter((r) => !blockedUsers.has(r.userId))),
    [replies, blockedUsers],
  );
  // עדכון מונה התגובות בפיד — מחוץ ל-updater של setReplies (שרץ בזמן רינדור →
  // «Cannot update TweetsFeed while rendering PostRepliesSheetBody»)
  const repliesRef = useRef<MessageComment[]>([]);
  repliesRef.current = replies;
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const postId = post?.id ?? null;
  const postRef = useRef(post);
  postRef.current = post;

  // המונה על ההודעה מתעדכן מהשרת (טריגר + message_update) — כאן אין מה לדווח
  const notifyCount = useCallback((_id: string, _count: number) => {}, []);

  const loadSeqRef = useRef(0);
  const [reloadTick, setReloadTick] = useState(0);
  const listRef = useRef<FlatList<MessageComment>>(null);

  const refetch = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!visible || !postId) {
      loadSeqRef.current += 1;
      setReplies([]);
      setBody('');
      setBusy(false);
      setError(null);
      setLoading(false);
      return;
    }

    const seq = ++loadSeqRef.current;
    let cancelled = false;

    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const rows = await fetchMessageComments(postId);
        if (cancelled || seq !== loadSeqRef.current) return;
        setReplies(rows);
      } catch (e: any) {
        if (cancelled || seq !== loadSeqRef.current) return;
        setError(e?.message || i18n.t('auto.components__chat__MessageCommentsSheet.s1'));
        setReplies([]);
      } finally {
        if (!cancelled && seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, postId, notifyCount, reloadTick]);

  const canSubmit =
    !!postId &&
    !!user &&
    body.trim().length >= 1 &&
    body.trim().length <= MAX_LEN &&
    !busy;

  const handleClose = useCallback(() => {
    if (busy) return;
    void HapticFeedback.selection();
    if (animatedClose) animatedClose();
    else onClose();
  }, [busy, animatedClose, onClose]);

  const submit = useCallback(async () => {
    const current = postRef.current;
    if (!canSubmit || !current) return;
    if (!(await ensureUgcTermsAccepted())) return;
    setBusy(true);
    setError(null);
    void HapticFeedback.impactLight();
    try {
      const reply = await addMessageComment({
        messageId: current.id,
        groupId: current.groupId,
        body: body.trim(),
      });
      const prevReplies = repliesRef.current;
      if (!prevReplies.some((r) => r.id === reply.id)) {
        const next = [...prevReplies, reply];
        repliesRef.current = next;
        setReplies(next);
        notifyCount(current.id, next.length);
      }
      setBody('');
      void HapticFeedback.success();
      requestAnimationFrame(() => {
        listRef.current?.scrollToEnd({ animated: true });
      });
    } catch (e: any) {
      setError(e?.message || i18n.t('auto.components__chat__MessageCommentsSheet.s2'));
      void HapticFeedback.error();
    } finally {
      setBusy(false);
    }
  }, [body, canSubmit, notifyCount]);

  // זמן אמת: תגובה חדשה/נמחקה של אחרים בהודעה הפתוחה (מערוץ הקבוצה)
  useEffect(() => {
    return subscribeToMessageComments((e) => {
      const current = postRef.current;
      if (!current || e.messageId !== current.id) return;
      if (e.op === 'INSERT') {
        if (user && e.userId === user.id) return; // שלי — כבר נוספה מקומית
        if (repliesRef.current.some((r) => r.id === e.id)) return;
        void fetchMessageCommentById(e.id).then((c) => {
          if (!c || repliesRef.current.some((r) => r.id === c.id)) return;
          const next = [...repliesRef.current, c];
          repliesRef.current = next;
          setReplies(next);
        });
        return;
      }
      if (!repliesRef.current.some((r) => r.id === e.id)) return;
      const next = repliesRef.current.filter((r) => r.id !== e.id);
      repliesRef.current = next;
      setReplies(next);
    });
  }, [user]);

  // אישור מחיקה בתוך השיט: דיאלוג האפליקציה (Modal ברמת השורש) נפתח *מתחת* לשיט ולא נראה —
  // לכן לחיצה על מחיקה «לא עשתה כלום». InlineAppDialog מצויר בתוך השיט.
  const [pendingDelete, setPendingDelete] = useState<MessageComment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const handleDelete = useCallback((reply: MessageComment) => {
    setDeleteError(null);
    setPendingDelete(reply);
  }, []);
  const confirmDelete = useCallback(async () => {
    const reply = pendingDelete;
    const current = postRef.current;
    if (!reply || !current) return;
    setDeleting(true);
    try {
      await deleteMessageComment(reply.id);
      const next = repliesRef.current.filter((r) => r.id !== reply.id);
      repliesRef.current = next;
      setReplies(next);
      notifyCount(current.id, next.length);
      void HapticFeedback.success();
      setPendingDelete(null);
    } catch {
      setDeleteError(i18n.t('auto.components__chat__MessageCommentsSheet.s3'));
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, notifyCount]);

  const composerPaddingBottom = useMemo(
    () => chatComposerSafeBottomInset(insets.bottom),
    [insets.bottom],
  );

  // Android: ADJUST_NOTHING בזמן שהשיט פתוח — כמו ChatComposerDock בצ'אט
  useEffect(() => {
    if (!visible) return;
    if (Platform.OS === 'android') {
      try {
        KeyboardController.setInputMode(
          AndroidSoftInputModes.SOFT_INPUT_ADJUST_NOTHING,
        );
      } catch {
        // non-critical
      }
    }
    return () => {
      restoreAndroidSoftInputIfUnlocked();
    };
  }, [visible]);

  // כווץ את עמוד התגובות — לא translateY. תרגום הרשימה (ChatKeyboardFollow)
  // דחף את הציוץ המקורי ואת הבועות מחוץ לשיט.
  const composerInsetSV = useSharedValue(composerPaddingBottom);
  useEffect(() => {
    composerInsetSV.value = composerPaddingBottom;
  }, [composerPaddingBottom, composerInsetSV]);

  const listShrinkH = useSharedValue(0);
  useGenericKeyboardHandler(
    {
      onMove: (event) => {
        'worklet';
        listShrinkH.value = repliesSheetKeyboardShrink(
          event.height,
          composerInsetSV.value,
          CHAT_COMPOSER_KEYBOARD_GAP,
        );
      },
      onEnd: (event) => {
        'worklet';
        listShrinkH.value = repliesSheetKeyboardShrink(
          event.height,
          composerInsetSV.value,
          CHAT_COMPOSER_KEYBOARD_GAP,
        );
      },
    },
    [],
  );
  const listShrinkStyle = useAnimatedStyle(() => ({
    paddingBottom: listShrinkH.value,
  }));

  const repliesList =
    loading && replies.length === 0 ? (
      <View style={styles.listLoading}>
        <ActivityIndicator color={tokens.colors.primary.main} />
      </View>
    ) : (
      <FlatList
        ref={listRef}
        data={visibleReplies}
        keyExtractor={(item) => item.id}
        style={styles.list}
        // בלי תגובות: התוכן ממלא את השיט כדי שהמצב הריק יעמוד באמצע ולא ידבק למעלה
        contentContainerStyle={[styles.listContent, visibleReplies.length === 0 && { flexGrow: 1 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          !loading ? (
            <EmptyState
              compact
              onCard
              icon="chatbubbles-outline"
              title={i18n.t('auto.components__chat__MessageCommentsSheet.s4')}
              subtitle={i18n.t('auto.components__chat__MessageCommentsSheet.emptySub')}
            />
          ) : undefined
        }
        ListHeaderComponent={
          loading && replies.length > 0 ? (
            <View style={styles.inlineLoading}>
              <ActivityIndicator
                size="small"
                color={tokens.colors.primary.main}
              />
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const isMine = !!user && item.userId === user.id;
          // מחיקה: התגובה שלי, מנהל אפליקציה או מנהל הקבוצה (RLS בהתאם)
          const canDelete = isMine || isAdmin || isGroupAdmin;
          return (
            <View style={styles.replyRow}>
              <UserAvatarButton
                userId={item.author.id}
                name={item.author.displayName}
                uri={item.author.avatarUrl}
                size={36}
                onPress={() => {
                  handleClose();
                  setTimeout(() => openUserProfile(item.author.id), 260);
                }}
              />
              <View style={styles.replyMain}>
                <View style={styles.replyMeta}>
                  <UserNameButton
                    userId={item.author.id}
                    name={item.author.displayName}
                    // סוגרים את השיט קודם — אחרת הוא נשאר מעל הפרופיל
                    onPress={() => {
                      handleClose();
                      setTimeout(() => openUserProfile(item.author.id), 260);
                    }}
                    style={[
                      styles.replyName,
                      { color: tokens.colors.text.primary },
                    ]}
                    numberOfLines={1}
                  />
                  <UserBadges
                    userId={item.author.id}
                    size={badgeSizeForLineHeight(APP_TYPE.cardTitle.lineHeight)}
                  />
                  <View style={styles.replyMetaSpacer} />
                  {!isMine ? (
                    <TouchableOpacity
                      onPress={() =>
                        void openContentActionsOverModal({
                          targetType: 'message_comment',
                          targetId: item.id,
                          targetUserId: item.author.id,
                          targetName: item.author.displayName,
                          snapshot: item.body,
                        })
                      }
                      hitSlop={8}
                      accessibilityLabel="אפשרויות: דיווח או חסימה"
                      style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Ionicons name="ellipsis-horizontal" size={15} color={tokens.colors.text.secondary} />
                    </TouchableOpacity>
                  ) : null}
                  {canDelete ? (
                    <TouchableOpacity
                      onPress={() => handleDelete(item)}
                      hitSlop={8}
                      accessibilityLabel={i18n.t('auto.components__chat__MessageCommentsSheet.s5')}
                      style={{
                        width: 24,
                        height: 24,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={15}
                        color={tokens.colors.text.secondary}
                      />
                    </TouchableOpacity>
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.replyTime,
                    { color: tokens.colors.text.secondary },
                  ]}
                >
                  {formatPostTime(item.createdAt)}
                </Text>
                <Text
                  style={[
                    styles.replyBody,
                    { color: tokens.colors.text.primary },
                  ]}
                >
                  {item.body}
                </Text>
              </View>
            </View>
          );
        }}
      />
    );

  return (
      <View style={styles.sheetRoot}>
      <Animated.View style={[styles.container, listShrinkStyle]}>
        <View style={styles.header}>
          <DayNavBlurButton
            onPress={handleClose}
            size={DAY_NAV_BUTTON_SIZE}
            style={styles.headerIconButton}
            accessibilityLabel={i18n.t('auto.components__chat__MessageCommentsSheet.s6')}
            disabled={busy}
          >
            <Ionicons
              name={dirIcon('chevron-forward')}
              size={22}
              color={tokens.colors.text.primary}
            />
          </DayNavBlurButton>
          <View style={styles.headerCenter}>
            <Text
              style={[styles.headerTitle, { color: tokens.colors.text.primary }]}
              numberOfLines={1}
            >{i18n.t('auto.components__chat__MessageCommentsSheet.s7')}</Text>
          </View>
          <View style={styles.headerSideSpacer} />
        </View>

        <View style={styles.listWrap}>
          {repliesList}
        </View>

        {error ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: (tokens.colors.danger.main) + '1f',
                borderColor: (tokens.colors.danger.main) + '66',
              },
            ]}
          >
            <Text style={[styles.bannerText, { color: tokens.colors.text.primary }]}>
              {error}
            </Text>
            {postId ? (
              <TouchableOpacity onPress={refetch} hitSlop={8}>
                <Text
                  style={{
                    color: tokens.colors.text.primary,
                    ...APP_TYPE.caption,
                  }}
                >{i18n.t('auto.components__chat__MessageCommentsSheet.s8')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </Animated.View>

      <ChatComposerDock bottomInset={composerPaddingBottom}>
        <View
          style={[
            styles.composer,
            {
              borderTopColor: tokens.colors.border.divider,
              backgroundColor: tokens.colors.background.cardSolid,
              paddingBottom: composerPaddingBottom,
            },
          ]}
        >
          <View style={styles.composerInputWrap}>
            <UICard
              variant="glass"
              glassIntensity="light"
              padding="none"
              style={[styles.composerInputCard, { backgroundColor: tokens.colors.background.primary }]}
              contentContainerStyle={styles.composerInputCardInner}
            >
              <TextInput
                value={body}
                onChangeText={setBody}
                placeholder={user ? i18n.t('auto.components__chat__MessageCommentsSheet.s9') : i18n.t('auto.components__chat__MessageCommentsSheet.s10')}
                placeholderTextColor={tokens.colors.text.tertiary}
                multiline
                maxLength={MAX_LEN}
                editable={!!user && !busy}
                style={[styles.composerInput, { color: tokens.colors.text.primary, writingDirection: TEXT_DIR }]}
                textAlign="right"
                textAlignVertical="center"
              />
            </UICard>
          </View>
          <TouchableOpacity
            onPress={() => {
              void submit();
            }}
            disabled={!canSubmit}
            style={[
              styles.sendBtn,
              {
                backgroundColor: canSubmit
                  ? tokens.colors.primary.lightCta
                  : tokens.colors.background.primary,
              },
            ]}
            accessibilityLabel={i18n.t('auto.components__chat__MessageCommentsSheet.s11')}
          >
            {busy ? (
              <ActivityIndicator size="small" color={tokens.colors.text.inverse} />
            ) : (
              <Ionicons
                name="arrow-up"
                size={20}
                color={canSubmit ? PURE_WHITE : tokens.colors.text.tertiary}
              />
            )}
          </TouchableOpacity>
        </View>
      </ChatComposerDock>
      <InlineAppDialog
        visible={!!pendingDelete}
        title={i18n.t('auto.components__chat__MessageCommentsSheet.s12')}
        message={deleteError || i18n.t('auto.components__chat__MessageCommentsSheet.s13')}
        icon="trash-outline"
        onBackdropPress={deleting ? undefined : () => setPendingDelete(null)}
        buttons={[
          { text: i18n.t('auto.components__chat__MessageCommentsSheet.s14'), style: 'destructive', onPress: () => void confirmDelete(), loading: deleting },
          { text: i18n.t('auto.components__chat__MessageCommentsSheet.s15'), style: 'cancel', onPress: () => setPendingDelete(null) },
        ]}
      />
      </View>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  const r = tokens.borderRadius;
  return StyleSheet.create({
    sheetRoot: {
      flex: 1,
      minHeight: 0,
      overflow: 'hidden',
    },
    container: {
      flex: 1,
      minHeight: 0,
      overflow: 'hidden',
    },
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingBottom: APP_LAYOUT.cardTitleToBodyGap,
      gap: 10,
      flexShrink: 0,
    },
    headerIconButton: {
      alignSelf: 'center',
      backgroundColor: tokens.colors.background.primary,
    },
    headerCenter: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerSideSpacer: {
      width: DAY_NAV_BUTTON_SIZE,
      height: DAY_NAV_BUTTON_SIZE,
    },
    headerTitle: {
      fontSize: APP_TYPE.sectionTitle.fontSize,
      fontWeight: APP_TYPE.sectionTitle.fontWeight,
      lineHeight: APP_TYPE.sectionTitle.lineHeight,
      letterSpacing: APP_TYPE.sectionTitle.letterSpacing,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
      width: '100%',
    },
    listWrap: {
      flex: 1,
      minHeight: 0,
      overflow: 'hidden',
    },
    list: {
      flex: 1,
    },
    listContent: {
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingBottom: APP_LAYOUT.screenPaddingHorizontal,
    },
    listLoading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 24,
    },
    inlineLoading: {
      alignItems: 'center',
      paddingVertical: 8,
    },
    replyRow: {
      flexDirection: 'row-reverse',
      gap: 10,
      alignItems: 'flex-start',
      paddingVertical: 10,
    },
    emptyText: {
      ...APP_TYPE.body,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
      paddingVertical: APP_LAYOUT.sectionGap,
    },
    replyMain: {
      flex: 1,
      minWidth: 0,
    },
    replyMeta: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: APP_LAYOUT.stackGapSmall,
    },
    replyMetaSpacer: {
      flex: 1,
    },
    replyName: {
      fontSize: APP_TYPE.cardTitle.fontSize,
      lineHeight: APP_TYPE.cardTitle.lineHeight,
      fontWeight: APP_TYPE.cardTitle.fontWeight,
      flexShrink: 1,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    replyTime: {
      ...APP_TYPE.caption,
      marginTop: 1,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    replyBody: {
      ...APP_TYPE.cardBody,
      marginTop: 4,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    banner: {
      marginHorizontal: 16,
      marginBottom: 8,
      borderWidth: 0,
      borderRadius: r.xl,
      paddingHorizontal: 12,
      paddingVertical: 10,
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 10,
      flexShrink: 0,
    },
    bannerText: {
      flex: 1,
      ...APP_TYPE.cardSubtitle,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    // ChatComposerDock כופה LTR — ילד ראשון = שמאל (שדה), שני = ימין (שליחה)
    composer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 10,
      paddingHorizontal: 14,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexGrow: 0,
      flexShrink: 0,
    },
    // flex:1 כאן (רוחב ליד כפתור השליחה) — לא על UICard, כדי שלא יימתח לגובה השיט
    composerInputWrap: {
      flex: 1,
      minWidth: 0,
      flexGrow: 1,
      flexShrink: 1,
      justifyContent: 'flex-end',
    },
    composerInputCard: {
      borderRadius: 30,
      overflow: 'hidden',
      minHeight: 44,
      flexGrow: 0,
      width: '100%',
    },
    composerInputCardInner: {
      justifyContent: 'center',
    },
    composerInput: {
      minHeight: 44,
      maxHeight: 110,
      ...APP_TYPE.body,
      paddingHorizontal: APP_LAYOUT.cardPadding,
      paddingVertical: 11,
      writingDirection: TEXT_DIR,
      textAlign: 'right',
    },
    sendBtn: {
      width: 44,
      height: 44,
      borderRadius: r.full,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 0,
    },
  });
}
