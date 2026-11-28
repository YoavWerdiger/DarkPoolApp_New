import { ROOT_DIR, UI_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import React, { useEffect, useMemo, useCallback, useState, useRef } from 'react';
import { View, StyleSheet, Text, Platform, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MessageSnapshot } from '../../types/MessageSnapshot';
import ReactionBar from './ReactionBar';
import { ReactionPickerContent } from './ReactionPicker';
import ContextMenu from './ContextMenu';
import { supabase } from '../../lib/supabase';
import { ChatSheetContent, ChatSheetTopoHeader, useChatFitContentSnap } from './ChatBottomSheet';
import BottomSheet from '../ui/BottomSheet/BottomSheet';
import { APP_LAYOUT } from '../ui/appLayout';
import { SHEET_CLOSE_MS, SHEET_OPEN_MS, SHEET_EASE_OUT } from '../ui/BottomSheet/sheetMotion';
import Reanimated, { FadeInDown } from 'react-native-reanimated';
import { useDesignTokens } from '../ui/DesignTokens';
import { LIGHT_CANVAS, PURE_BLACK, PURE_WHITE, greyAlpha } from '../ui/designTokensStatic';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import TradeMessage from './TradeMessage';
import { Image, Image as ExpoImage } from 'expo-image';
import { getCachedChatMediaDisplayUri, getChatMediaDisplayUri } from '../../services/chat/chatSignedMediaUrl';

/** ממוזערת בתצוגת ההודעה בשיט — נתיב storage נחתם, URL/קובץ מקומי משמש ישירות */
function PreviewThumb({ src, style }: { src?: string | null; style: any }) {
  const direct = src && /^(https?:|file:|content:)/.test(src) ? src : null;
  const [uri, setUri] = useState<string | null>(direct ?? getCachedChatMediaDisplayUri(src));
  useEffect(() => {
    if (uri || !src) return;
    let cancelled = false;
    void getChatMediaDisplayUri(src).then((u) => {
      if (!cancelled) setUri(u);
    });
    return () => {
      cancelled = true;
    };
  }, [src, uri]);
  return uri ? (
    <ExpoImage source={{ uri }} style={style} contentFit="cover" transition={120} cachePolicy="memory-disk" />
  ) : (
    <View style={[style, { backgroundColor: greyAlpha(0.18) }]} />
  );
}

import { logger } from '../../utils/logger';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { blackAlpha } from '../../components/ui/designTokensStatic';

const SCREEN_HEIGHT = Dimensions.get('window').height;


type ParsedTrade = {
  id: string;
  symbol: string;
  direction: 'long' | 'short';
  entry_price: number;
  exit_price: number;
  quantity: number;
  entry_date: string;
  exit_date: string;
  pnl: number;
  return_percentage?: number;
  notes?: string;
};

function isTradeMessageType(type?: string): boolean {
  return (type ?? '').toLowerCase() === 'trade';
}

function parseTradeFromContent(content: string): ParsedTrade | null {
  if (!content?.trim()) return null;
  try {
    const o = JSON.parse(content.trim()) as { trade?: ParsedTrade };
    const t = o.trade;
    if (!t || typeof t.symbol !== 'string') return null;
    return t;
  } catch {
    return null;
  }
}

interface LongPressOverlayProps {
  visible: boolean;
  message: MessageSnapshot | null;
  onClose: () => void;
  onAction: (actionName: string, payload?: any) => void;
}


/** תפקיד אדמין לפי קבוצה — נטען פעם אחת בכניסה לצ'אט, לא בכל לונג-פרס */
const groupAdminCache = new Map<string, boolean>();

export async function prefetchGroupAdminRole(groupId: string): Promise<boolean> {
  const cached = groupAdminCache.get(groupId);
  if (cached !== undefined) return cached;
  try {
    // getSession מקומי (getUser = קריאת רשת)
    const { data: sess } = await supabase.auth.getSession();
    const userId = sess.session?.user?.id;
    if (!userId) return false;
    const { data, error } = await supabase
      .from('chat_group_members')
      .select('role')
      .eq('group_id', groupId)
      .eq('user_id', userId)
      .maybeSingle();
    const admin = !error && !!data && (data.role === 'admin' || data.role === 'owner');
    if (!error) groupAdminCache.set(groupId, admin);
    return admin;
  } catch (error) {
    logger.error('LongPressOverlay', 'Failed to fetch role', error);
    return false;
  }
}

export default function LongPressOverlay({
  visible,
  message,
  onClose,
  onAction
}: LongPressOverlayProps) {
  const insets = useSafeAreaInsets();
  const [isAdmin, setIsAdmin] = useState(() =>
    message?.channelId ? groupAdminCache.get(message.channelId) ?? false : false,
  );
  const DesignTokens = useDesignTokens();
  const messagePreviewStyles = useMemo(() => createMessagePreviewStyles(DesignTokens), [DesignTokens]);

  // שומרים את ההודעה גם כשההורה מאפס message=null יחד עם visible=false —
  // אחרת return null מיידי תולש את ה-Modal בלי visible=false, ואז focus למקלדת נכשל.
  const cachedMessageRef = useRef<MessageSnapshot | null>(null);
  if (message) cachedMessageRef.current = message;
  const displayMessage = message ?? cachedMessageRef.current;

  const [keepMounted, setKeepMounted] = useState(visible);
  useEffect(() => {
    if (visible) {
      setKeepMounted(true);
      return;
    }
    if (!keepMounted) return;
    const t = setTimeout(() => setKeepMounted(false), SHEET_CLOSE_MS + 60);
    return () => clearTimeout(t);
  }, [visible, keepMounted]);

  // הערכת snap ראשונית לפי תוכן (עד onLayout מדייק) — כמו ReactionDetails
  const initialSnapEstimate = useMemo(() => {
    if (!displayMessage) return 0.35;
    const mainCount = 4
      + (displayMessage.isMe && !displayMessage.id?.toString().startsWith('temp-') ? 1 : 0)
      + (isAdmin ? 1 : 0);
    const dangerCount = (displayMessage.isMe ? 1 : 0) + (displayMessage.isMe || isAdmin ? 1 : 0);
    const previewLines = displayMessage.content
      ? Math.min(4, displayMessage.content.split('\n').length + Math.ceil(displayMessage.content.length / 40))
      : 0;
    const isTrade = isTradeMessageType(displayMessage.type) || !!parseTradeFromContent(displayMessage.content);
    const isMediaMsg = !!displayMessage.mediaUrl && (displayMessage.type === 'image' || displayMessage.type === 'video');
    const previewPx = isTrade
      ? 220
      : 64 + previewLines * 20 + (isMediaMsg ? 250 : 0);
    const reactionPx = 58;
    // שורות תפריט לפי הטופו (~51px לשורה) + מרווח בין הכרטיסים
    const menuRowPx = 51;
    const menuPx = (mainCount + dangerCount) * menuRowPx + (dangerCount > 0 ? 12 : 0) + 8;
    const headerPx = 52;
    const estimatedPx = headerPx + previewPx + reactionPx + menuPx + 42 + Math.max(insets.bottom, 16);
    return Math.min(0.88, Math.max(0.22, estimatedPx / SCREEN_HEIGHT));
  }, [displayMessage, isAdmin, insets.bottom]);

  // מקום לתצוגת ההודעה = גובה השיט המקסימלי פחות הכותרת, הריאקציות, כרטיסי התפריט והריפוד.
  // הודעה גבוהה (תמונה גדולה) מוקטנת פרופורציונלית — אחרת «מחק לכולם» נחתך מתחת למסך
  const SHEET_MAX_SNAP = 0.94;
  const sheetBottomPadRef = useRef(Math.max(insets.bottom, 16));
  // גבהים מדודים (לא הערכה) של הכותרת ושל ריאקציות+תפריט — התצוגה מוקטנת רק בכמה שצריך
  const [headerH, setHeaderH] = useState(0);
  const [restH, setRestH] = useState(0);
  const maxPreviewPx = useMemo(() => {
    if (!headerH || !restH) return SCREEN_HEIGHT;
    const handlePx = 36;
    return Math.max(160, SCREEN_HEIGHT * SHEET_MAX_SNAP - handlePx - headerH - restH - sheetBottomPadRef.current);
  }, [headerH, restH]);
  const [previewNaturalH, setPreviewNaturalH] = useState(0);
  const previewScale = previewNaturalH > maxPreviewPx ? maxPreviewPx / previewNaturalH : 1;

  // snap לפי גובה מדוד — אותו hook כמו שאר ה-sheets
  const { snapPoint, onContentLayout } = useChatFitContentSnap(
    initialSnapEstimate,
    SHEET_MAX_SNAP,
    0.12,
    `${displayMessage?.id ?? ''}-${visible}-${isAdmin}`,
  );

  const sheetBottomPad = useMemo(() => {
    const minBottom = Platform.OS === 'android' ? 16 : 8;
    return Math.max(insets.bottom, minBottom);
  }, [insets.bottom]);
  sheetBottomPadRef.current = sheetBottomPad;

  const currentUserReaction = useMemo(() => {
    if (!displayMessage?.reactions || !Array.isArray(displayMessage.reactions)) return null;
    const myReaction = displayMessage.reactions.find((r: any) =>
      r.reacted_by_me === true
    );
    return myReaction?.emoji || null;
  }, [displayMessage?.reactions]);

  // תפקיד מקאש (נטען בכניסה לצ'אט) — התפריט נפתח בתוכן הסופי מהפריים הראשון.
  // קודם: 2 קריאות רשת בכל פתיחה, ושורת האדמין נוספה אחרי הנחיתה → «קפיצה שנייה».
  useEffect(() => {
    const channelId = displayMessage?.channelId;
    if (!channelId) return;
    const cached = groupAdminCache.get(channelId);
    if (cached !== undefined) {
      setIsAdmin(cached);
      return;
    }
    let alive = true;
    void prefetchGroupAdminRole(channelId).then((admin) => {
      if (alive) setIsAdmin(admin);
    });
    return () => {
      alive = false;
    };
  }, [displayMessage?.channelId]);


  const handleReaction = useCallback((emoji: string) => {
    onAction('react', { messageId: displayMessage?.id, emoji });
  }, [displayMessage?.id, onAction]);

  // «+» — הבורר נפתח בתוך אותו שיט (החלפת תוכן + התאמת גובה), במקום לסגור ולפתוח שיט חדש
  const [pickerMode, setPickerMode] = useState(false);
  useEffect(() => {
    if (!visible) setPickerMode(false);
  }, [visible]);
  useEffect(() => {
    setPickerMode(false);
  }, [displayMessage?.id]);
  const handleOpenPicker = useCallback(() => {
    setPickerMode(true);
  }, []);

  const handleOptionSelect = useCallback((option: string) => {
    onAction(option, displayMessage);
  }, [displayMessage, onAction]);

  if (!displayMessage || (!visible && !keepMounted)) {
    return null;
  }

  const renderMessagePreview = () => {
    const timeText = displayMessage.timestamp
      ? format(new Date(displayMessage.timestamp), 'HH:mm')
      : displayMessage.createdAt
      ? format(new Date(displayMessage.createdAt), 'HH:mm')
      : '';

    const contentTrimmed = (displayMessage.content ?? '').trim();
    const isAudio =
      displayMessage.type === 'audio' ||
      (displayMessage.type as string) === 'voice' ||
      (contentTrimmed.startsWith('{') && contentTrimmed.includes('waveformData'));
    const isMedia = !!(displayMessage.mediaUrl && (displayMessage.type === 'image' || displayMessage.type === 'video'));
    const mediaIcon = isAudio ? 'mic' : displayMessage.type === 'video' ? 'videocam' : 'image';
    const mediaLabel = isAudio ? i18n.t('auto.components__chat__LongPressOverlay.s1') : displayMessage.type === 'video' ? i18n.t('auto.components__chat__LongPressOverlay.s2') : i18n.t('auto.components__chat__LongPressOverlay.s3');
    const tradeFromContent = parseTradeFromContent(displayMessage.content);
    const isTrade = isTradeMessageType(displayMessage.type) || !!tradeFromContent;
    const tradePayload = tradeFromContent;

    const isMe = displayMessage.isMe;
    const p = messagePreviewStyles;
    const mediaIconColor = isMe
      ? DesignTokens.colors.bubbleMeText
      : DesignTokens.colors.text.secondary;

    return (
      <View style={[p.previewWrap, isMe ? p.previewWrapMe : p.previewWrapOther]}>
        <View style={p.row}>
          {!isMe && (
            <View style={p.avatarCol}>
              {displayMessage.senderAvatar ? (
                <Image source={{ uri: displayMessage.senderAvatar }} style={p.avatar} />
              ) : (
                <View style={[p.avatar, p.avatarFallback]}>
                  <Text style={p.avatarLetter}>
                    {(displayMessage.senderName ?? '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
          )}

          <View style={[p.bubble, isMe ? p.myBubble : p.theirBubble, isTrade && p.tradeBubble]}>
            {!isMe && displayMessage.senderName ? (
              <Text style={p.senderName} numberOfLines={1}>{displayMessage.senderName}</Text>
            ) : null}

            {isTrade && tradePayload ? (
              <TradeMessage trade={tradePayload} isMe={!!isMe} embeddedInBubble />
            ) : (
              <>
                {isMedia ? (
                  (displayMessage.albumThumbs?.length ?? 0) > 1 ? (
                    <View style={p.albumGrid}>
                      {displayMessage.albumThumbs!.slice(0, 4).map((t, i) => (
                        <View key={`${t}-${i}`} style={p.albumCell}>
                          <PreviewThumb src={t} style={p.albumImg} />
                          {i === 3 && displayMessage.albumThumbs!.length > 4 ? (
                            <View style={p.albumMore}>
                              <Text style={p.albumMoreText}>+{displayMessage.albumThumbs!.length - 4}</Text>
                            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ) : (
                    <View>
                      <PreviewThumb
                        src={displayMessage.mediaThumbUrl || displayMessage.mediaUrl}
                        style={[
                          p.mediaImg,
                          {
                            aspectRatio:
                              displayMessage.mediaWidth && displayMessage.mediaHeight
                                ? Math.min(1.15, Math.max(0.65, displayMessage.mediaWidth / displayMessage.mediaHeight))
                                : 0.9,
                          },
                        ]}
                      />
                      {displayMessage.type === 'video' ? (
                        <View style={p.playBadge}>
                          <Ionicons name="play" size={20} color={PURE_WHITE} />
                        </View>
                      ) : null}
                    </View>
                  )
                ) : null}
                {isAudio ? (
                  <View style={p.mediaRow}>
                    <Ionicons name={mediaIcon as any} size={16} color={mediaIconColor} />
                    <Text style={[p.mediaText, isMe && p.myMediaText]}>{mediaLabel}</Text>
                  </View>
                ) : null}

                {displayMessage.content && !isAudio ? (
                  <Text style={[p.msgText, isMe ? p.myText : p.theirText]} numberOfLines={4}>
                    {displayMessage.content}
                  </Text>
                ) : null}
              </>
            )}

            <Text style={[p.timeText, isMe ? p.myTime : p.theirTime, isTrade && p.timeInTradeBubble]}>
              {timeText}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    // אותו שיט כמו 3 הנקודות ביומן: קנבס של ערכת הנושא, פינות xl, כותרת עם שברון
    <BottomSheet
      isOpen={visible}
      onClose={onClose}
      snapPoints={[snapPoint]}
      fitContent
      edgeToEdge
      showHandle
      enablePanDownToClose
      useModal
      showBrandBackground={false}
      backgroundColor={DesignTokens.colors.background.primary}
      topCornerRadius={DesignTokens.borderRadius.xl}
      contentPaddingBottom={0}
    >
      {/* direction:ltr — FlatList inverted + forceRTL הופכים את ציר X;
          בתוך השיט בלי inverted, חייבים LTR כדי ש-other יישאר משמאל כמו בצ׳אט. */}
      {pickerMode ? (
        <View onLayout={onContentLayout}>
          {/* כניסה רכה בזמן שהשיט גדל — לא החלפה בפריים אחד */}
          <Reanimated.View entering={FadeInDown.duration(SHEET_OPEN_MS).easing(SHEET_EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 16 }] })}>
            <ReactionPickerContent
              onClose={onClose}
              onReaction={handleReaction}
              messageReactions={displayMessage.reactions ?? []}
            />
          </Reanimated.View>
        </View>
      ) : (
      <ChatSheetContent
        style={{
          direction: ROOT_DIR,
          paddingBottom: sheetBottomPad,
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          backgroundColor: 'transparent',
        }}
        onLayout={onContentLayout}
      >
        <View style={{ direction: UI_DIR }} onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
          <ChatSheetTopoHeader title={i18n.t('auto.components__chat__LongPressOverlay.s4')} onClose={onClose} />
        </View>
        {/* מוקטן פרופורציונלית מהפינה של הבועה אם אין מקום (בלי לגעת במרווחי הכרטיסים) */}
        <View style={previewScale < 1 ? { height: previewNaturalH * previewScale, overflow: 'hidden' } : undefined}>
          <View
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              if (h > 0 && Math.abs(h - previewNaturalH) > 1) setPreviewNaturalH(h);
            }}
            style={
              previewScale < 1
                ? {
                    transform: [{ scale: previewScale }],
                    transformOrigin: displayMessage.isMe ? 'top right' : 'top left',
                  }
                : undefined
            }
          >
            {renderMessagePreview()}
          </View>
        </View>

        <View onLayout={(e) => setRestH(e.nativeEvent.layout.height)}>
          <View style={styles.reactionWrapper}>
            <ReactionBar
              onReaction={handleReaction}
              currentReaction={currentUserReaction}
              onOpenPicker={handleOpenPicker}
            />
          </View>

          <ContextMenu
            onSelect={handleOptionSelect}
            isAdmin={isAdmin}
            isMe={displayMessage.isMe}
            canEdit={!displayMessage.id?.toString().startsWith('temp-')}
            canForward={(displayMessage.type as string) !== 'poll'}
          />
        </View>
      </ChatSheetContent>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  reactionWrapper: {
    alignItems: 'stretch',
    marginTop: 8,
    marginBottom: 12,
  },
});

const createMessagePreviewStyles = (tokens: any) => {
  const isDarkMode = tokens.colors.background.primary !== LIGHT_CANVAS;
  return StyleSheet.create({
  previewWrap: {
    paddingTop: tokens.spacing.sm,
    paddingBottom: tokens.spacing.base,
    width: '100%',
  },
  previewWrapMe: {
    alignItems: 'flex-end',
  },
  previewWrapOther: {
    alignItems: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    maxWidth: '80%',
  },
  avatarCol: {
    marginRight: 6,
    marginBottom: 2,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  avatarFallback: {
    backgroundColor: tokens.colors.border.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontSize: 12,
    fontWeight: '600',
    color: tokens.colors.text.primary,
  },
  bubble: {
    flexShrink: 1,
    borderRadius: 16,
    paddingTop: 4,
    paddingBottom: 5,
    paddingHorizontal: 9,
    shadowColor: isDarkMode ? PURE_BLACK : 'transparent',
    shadowOffset: isDarkMode ? { width: 0, height: 1 } : { width: 0, height: 0 },
    shadowOpacity: isDarkMode ? 0.16 : 0,
    shadowRadius: isDarkMode ? 3 : 0,
    elevation: isDarkMode ? 2 : 0,
  },
  myBubble: {
    backgroundColor: tokens.colors.bubbleMe,
    borderBottomRightRadius: 16,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomLeftRadius: 16,
  },
  theirBubble: {
    backgroundColor: tokens.colors.bubbleOther,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tokens.colors.border.primary,
    borderBottomLeftRadius: 4,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
  },
  tradeBubble: {
    paddingHorizontal: 0,
    paddingTop: 0,
    overflow: 'hidden',
  },
  senderName: {
    fontSize: 12,
    fontWeight: '600',
    color: tokens.colors.primary.main,
    textAlign: 'right',
    alignSelf: 'stretch',
    marginTop: 0,
    marginBottom: 1,
    lineHeight: 16,
  },
  mediaImg: {
    width: 220,
    borderRadius: 12,
    marginTop: 4,
    marginBottom: 2,
  },
  albumGrid: {
    width: 220,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
    marginTop: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  albumCell: {
    width: 109,
    height: 109,
  },
  albumImg: {
    width: '100%',
    height: '100%',
  },
  albumMore: {
    ...StyleSheet.absoluteFill,
    backgroundColor: blackAlpha(0.45),
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumMoreText: {
    color: PURE_WHITE,
    fontSize: 22,
    fontWeight: '700',
  },
  playBadge: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginTop: -20,
    marginLeft: -20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: StaticDesignTokens.colors.onMedia.scrimHalf,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
  },
  mediaText: {
    fontSize: 14,
    color: tokens.colors.text.secondary,
  },
  myMediaText: {
    color: tokens.colors.bubbleMeText,
  },
  msgText: {
    fontSize: 16,
    lineHeight: 21,
    textAlign: 'right',
    marginTop: 0,
  },
  myText: {
    color: tokens.colors.bubbleMeText,
  },
  theirText: {
    color: tokens.colors.text.primary,
  },
  timeText: {
    fontSize: 11,
    alignSelf: 'flex-end',
    marginTop: 3,
  },
  myTime: {
    color: tokens.colors.bubbleMeMetaText,
  },
  theirTime: {
    color: tokens.colors.text.tertiary,
  },
  timeInTradeBubble: {
    paddingHorizontal: 9,
    paddingBottom: 2,
  },
  });
};
