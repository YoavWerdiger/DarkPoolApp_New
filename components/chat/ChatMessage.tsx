import { ROOT_DIR, UI_DIR } from '../../lib/i18n/direction';
/**
 * Bubble sides: Hebrew / Arabic — mine left, others right; English — mine right, others left (the client's ask).
 * The layout code is written for Hebrew and English is its exact mirror (ROOT_DIR), so swapping the sides once in
 * the code gives both: mine left in Hebrew, and — mirrored — mine right in English.
 */
const MIRROR_BUBBLES = true;
/** theirs: just clear of the avatar — the tail (sticks out ~6) ends a few points before the picture */
const BUBBLE_EDGE_THEM = 3;
/** mine: close to the screen edge — just room for the tail */
const BUBBLE_EDGE_ME = 10;
import Svg, { Path } from 'react-native-svg';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
// ============================================
// Chat Message Component
// ============================================
// הצגת הודעה בודדת בצ'אט
// ============================================

import { legacyAlert } from '../../utils/appDialog';
import React, { useMemo, useState, useRef, useEffect, useCallback, memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing, Linking, Platform, Dimensions } from 'react-native';
import { ActivityIndicator } from '../ui/AppSpinner';
import { Gesture, GestureDetector, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import Reanimated, {
  Easing as ReanimatedEasing,
  runOnJS,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useDesignTokens } from '../ui/DesignTokens';
import { LIGHT_CANVAS, LOSS_RED, PURE_WHITE, whiteAlpha, NEUTRAL_GRAY } from '../ui/designTokensStatic';
import { ChatMessage as ChatMessageType, ChatMessageType as MessageType } from '../../types/chat.types';
import { format } from 'date-fns';
import { Ionicons } from '@expo/vector-icons';
import { Audio, isExpoAvAvailable, type AudioSoundHandle } from '../../lib/expoAvSafe';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { Image, Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MediaGalleryViewer, { type MediaGalleryItem } from './MediaGalleryViewer';
import { useOptionalChatActions } from '../../context/ChatContext';
import MediaGridBubble from './MediaGridBubble';
import VoiceWaveformWithProgress from './VoiceWaveformWithProgress';
import { extractWaveformData, WAVEFORM_STORE_BARS } from '../../utils/waveformSamples';
import { resolveMessageWaveform } from '../../utils/audioWaveformPeaks';
import { openBrowserAsync } from '../../lib/expoWebBrowserSafe';
import { shareMediaFile } from '../../lib/shareMediaFile';
import { logger } from '../../utils/logger';
import { getChatMessagePreview } from '../../utils/chatMessagePreview';
import {
  getChatMediaDisplayUri,
  getCachedChatMediaDisplayUri,
  invalidateChatMediaPathCache,
  chatMediaStoragePathFromRef,
} from '../../services/chat/chatSignedMediaUrl';
import { downloadMediaToCache } from '../../lib/mediaFileCache';
import TradeMessage from './TradeMessage';
import PollMessage from './PollMessage';
import EntityEmbedCard from '../share/EntityEmbedCard';
import { parseEntityAttachmentFromContent } from '../../types/shareableEntity';
import type { CommunityMention } from '../../types/tweets.types';
import LinkPreview, { extractFirstUrl } from './LinkPreview';
import MessageReactions, { ReactionsReveal } from './MessageReactions';
import { useAuth } from '../../context/AuthContext';
import { PollService, type PollWithVotes } from '../../services/pollService';
import {
  claimVoicePlayback,
  releaseVoicePlayback,
} from '../../utils/voicePlaybackController';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { GlassChip } from '../ui/GlassChip';
import { APP_TYPE, appPhysicalRightText } from '../ui/appType';
import { UserNameRow, badgeSizeForLineHeight } from '../ui/badges/UserBadges';
import { isUsableChatDisplayName } from '../../lib/chatMessageIdentity';
import { silent } from '../../utils/silentError';
import { localMediaFor } from '../../lib/chatLocalMedia';
import { createStyles, BUBBLE_TAIL_W } from './chatMessageStyles';
import { voiceWaveColors } from './chatDesignTokens';
import StaticDesignTokens from '../../components/ui/DesignTokens';

import { formatClock as formatDuration } from '../../utils/format/date';
/** יחס תמונה בבועה — טווח רחב (פנורמי עד 2:1, אנכי עד 0.6) */
/** an image / video's width in a regular bubble (chatMessageStyles mediaImage / mediaVideo maxWidth) */
const BUBBLE_MEDIA_W = 220;
const clampBubbleAspect = (a: number) => Math.min(2, Math.max(0.6, a || 0.9));
/** יחס שנמדד בטעינה (הודעות ישנות בלי media_width/height) — נשמר כדי שהבועה לא «תקפוץ» בגלילה חוזרת */
const bubbleAspectCache = new Map<string, number>();


/**
 * Upload state on a media bubble: a spinner (no percentage) while the file uploads; when it's done the
 * veil fades out instead of vanishing, so the picture doesn't jump in brightness.
 */
function UploadVeil({
  uploading,
  style,
  children,
}: {
  uploading: boolean;
  style: React.ComponentProps<typeof Reanimated.View>['style'];
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = React.useState(uploading);
  const opacity = useSharedValue(uploading ? 1 : 0);
  React.useEffect(() => {
    if (uploading) {
      setMounted(true);
      opacity.value = withTiming(1, { duration: 120 });
    } else {
      opacity.value = withTiming(
        0,
        { duration: 280, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) },
        (finished) => {
          if (finished) runOnJS(setMounted)(false);
        },
      );
    }
  }, [uploading, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  if (!mounted) return null;
  return (
    <Reanimated.View pointerEvents="none" style={[style, fade]}>
      {children}
    </Reanimated.View>
  );
}

function BubbleImage({
  uri,
  cacheKey,
  initialAspect,
  knownAspect,
  style,
  recyclingKey,
}: {
  uri: string;
  cacheKey: string;
  initialAspect: number;
  knownAspect: boolean;
  style: any;
  recyclingKey: string;
}) {
  const [aspect, setAspect] = React.useState(initialAspect);
  return (
    <ExpoImage
      source={{ uri }}
      style={[style, { aspectRatio: aspect }]}
      contentFit="cover"
      transition={0}
      cachePolicy="memory-disk"
      recyclingKey={recyclingKey}
      onLoad={(e) => {
        if (knownAspect) return;
        const w = e?.source?.width;
        const h = e?.source?.height;
        if (!w || !h) return;
        const next = clampBubbleAspect(w / h);
        bubbleAspectCache.set(cacheKey, next);
        if (Math.abs(next - aspect) > 0.02) setAspect(next);
      }}
    />
  );
}

/** A video bubble sized by its real frame — the poster's own width/height (stored dims can be missing, or
 *  pre-rotation for a portrait clip, which cropped the picture to the 0.9 default) */
function VideoFrameBox({
  cacheKey,
  initialAspect,
  style,
  children,
}: {
  cacheKey: string;
  initialAspect: number;
  style: any;
  children: (onFrame: (w?: number, h?: number) => void) => React.ReactNode;
}) {
  const [aspect, setAspect] = React.useState(bubbleAspectCache.get(cacheKey) ?? initialAspect);
  const onFrame = (w?: number, h?: number) => {
    if (!w || !h) return;
    const next = clampBubbleAspect(w / h);
    bubbleAspectCache.set(cacheKey, next);
    if (Math.abs(next - aspect) > 0.02) setAspect(next);
  };
  return <View style={[style, { aspectRatio: aspect }]}>{children(onFrame)}</View>;
}

/** The bubble's tail — a soft, rounded spur at the bottom outer corner (WhatsApp-like, not sharp). Drawn for the
 *  right side and mirrored for the left. Sits just outside the bubble, in the bubble's own colour. */
const TAIL_W = 10;
const TAIL_H = 24;
// one smooth hook: a long round sweep from high on the bubble's side out to a fully rounded tip,
// the bottom edge flush with the bubble's bottom
const TAIL_PATH = 'M0 0 C0 11 2.4 18.2 6.6 21.6 C7.9 22.4 9.4 22.7 9.9 23.3 C10.1 23.7 9.7 24 9 24 L0 24 Z';
/** overlap into the bubble — no seam where the tail meets the (square) corner */
const TAIL_OVERLAP = 2;
function BubbleTail({ side, color }: { side: 'right' | 'left'; color: string }) {
  return (
    <View
      pointerEvents="none"
      style={[
        { position: 'absolute', bottom: 0, width: TAIL_W, height: TAIL_H },
        side === 'right'
          ? { right: -TAIL_W + TAIL_OVERLAP }
          : { left: -TAIL_W + TAIL_OVERLAP, transform: [{ scaleX: -1 }] },
      ]}
    >
      <Svg width={TAIL_W} height={TAIL_H} viewBox={`0 0 ${TAIL_W} ${TAIL_H}`}>
        <Path d={TAIL_PATH} fill={color} />
      </Svg>
    </View>
  );
}

type ResolvedMessageMedia = {
  main: string | null;
  thumb: string | null;
  audio: string | null;
  doc: string | null;
};

function normalizeMentionTag(displayName: string): string {
  return displayName.replace(/\s+/g, '').toLowerCase();
}

function resolveMentionUserId(
  rawTag: string,
  mentions?: CommunityMention[] | null
): string | null {
  if (!mentions?.length) return null;
  const needle = rawTag.replace(/^@/, '').toLowerCase();
  const hit = mentions.find(
    (m) => normalizeMentionTag(m.displayName) === needle
  );
  return hit?.userId ?? null;
}

// פונקציה לרנדור טקסט עם תיוגים (@mentions) וקישורים
const renderTextWithMentions = (
  text: string,
  baseStyle: any,
  mentionStyle: any,
  mentions?: CommunityMention[] | null,
  currentUserId?: string | null,
  linkStyle?: any,
  onLinkLongPress?: () => void,
): React.ReactNode[] => {
  if (!text) return [];

  // קישור או @שם — לפי סדר ההופעה בטקסט
  const tokenRegex = /(https?:\/\/[^\s<>"]+)|(@[\u0590-\u05FFa-zA-Z0-9_]+)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIndex = 0;

  const pushPlain = (chunk: string) => {
    if (!chunk) return;
    parts.push(
      <Text key={`text-${keyIndex++}`} style={baseStyle}>
        {chunk}
      </Text>
    );
  };

  while ((match = tokenRegex.exec(text)) !== null) {
    pushPlain(text.slice(lastIndex, match.index));

    if (match[1]) {
      // סימני פיסוק בסוף לא שייכים לקישור
      const raw = match[1];
      const url = raw.replace(/[.,;:!?)\]]+$/, '');
      const trailing = raw.slice(url.length);
      parts.push(
        <Text
          key={`link-${keyIndex++}`}
          style={[baseStyle, linkStyle]}
          onPress={() => {
            void HapticFeedback.selection();
            openBrowserAsync(url).catch(silent('ChatMessage'));
          }}
          // לונג-פרס על קישור — עדיין תפריט ההודעה (לא נבלע ע״י ה-Text)
          onLongPress={onLinkLongPress}
          // בלי המלבן האפור של iOS בלחיצה — נראה זר בבועה
          suppressHighlighting
          accessibilityRole="link"
        >
          {url}
        </Text>
      );
      pushPlain(trailing);
    } else {
      // תיוג = הדגשה בלבד: בלי ניווט לפרופיל ובלי ה-highlight האפור של iOS בלחיצה
      const tag = match[2];
      parts.push(
        <Text key={`mention-${keyIndex++}`} style={[baseStyle, mentionStyle]} suppressHighlighting>
          {tag}
        </Text>
      );
    }
    lastIndex = match.index + match[0].length;
  }

  pushPlain(text.slice(lastIndex));

  if (parts.length === 0) {
    return [<Text key="full-text" style={baseStyle}>{text}</Text>];
  }
  return parts;
};

function buildInitialResolvedMedia(message: ChatMessageType): ResolvedMessageMedia {
  // thumb רק אם יש thumbnail מפורש — לא נופלים ל-full local (זה היה גורם ל-decode איטי בבועה)
  const explicitThumb =
    getCachedChatMediaDisplayUri(message.media_thumbnail_url) ||
    message.media_thumbnail_url ||
    null;

  if (message.local_media_uri) {
    return {
      main: message.local_media_uri,
      thumb: explicitThumb,
      audio: message.message_type === MessageType.AUDIO ? message.media_url ?? null : null,
      doc: message.message_type === MessageType.DOCUMENT ? message.media_url ?? null : null,
    };
  }
  return {
    main:
      getCachedChatMediaDisplayUri(message.media_url) ||
      message.media_url ||
      null,
    thumb: explicitThumb,
    audio:
      message.message_type === MessageType.AUDIO
        ? getCachedChatMediaDisplayUri(message.media_url) || message.media_url || null
        : null,
    doc:
      message.message_type === MessageType.DOCUMENT
        ? getCachedChatMediaDisplayUri(message.media_url) || message.media_url || null
        : null,
  };
}

interface ChatMessageProps {
  message: ChatMessageType;
  isMe: boolean;
  showAvatar?: boolean;
  showSenderName?: boolean;
  /** true כש-older (מעל ב-inverted) משולח אחר — מרווח גדול ב-marginTop */
  isAfterSenderChange?: boolean;
  /** שפיץ קטן בפינה התחתונה (me ימין, other שמאל) — כמו וואטסאפ, באחרונה ברצף */
  showTail?: boolean;
  /** קבוצת הכרזות (כמו וואטסאפ): כל ההודעות במרכז, ברוחב כמעט מלא, פינות עגולות, בלי שפיץ/אווטאר בצד — רק הצבע מבדיל הודעה שלי */
  centered?: boolean;
  /** הכרזות: פתיחת שרשור התגובות להודעה */
  onCommentsPress?: () => void;
  onLongPress?: () => void;
  onPress?: () => void;
  onReply?: () => void;
  /** אלבום: תגובה לתמונה מסוימת (ה-id של ההודעה המקורית בתוך האלבום) */
  onReplyToMessageId?: (messageId: string) => void;
  onReactionPress?: (emoji: string) => void;
  onReactionDetailsPress?: (message: ChatMessageType) => void;
  onAvatarPress?: () => void;
  onJumpToMessage?: (messageId: string) => void;
  onRetry?: () => void;
  onStatusPress?: () => void;
  isHighlighted?: boolean;
  /** הודעות בערוץ הכרזות — טקסט בולד */
  boldText?: boolean;
}

/** רוחב מדיה בבועת הכרזות: 94% מהמסך פחות ריפוד הבועה (xs משני הצדדים) ושולי הרשימה */
const WIDE_MEDIA_W = Math.round(Dimensions.get('window').width * 0.94 - 8 - 16);
/** אלבום — קצת רחב מ-220 (עד 280, ולא יותר מ-70% מהמסך) */
const ALBUM_W = Math.round(Math.min(280, Dimensions.get('window').width * 0.7));

/** הודעת שיתוף של דוח רווח / דיווח כלכלי — בועה רחבה */
function isWideEntityMessage(message: { message_type?: string; content?: string | null }): boolean {
  if (message.message_type !== MessageType.ENTITY) return false;
  const c = message.content || '';
  return c.includes('"earnings_report"') || c.includes('"economic_event"');
}


/** מרווח בין בועות רצופות של אותו שולח */
export const CHAT_BUBBLE_MARGIN = 2;
/** מרווח מול older כשמחליפים שולח (marginTop ב-inverted) */
export const CHAT_SENDER_CHANGE_MARGIN = 12;

/**
 * Text alignment inside a bubble follows the text's own language, never the bubble's side: Hebrew / Arabic pinned
 * right, English left.
 */
const RTL_LETTERS = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_LETTERS = /[A-Za-z]/;
// 'auto' (natural) alignment followed the forced app direction, not the text — so it's physical now, the same way
// the rest of the app pins text (direction: ROOT_DIR makes 'right' / 'left' mean the screen's right / left).
// The first strong letter decides (a Hebrew message that opens with a $TICKER is still Hebrew).
const textDirectionStyle = (
  text: string,
): { direction: 'ltr' | 'rtl'; writingDirection: 'rtl' | 'ltr'; textAlign: 'right' | 'left' } | null => {
  if (!text) return null;
  const plain = text.replace(/\$[A-Za-z][A-Za-z.]*/g, ' ');
  const rtlAt = plain.search(RTL_LETTERS);
  const latinAt = plain.search(LATIN_LETTERS);
  if (rtlAt < 0 && latinAt < 0) {
    // only tickers / numbers / emoji — fall back to the original text
    if (RTL_LETTERS.test(text)) return { direction: ROOT_DIR, writingDirection: 'rtl', textAlign: 'right' };
    if (LATIN_LETTERS.test(text)) return { direction: ROOT_DIR, writingDirection: 'ltr', textAlign: 'left' };
    return null;
  }
  const rtl = rtlAt >= 0 && (latinAt < 0 || rtlAt < latinAt);
  return rtl
    ? { direction: ROOT_DIR, writingDirection: 'rtl', textAlign: 'right' }
    : { direction: ROOT_DIR, writingDirection: 'ltr', textAlign: 'left' };
};

/** החלקה לריפליי (וואטסאפ): me = שמאלה, other = ימינה */
const REPLY_SWIPE_MAX = 72;
const REPLY_SWIPE_THRESHOLD = 44;
/** חזרה רכה אחרי שחרור — ease-out ארוך במקום spring קשיח */
const REPLY_SWIPE_RESET_MS = 360;

function ChatMessage({
  message,
  isMe,
  showAvatar = true,
  showSenderName = true,
  isAfterSenderChange = false,
  showTail: showTailProp = true,
  centered = false,
  onCommentsPress,
  onLongPress,
  onPress,
  onReply,
  onReplyToMessageId,
  onReactionPress,
  onReactionDetailsPress,
  onAvatarPress,
  onJumpToMessage,
  onRetry,
  onStatusPress,
  isHighlighted = false,
  boldText = false,
}: ChatMessageProps) {
  const showTail = showTailProp && !centered;
  const DesignTokens = useDesignTokens();
  const { user } = useAuth();
  const styles = useMemo(() => createStyles(DesignTokens), [DesignTokens]);
  const [showMediaViewer, setShowMediaViewer] = useState(false);
  // QA 2.1–2.3: צופה המדיה מהצ'אט עובר בין כל התמונות/הסרטונים של הצ'אט (מהישן לחדש),
  // סרטון מתחיל לבד ונסגר במשיכה. הרשימה נלקחת בפתיחה בלבד — בלי מנוי שמרנדר כל הודעה מחדש.
  const chatActions = useOptionalChatActions();
  const [galleryItems, setGalleryItems] = useState<MediaGalleryItem[]>([]);
  const [galleryIndex, setGalleryIndex] = useState(0);

  const openMediaGallery = () => {
    const isMedia = (m: ChatMessageType) =>
      (m.message_type === MessageType.IMAGE || m.message_type === MessageType.VIDEO) &&
      !!m.media_url &&
      !m.is_uploading &&
      m.group_id === message.group_id;
    const toItem = (m: ChatMessageType): MediaGalleryItem => ({
      id: m.id,
      url: m.id === message.id ? resolvedMedia.main || m.media_url || m.local_media_uri || '' : m.media_url!,
      type: m.message_type === MessageType.VIDEO ? 'video' : 'image',
      caption: m.content?.trim() || undefined,
      // a video's poster — shown while swiping to it and until its first frame (no black / ratio jump)
      previewUrl:
        m.message_type === MessageType.VIDEO ? getCachedChatMediaDisplayUri(m.media_thumbnail_url) || undefined : undefined,
    });
    let list = (chatActions?.getMessagesSnapshot() ?? [])
      .filter(isMedia)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    if (!list.some((m) => m.id === message.id)) list = [message];
    const items = list.map(toItem);
    setGalleryItems(items);
    setGalleryIndex(Math.max(0, items.findIndex((i) => i.id === message.id)));
    setShowMediaViewer(true);
  };

  const [resolvedMedia, setResolvedMedia] = useState<ResolvedMessageMedia>(() =>
    buildInitialResolvedMedia(message),
  );
  // אם חתימת ה-URL נכשלה (timeout/רשת) main נשאר נתיב לא-מוצג והצרכן תקוע על ספינר.
  // retry חסום-גבול מאפשר התאוששות כשהרשת חוזרת, בלי לולאה אינסופית.
  const [resolveRetry, setResolveRetry] = useState(0);
  const resolveRetryRef = useRef(0);
  const resolveKeyRef = useRef<string>('');

  useEffect(() => {
    let cancelled = false;
    const RESOLVE_MAX_RETRIES = 4;
    const resolveKey = `${message.id}|${message.media_url ?? ''}|${message.media_thumbnail_url ?? ''}|${message.local_media_uri ?? ''}`;
    if (resolveKeyRef.current !== resolveKey) {
      resolveKeyRef.current = resolveKey;
      resolveRetryRef.current = 0;
    }
    setResolvedMedia(buildInitialResolvedMedia(message));

    const isDisplayable = (u: string | null) =>
      !!u && (u.startsWith('http') || u.startsWith('file:') || u.startsWith('content:'));

    const scheduleRetryIfNeeded = (main: string | null) => {
      const needsRemote = !message.local_media_uri && !!message.media_url;
      if (
        needsRemote &&
        !isDisplayable(main) &&
        resolveRetryRef.current < RESOLVE_MAX_RETRIES
      ) {
        resolveRetryRef.current += 1;
        const delay = 1500 * resolveRetryRef.current;
        setTimeout(() => {
          if (!cancelled) setResolveRetry((n) => n + 1);
        }, delay);
      }
    };

    const run = async () => {
      if (message.local_media_uri) {
        // thumb מפורש בלבד — לא נופלים ל-full local (decode איטי בבועה)
        let thumbResolved: string | null = message.media_thumbnail_url || null;
        if (
          thumbResolved &&
          !thumbResolved.startsWith('file:') &&
          !thumbResolved.startsWith('content:')
        ) {
          thumbResolved =
            (await getChatMediaDisplayUri(thumbResolved)) || thumbResolved;
        }
        const audioU =
          message.message_type === MessageType.AUDIO && message.media_url
            ? (await getChatMediaDisplayUri(message.media_url)) || message.media_url
            : null;
        const docU =
          message.message_type === MessageType.DOCUMENT && message.media_url
            ? (await getChatMediaDisplayUri(message.media_url)) || message.media_url
            : null;
        if (!cancelled) {
          setResolvedMedia({
            main: message.local_media_uri!,
            thumb: thumbResolved,
            audio: audioU,
            doc: docU,
          });
        }
        return;
      }

      const main = message.media_url
        ? (await getChatMediaDisplayUri(message.media_url)) || message.media_url
        : null;
      const thumb = message.media_thumbnail_url
        ? (await getChatMediaDisplayUri(message.media_thumbnail_url)) ||
          message.media_thumbnail_url
        : null;
      const audio =
        message.message_type === MessageType.AUDIO && message.media_url
          ? (await getChatMediaDisplayUri(message.media_url)) || message.media_url
          : null;
      const doc =
        message.message_type === MessageType.DOCUMENT && message.media_url
          ? (await getChatMediaDisplayUri(message.media_url)) || message.media_url
          : null;

      if (!cancelled) {
        setResolvedMedia({ main, thumb, audio, doc });
        scheduleRetryIfNeeded(main);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [
    message.id,
    message.media_url,
    message.media_thumbnail_url,
    message.local_media_uri,
    message.message_type,
    message.media_urls,
    resolveRetry,
  ]);

  // Poster לבועת וידאו: אם אין thumbnail מהשרת (סרטונים ישנים / כשל ביצירה בהעלאה),
  // מייצרים את הפריים הראשון מ-URI הווידאו. ב-iOS יצירה מ-URL מרוחק לא אמינה, לכן
  // מעדיפים קובץ מקומי (הווידאו ממילא יורד ל-disk cache), עם נפילה ל-URL מרוחק/הורדה.
  const [runtimeVideoThumb, setRuntimeVideoThumb] = useState<string | null>(null);
  const [videoServerThumbFailed, setVideoServerThumbFailed] = useState(false);

  useEffect(() => {
    setVideoServerThumbFailed(false);
    setRuntimeVideoThumb(null);
  }, [message.id]);

  useEffect(() => {
    if (message.message_type !== MessageType.VIDEO) return;
    let cancelled = false;

    const isDisplayable = (u: string | null | undefined): u is string =>
      !!u && (u.startsWith('http') || u.startsWith('file:') || u.startsWith('content:'));
    const isLocal = (u: string | null | undefined): u is string =>
      !!u && (u.startsWith('file:') || u.startsWith('content:'));

    // אם כבר יש thumb מקומי/חתום — אין צורך לייצר; רק אם חסר או נכשל
    const existingThumb =
      (isLocal(message.media_thumbnail_url) && message.media_thumbnail_url) ||
      (isDisplayable(resolvedMedia.thumb) && resolvedMedia.thumb) ||
      null;
    if (existingThumb && !videoServerThumbFailed) {
      return;
    }

    const genFrom = async (src: string): Promise<string | null> => {
      for (const time of [1000, 0, 100, 2000]) {
        try {
          const { uri } = await VideoThumbnails.getThumbnailAsync(src, { time, quality: 0.65 });
          if (uri) return uri;
        } catch {
          /* ננסה נקודת זמן/מקור הבא */
        }
      }
      return null;
    };

    (async () => {
      try {
        const cachedLocal = getCachedChatMediaDisplayUri(message.media_url);
        const localSource =
          (isLocal(message.local_media_uri) && message.local_media_uri) ||
          (isLocal(cachedLocal) && cachedLocal) ||
          (isLocal(resolvedMedia.main) && resolvedMedia.main) ||
          null;

        let uri: string | null = null;
        if (localSource) {
          uri = await genFrom(localSource);
        }

        if (!uri && resolvedMedia.main && resolvedMedia.main.startsWith('http')) {
          uri = await genFrom(resolvedMedia.main);
        }

        if (!uri) {
          const path = chatMediaStoragePathFromRef(message.media_url);
          if (path && resolvedMedia.main && resolvedMedia.main.startsWith('http')) {
            const local = await downloadMediaToCache(path, resolvedMedia.main).catch(() => null);
            if (local) uri = await genFrom(local);
          }
        }

        if (!cancelled && uri) setRuntimeVideoThumb(uri);
      } catch (error) {
        logger.warn('ChatMessage', 'runtime video thumbnail failed', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    message.id,
    message.message_type,
    message.media_url,
    message.media_thumbnail_url,
    message.local_media_uri,
    resolvedMedia.thumb,
    resolvedMedia.main,
    videoServerThumbFailed,
  ]);

  // הודעות אופטימיסטיות (שלחנו) – מוצגות מיידית.
  // הודעות שלי שזה עתה אושרו מהשרת – גם כן מיידית (מניעת "היעלמות" כשמעדכנים מ-temp ל-real).
  // הודעות חדשות מאחרים בלבד – אנימציית fade-in.
  const isSendingOrUploading = !!message.is_sending || !!message.is_uploading;
  const isNewMessage = useRef(
    !isMe && !isSendingOrUploading && Date.now() - new Date(message.created_at).getTime() < 8000
  ).current;
  const fadeAnim = useRef(new Animated.Value(isNewMessage ? 0 : 1)).current;
  const slideAnim = useRef(new Animated.Value(isNewMessage ? 8 : 0)).current;
  const highlightOpacity = useRef(new Animated.Value(0)).current;
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (!isNewMessage || hasAnimated.current) return;
    hasAnimated.current = true;
    fadeAnim.setValue(0);
    slideAnim.setValue(8);
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // הדגשת קפיצה להודעה — רק פלאש שקיפות רך, בלי translate/slide של הבועה
  useEffect(() => {
    if (!isHighlighted) {
      highlightOpacity.setValue(0);
      return;
    }
    highlightOpacity.setValue(0);
    const anim = Animated.sequence([
      Animated.timing(highlightOpacity, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.delay(1400),
      Animated.timing(highlightOpacity, {
        toValue: 0,
        duration: 480,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHighlighted]);

  const swipeTranslateX = useSharedValue(0);
  /** האם עברנו את סף התשובה בגרירה הנוכחית — טיק אחד בחציית הסף (כמו וואטסאפ) */
  const swipeArmed = useSharedValue(0);

  const triggerReplySwipe = useCallback(() => {
    if (!onReply) return;
    onReply();
  }, [onReply]);

  const replyThresholdTick = useCallback(() => {
    void HapticFeedback.impactLight();
  }, []);

  // Which side the bubble sits on: English — mine right, others left; Hebrew / Arabic — mine left, others right
  // (the client's ask). isMe still decides the colours; onRight decides the side, tail, alignment and swipe.
  const onRight = MIRROR_BUBBLES ? !isMe : isMe;
  const replyPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!!onReply)
        .failOffsetY([-14, 14])
        .activeOffsetX([-16, 16])
        .onUpdate((e) => {
          'worklet';
          const tx = e.translationX;
          if (onRight) {
            swipeTranslateX.value = tx > 0 ? 0 : Math.max(-REPLY_SWIPE_MAX, tx);
          } else {
            swipeTranslateX.value = tx < 0 ? 0 : Math.min(REPLY_SWIPE_MAX, tx);
          }
          const v = swipeTranslateX.value;
          const over = onRight ? v <= -REPLY_SWIPE_THRESHOLD : v >= REPLY_SWIPE_THRESHOLD;
          if (over && !swipeArmed.value) {
            swipeArmed.value = 1;
            runOnJS(replyThresholdTick)();
          } else if (!over && swipeArmed.value) {
            swipeArmed.value = 0;
          }
        })
        .onEnd(() => {
          'worklet';
          const v = swipeTranslateX.value;
          const crossed = onRight
            ? v <= -REPLY_SWIPE_THRESHOLD
            : v >= REPLY_SWIPE_THRESHOLD;
          swipeArmed.value = 0;
          if (crossed) {
            runOnJS(triggerReplySwipe)();
          }
          swipeTranslateX.value = withTiming(0, {
            duration: REPLY_SWIPE_RESET_MS,
            easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
          });
        }),
    [onRight, onReply, triggerReplySwipe, replyThresholdTick]
  );

  const swipeReplyAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: swipeTranslateX.value }],
  }));

  // פתיחת מסמך
  const openDocument = async () => {
    // קובץ אמיתי עם השם והסיומת (תצוגה מקדימה, «שמירה בקבצים», פתיחה באפליקציה, שליחה כקובץ)
    // — לא קישור ל-bucket בדפדפן (באנדרואיד הדפדפן גם לא מציג PDF)
    const source = message.local_media_uri || message.media_url || resolvedMedia.doc;
    if (!source) {
      legacyAlert(i18n.t('auto.components__chat__ChatMessage.s1'), i18n.t('auto.components__chat__ChatMessage.s2'));
      return;
    }
    const ok = await shareMediaFile(source, {
      kind: 'document',
      fileName: message.media_file_name || extractFileNameFromUrl(message.media_url),
    });
    if (!ok) legacyAlert(i18n.t('auto.components__chat__ChatMessage.s1'), i18n.t('auto.components__chat__ChatMessage.s3'));
  };

  // שם השולח בצבע הטקסט הראשי של ערכת העיצוב (לא פלטת צבעים לכל משתמש — לא לפי הטופו).
  // משני + 600 נראה «חלש וכבד» בו-זמנית; ראשי באותו גודל ומשקל — נוכח בלי לבלוט
  const senderColor = DesignTokens.colors.text.primary;

  const replyTargetId = message.reply_to?.message_id || message.reply_to_message_id;
  const handleReplyJump = useCallback(() => {
    if (replyTargetId && onJumpToMessage) {
      onJumpToMessage(replyTargetId);
    }
  }, [replyTargetId, onJumpToMessage]);

  // בלי פרופיל ציבורי — לחיצה על האווטאר רק אם הקורא העביר פעולה
  const handleAvatarPress = useCallback(() => {
    onAvatarPress?.();
  }, [onAvatarPress]);

  // הודעת מערכת
  if (message.is_system_message) {
    return (
      <View key={`system-message-${message.id}`} style={styles.systemMessageContainer} accessibilityRole="text" accessibilityLabel={`System message: ${getSystemMessageText(message)}`}>
        <View key={`system-line-1-${message.id}`} style={styles.systemMessageLine} />
        <Text key={`system-text-${message.id}`} style={styles.systemMessageText}>
          {getSystemMessageText(message)}
        </Text>
        <View key={`system-line-2-${message.id}`} style={styles.systemMessageLine} />
      </View>
    );
  }

  // inverted FlatList (scaleY על הרשימה + על התא): אחרי ההיפוך הכפול,
  // marginTop פונה ל-older (מעל), marginBottom ל-newer (מתחת).
  // מרווח גדול ב-marginTop כש-older הוא שולח אחר — בלי marginBottom כפול.
  const senderGapStyle = {
    marginTop: isAfterSenderChange ? CHAT_SENDER_CHANGE_MARGIN : CHAT_BUBBLE_MARGIN,
  };

  const timeText = format(new Date(message.created_at), 'HH:mm');

  // הודעה שנמחקה לכולם — כמו וואטסאפ. אחרי כל ה-hooks: מחיקה בזמן אמת משנה את
  // ההודעה במקום, ו-return מוקדם לפני hooks היה שובר את סדר ה-hooks.
  if (message.is_deleted) {
    const metaColorStyle = isMe ? styles.myTimeText : styles.theirTimeText;
    // «רק אצלי» — תמיד «מחקת» (גם על הודעה של אחר); לכולם — לפי השולח
    const label = isMe || message.deleted_for_me ? i18n.t('auto.components__chat__ChatMessage.s4') : i18n.t('auto.components__chat__ChatMessage.s5');
    return (
      <View
        style={[styles.messageContainer, centered ? styles.centeredMessage : (onRight ? styles.myMessage : styles.theirMessage), !isMe && MIRROR_BUBBLES && styles.otherMirrored, senderGapStyle]}
        accessibilityRole="text"
        accessibilityLabel={label}
      >
        {/* אותה עמודת אווטאר כמו בהודעה רגילה — אחרת הבועה של other נצמדת לקצה */}
        {!isMe && !centered && (showAvatar ? (
          <View style={[styles.avatarContainer, MIRROR_BUBBLES && styles.avatarContainerMirrored]}>
            {message.sender?.profile_picture ? (
              <Image source={{ uri: message.sender.profile_picture }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarText}>{message.sender?.display_name?.charAt(0) || '?'}</Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.avatarSpacer} />
        ))}
        <View style={[styles.bubble, isMe ? styles.myBubble : styles.theirBubble, showTail && (onRight ? styles.myBubbleTail : styles.theirBubbleTail), centered && styles.centeredBubble]}>
          <View style={styles.deletedRow}>
            <Ionicons name="ban-outline" size={15} style={[styles.deletedIcon, metaColorStyle]} />
            <Text style={[styles.messageText, styles.deletedText, metaColorStyle]}>{label}</Text>
            <Text style={[styles.timeText, metaColorStyle]}>{timeText}</Text>
          </View>
          {showTail ? (
            <BubbleTail
              side={onRight ? 'right' : 'left'}
              color={isMe ? DesignTokens.colors.bubbleMe : DesignTokens.colors.bubbleOther}
            />
          ) : null}
        </View>
      </View>
    );
  }
  // הודעות שלי – תמיד opacity 1 (מונע היעלמות כשמחליפים מ-temp ל-real)
  // בלי scale/zoom בכניסה — קפיצה לריפליי מרנדרת בועות מחדש והזום נראה מיותר
  const effectiveOpacity = isMe ? 1 : fadeAnim;
  const effectiveTranslateY = isMe ? 0 : slideAnim;

  return (
    <Animated.View style={[
      styles.messageContainer,
      centered ? styles.centeredMessage : (onRight ? styles.myMessage : styles.theirMessage), !isMe && MIRROR_BUBBLES && styles.otherMirrored,
      senderGapStyle,
      { opacity: effectiveOpacity, transform: [{ translateY: effectiveTranslateY }] },
    ]}>
      <Animated.View
        pointerEvents="none"
        style={[styles.highlightOverlay, { opacity: highlightOpacity }]}
      />
      {/* Avatar — בהודעה קולית התמונה כבר בתוך הבועה (ליד המיקרופון), אז בצד רק רווח ליישור */}
      {/* the sender's photo beside the last bubble in a run — voice notes too (even with the photo inside) */}
      {!isMe && !centered && (showAvatar ? (
        <TouchableOpacity
          onPress={handleAvatarPress}
          disabled={!onAvatarPress}
          style={[styles.avatarContainer, MIRROR_BUBBLES && styles.avatarContainerMirrored]}
          accessibilityRole="button"
          accessibilityLabel={i18n.t('auto.components__chat__ChatMessage.s6', { v0: message.sender?.display_name || 'משתמש' })}
        >
          {message.sender?.profile_picture ? (
            <Image source={{ uri: message.sender.profile_picture }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarPlaceholder]}>
              <Text style={styles.avatarText}>
                {message.sender?.display_name?.charAt(0) || '?'}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      ) : (
        <View style={styles.avatarSpacer} />
      ))}

      {/* Message Content — כל הבועה (כולל reply) זזה עם swipe; TouchableOpacity native לא חוסם pan */}
      <View
        collapsable={false}
        style={[
          styles.gestureSwipeWrapper,
          centered ? styles.gestureSwipeWrapperCentered : isMe ? styles.gestureSwipeWrapperMe : styles.gestureSwipeWrapperThem,
          // Outer spacing (the layout is written for Hebrew — mine on the left, theirs on the right by the avatar):
          // theirs leave room for the tail between bubble and avatar so the avatar sits centred between the screen
          // edge and the tail's tip; mine keep the same total distance from the edge as theirs (avatar included)
          !centered && MIRROR_BUBBLES &&
            (isMe
              ? { marginLeft: BUBBLE_EDGE_ME, marginRight: 0 }
              : { marginRight: BUBBLE_EDGE_THEM, marginLeft: 0 }),
          message.message_type === MessageType.AUDIO && styles.gestureSwipeWrapperAudio,
          message.message_type === MessageType.POLL && styles.gestureSwipeWrapperPoll,
          isWideEntityMessage(message) && styles.gestureSwipeWrapperWideEntity,
        ]}
      >
        <View
          style={[
            styles.messageContent,
            onRight && styles.messageContentMe,
            centered && styles.centeredStretch,
            message.message_type === MessageType.AUDIO && styles.audioMessageContent,
            message.message_type === MessageType.POLL && styles.pollMessageContent,
            isWideEntityMessage(message) && styles.wideEntityStretch,
          ]}
        >
        <View style={[styles.bubbleStack, onRight && styles.bubbleStackMe, centered && styles.centeredStretch, isWideEntityMessage(message) && styles.wideEntityStretch]}>
        <GestureDetector gesture={replyPanGesture}>
          <Reanimated.View
            collapsable={false}
            style={[
              swipeReplyAnimatedStyle,
              styles.bubble,
              isMe ? styles.myBubble : styles.theirBubble,
              showTail && (onRight ? styles.myBubbleTail : styles.theirBubbleTail),
              centered && styles.centeredBubble,
              isWideEntityMessage(message) && styles.wideEntityStretch,
              (message.message_type === MessageType.IMAGE ||
                message.message_type === MessageType.VIDEO ||
                message.message_type === MessageType.MEDIA_GROUP ||
                message.message_type === MessageType.TRADE) &&
                styles.mediaBubble,
              message.message_type === MessageType.POLL && styles.pollBubble,
              message.reply_to && { minWidth: 200 },
            ]}
          >
          {message.reply_to && (
            <GHTouchableOpacity
              key={`reply-${message.id}-${replyTargetId}`}
              style={[styles.replyContainer, isMe ? styles.replyContainerMe : styles.replyContainerThem]}
              onPress={handleReplyJump}
              onLongPress={onLongPress}
              activeOpacity={0.65}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.components__chat__ChatMessage.s7')}
            >
              <View key={`reply-bar-${message.id}`} style={styles.replyBar} />
              <View key={`reply-content-${message.id}`} style={styles.replyContent}>
                {isUsableChatDisplayName(message.reply_to.sender_name) ? (
                <Text key={`reply-name-${message.id}`} style={[styles.replyName, { textAlign: 'right' }]}>
                  {message.reply_to.sender_name}
                </Text>
                ) : null}
                <Text key={`reply-text-${message.id}`} style={[styles.replyText, { textAlign: 'right' }]} numberOfLines={1}>
                  {getChatMessagePreview(message.reply_to.message_type, message.reply_to.content)}
                </Text>
              </View>
            </GHTouchableOpacity>
          )}

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="button"
            accessibilityLabel={`${isMe ? 'Your message' : (message.sender?.display_name || 'Message')}: ${message.content || message.message_type}`}
            accessibilityHint={i18n.t('auto.components__chat__ChatMessage.s8')}
            style={message.reply_to ? styles.bubbleBodyTouchable : undefined}
          >
          {/* Sender Name - בתוך הבועה – רק כשיש שם אמיתי, בלי placeholder */}
          {!isMe && showSenderName && isUsableChatDisplayName(message.sender?.display_name) && (
            <View style={[styles.senderNameTouch, centered && styles.centeredSenderRow]}>
            {/* הכרזות: אין אווטאר בצד (הבועה במרכז) — תמונת השולח ליד השם */}
            {centered ? (
              message.sender?.profile_picture ? (
                <Image source={{ uri: message.sender.profile_picture }} style={styles.centeredSenderAvatar} />
              ) : (
                <View style={[styles.centeredSenderAvatar, styles.avatarPlaceholder]}>
                  <Text style={styles.avatarText}>{message.sender?.display_name?.charAt(0) || '?'}</Text>
                </View>
              )
            ) : null}
            <UserNameRow
              userId={message.sender_id}
              size={badgeSizeForLineHeight(centered ? 20 : APP_TYPE.cardSubtitle.lineHeight)}
              style={
                (message.message_type === MessageType.IMAGE ||
                 message.message_type === MessageType.VIDEO ||
                 message.message_type === MessageType.MEDIA_GROUP)
                  ? styles.senderNameRowMedia
                  : styles.senderNameRow
              }
            >
            <Text numberOfLines={1} style={[
              styles.senderNameInside,
              styles.senderNameInRow,
              centered && styles.centeredSenderName,
              { color: senderColor },
            ]}>
              {message.sender!.display_name}
            </Text>
            </UserNameRow>
            </View>
          )}

          {/* Forwarded Tag */}
          {message.is_forwarded && (
            <View key={`forwarded-tag-${message.id}`} style={styles.forwardedTag}>
              <Text key={`forwarded-text-${message.id}`} style={styles.forwardedText}>{i18n.t('auto.components__chat__ChatMessage.s9')}</Text>
            </View>
          )}

          {/* Media Content */}
          {message.message_type === MessageType.POLL && (
            <PollMessageContent message={message} isMe={isMe} />
          )}

          {message.message_type === MessageType.TRADE &&
            (() => {
              const t = parseTradePayloadFromMessage(message);
              if (!t) {
                return (
                  <Text
                    style={[
                      styles.messageText,
                      isMe ? styles.myMessageText : styles.theirMessageText,
                      { textAlign: 'right' },
                    ]}
                  >{i18n.t('auto.components__chat__ChatMessage.s10')}</Text>
                );
              }
              return <TradeMessage trade={t} isMe={isMe} embeddedInBubble />;
            })()}

          {message.message_type === MessageType.ENTITY &&
            (() => {
              const att = parseEntityAttachmentFromContent(message.content);
              if (!att) {
                return (
                  <Text
                    style={[
                      styles.messageText,
                      isMe ? styles.myMessageText : styles.theirMessageText,
                      { textAlign: 'right' },
                    ]}
                  >{i18n.t('auto.components__chat__ChatMessage.s11')}</Text>
                );
              }
              let caption: string | undefined;
              try {
                const parsed = JSON.parse((message.content || '').trim()) as {
                  caption?: string;
                };
                caption = parsed.caption?.trim() || undefined;
              } catch {
                caption = undefined;
              }
              return (
                <View
                  style={{
                    marginTop: 2,
                    // דוח / דיווח: מטריקות ארוכות (צפי · מכה ב-X%) — בועה רחבה יותר שלא תידחס
                    ...(att.ref.type === 'earnings_report' || att.ref.type === 'economic_event'
                      ? { alignSelf: 'stretch' as const }
                      : { minWidth: 220 }),
                    gap: 8,
                  }}
                >
                  {caption ? (
                    <Text
                      style={[
                        styles.messageText,
                        isMe ? styles.myMessageText : styles.theirMessageText,
                        { textAlign: 'right' },
                      ]}
                    >
                      {renderTextWithMentions(
                        caption,
                        [
                          styles.messageText,
                          isMe ? styles.myMessageText : styles.theirMessageText,
                        ],
                        {
                          color: isMe
                            ? DesignTokens.colors.bubbleMeText
                            : DesignTokens.colors.primary.main,
                          fontWeight: '700' as const,
                        },
                        message.mentions as CommunityMention[] | undefined,
                        user?.id
                      )}
                    </Text>
                  ) : null}
                  <EntityEmbedCard attachment={att} compact />
                </View>
              );
            })()}

          {renderMediaContent(
            message,
            resolvedMedia,
            styles,
            isMe,
            DesignTokens,
            () => {
            // קובץ שכבר בשרת נפתח תמיד (גם אם דגל ההעלאה נשאר תקוע); מקומי — רק אחרי סיום ההעלאה
            // נפתח מיד — גם בזמן העלאה, מהקובץ המקומי (אופטימי)
            if (message.media_url || message.local_media_uri) {
              if (message.message_type === MessageType.IMAGE || message.message_type === MessageType.VIDEO) {
                openMediaGallery();
              } else if (message.message_type === MessageType.DOCUMENT) {
                openDocument();
              }
            }
          },
            message.message_type === MessageType.AUDIO
              ? { sentTimeText: timeText, isEdited: !!message.is_edited }
              : undefined,
            /* No time overlay — timestamp always in footer below the bubble */
            undefined,
            onStatusPress,
            runtimeVideoThumb,
            videoServerThumbFailed,
            () => setVideoServerThumbFailed(true),
            {
              senderName: isMe ? i18n.t('auto.components__chat__ChatMessage.s12') : (message.sender?.display_name || i18n.t('auto.components__chat__ChatMessage.s13')),
              timeLabel: timeText,
              onReplyItem: onReplyToMessageId,
            },
            centered,
          )}

          {/* Text Content */}
          {message.content &&
            message.message_type !== MessageType.TRADE &&
            message.message_type !== MessageType.ENTITY &&
            message.message_type !== MessageType.POLL && (() => {
            if (message.message_type === MessageType.AUDIO) return null;

            let displayContent = message.content;

            // Only render if there's content to show
            if (!displayContent) return null;

            const textStyle = [
              styles.messageText,
              isMe ? styles.myMessageText : styles.theirMessageText,
              message.media_url && styles.messageTextWithMedia,
              // a caption wraps to the picture's width (like WhatsApp) — a long caption used to widen the bubble
              // and leave the 220-wide image / video stranded in a corner
              message.media_url &&
                !centered &&
                (message.message_type === MessageType.IMAGE || message.message_type === MessageType.VIDEO) && {
                  maxWidth: BUBBLE_MEDIA_W,
                },
              boldText && styles.messageTextBold,
              textDirectionStyle(displayContent)
            ];
            // תיוג ירוק גם בבועה שלי — כמו הקישור
            const mentionStyle = {
              color: DesignTokens.colors.primary.main,
              fontWeight: '700' as const,
            };

            const linkUrl = extractFirstUrl(displayContent);
            return (
              <>
                <Text style={textStyle}>
                  {renderTextWithMentions(
                    displayContent,
                    textStyle,
                    mentionStyle,
                    message.mentions as CommunityMention[] | undefined,
                    user?.id,
                    {
                      color: isMe ? DesignTokens.colors.bubbleMeText : DesignTokens.colors.primary.main,
                      textDecorationLine: 'underline' as const,
                    },
                    onLongPress,
                  )}
                </Text>
                {linkUrl && !message.is_sending && (
                  <LinkPreview url={linkUrl} isMe={isMe} onLongPress={onLongPress} />
                )}
              </>
            );
          })()}

          {/* Metadata footer — timestamp + checkmarks always below the bubble */}
          {(message.send_error || message.message_type !== MessageType.AUDIO) && (
          <View style={[styles.metadata,
            (message.message_type === MessageType.IMAGE ||
             message.message_type === MessageType.VIDEO ||
             message.message_type === MessageType.MEDIA_GROUP) && { paddingHorizontal: 6, paddingBottom: 2 }
          ]}>
            {message.send_error ? (
              <TouchableOpacity
                style={styles.retryRow}
                onPress={onRetry}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.7}
              >
                <Ionicons name="refresh" size={13} color={LOSS_RED} />
                <Text style={styles.sendErrorText}>{i18n.t('auto.components__chat__ChatMessage.s14')}</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.metadataRow}>
                {message.is_starred_by_me ? (
                  <Ionicons
                    name="star"
                    size={11}
                    color={
                      isMe
                        ? DesignTokens.colors.bubbleMeMetaText
                        : DesignTokens.colors.text.tertiary
                    }
                    style={styles.starredFooterIcon}
                  />
                ) : (
                  <View style={styles.starredFooterSpacer} />
                )}
                <View style={styles.metadataTimeGroup}>
                  {message.is_edited && (
                    <Text style={[styles.timeText, isMe ? styles.myTimeText : styles.theirTimeText, styles.editedText]}>{i18n.t('auto.components__chat__ChatMessage.s15')}</Text>
                  )}
                  <Text style={[styles.timeText, isMe ? styles.myTimeText : styles.theirTimeText]}>{timeText}</Text>
                  {isMe ? (
                    <Ionicons
                      name="checkmark"
                      size={12}
                      color={DesignTokens.colors.bubbleMeMetaText}
                      style={styles.sentTick}
                    />
                  ) : null}
                </View>
              </View>
            )}
          </View>
          )}
          </TouchableOpacity>
          {showTail ? (
            <BubbleTail
              side={onRight ? 'right' : 'left'}
              color={isMe ? DesignTokens.colors.bubbleMe : DesignTokens.colors.bubbleOther}
            />
          ) : null}
          </Reanimated.View>
        </GestureDetector>

        {/* ריאקשנים + (בהכרזות) בועת התגובות — באותה שורה, זו לצד זו */}
        <View style={centered ? styles.reactionsAndComments : undefined}>
        <ReactionsReveal visible={!!message.reactions && message.reactions.length > 0}>
          {message.reactions && message.reactions.length > 0 ? (
            <MessageReactions
              reactions={message.reactions}
              isMe={isMe}
              onReactionDetails={() => onReactionDetailsPress?.(message)}
            />
          ) : null}
        </ReactionsReveal>
        {/* הכרזות: תגובות להודעה — בועה כמו של הריאקשנים: אייקון תגובה (+ מספר) */}
        {centered && onCommentsPress && !message.is_system_message && !message.id.startsWith('temp-') ? (
          <TouchableOpacity
            onPress={() => {
              void HapticFeedback.selection();
              onCommentsPress();
            }}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={styles.commentsRow}
            accessibilityRole="button"
            accessibilityLabel={(message.comments_count ?? 0) > 0 ? i18n.t('auto.components__chat__ChatMessage.s16', { v0: message.comments_count }) : i18n.t('auto.components__chat__ChatMessage.s17')}
          >
            <GlassChip disableBlur style={styles.commentsPill} contentContainerStyle={styles.commentsPillContent}>
              <Ionicons
                name="chatbubble-outline"
                size={14}
                style={styles.commentsIcon}
                color={isMe ? DesignTokens.colors.bubbleMeMetaText : DesignTokens.colors.text.secondary}
              />
              {(message.comments_count ?? 0) > 0 ? (
                <Text
                  style={[
                    styles.commentsCount,
                    { color: isMe ? DesignTokens.colors.bubbleMeMetaText : DesignTokens.colors.text.secondary },
                  ]}
                  allowFontScaling={false}
                >
                  {message.comments_count}
                </Text>
              ) : null}
            </GlassChip>
          </TouchableOpacity>
        ) : null}
        </View>
        </View>
        </View>
      </View>

      {/* Spacer for avatar on my messages */}
      {/* Media Viewer */}
      {(message.message_type === MessageType.IMAGE || message.message_type === MessageType.VIDEO) &&
        (message.media_url || message.local_media_uri) && (
        <MediaGalleryViewer
          visible={showMediaViewer && galleryItems.length > 0}
          mediaItems={galleryItems}
          initialIndex={galleryIndex}
          senderName={isMe ? i18n.t('auto.components__chat__ChatMessage.s12') : (message.sender?.display_name || i18n.t('auto.components__chat__ChatMessage.s13'))}
          timeLabel={timeText}
          onClose={() => setShowMediaViewer(false)}
          onReply={onReply ? () => {
            setShowMediaViewer(false);
            setTimeout(() => onReply(), 280);
          } : undefined}
        />
      )}

    </Animated.View>
  );
}

// ============================================
// Helper Functions
// ============================================

type AudioBubbleMeta = { sentTimeText: string; isEdited: boolean };

function renderMediaContent(
  message: ChatMessageType,
  resolved: ResolvedMessageMedia,
  styles: any,
  isMe: boolean,
  tokens: ReturnType<typeof useDesignTokens>,
  onMediaPress?: () => void,
  audioMeta?: AudioBubbleMeta,
  timeOverlayNode?: React.ReactNode,
  onStatusPress?: () => void,
  videoPoster?: string | null,
  videoServerThumbFailed?: boolean,
  onVideoThumbError?: () => void,
  album?: { senderName?: string; timeLabel?: string; onReplyItem?: (messageId: string) => void },
  /** הכרזות: המדיה ממלאת את רוחב הבועה הרחבה (במקום 220) */
  wide = false,
) {
  const wideStyle = wide ? styles.mediaWide : null;
  // A file this device just uploaded stays on screen after the server copy replaces the optimistic one
  const sessionLocal = message.local_media_uri || localMediaFor(message.media_url);
  const imageUri =
    sessionLocal || resolved.main || message.media_url;

  // MEDIA_GROUP uses media_urls/local_media_urls instead
  const hasMediaGroup = message.message_type === MessageType.MEDIA_GROUP &&
    ((message.media_urls && message.media_urls.length > 0) ||
      (message.local_media_urls && message.local_media_urls.length > 0));

  if (!imageUri && !hasMediaGroup && message.message_type !== MessageType.AUDIO && message.message_type !== MessageType.DOCUMENT) return null;

  switch (message.message_type) {
    case MessageType.IMAGE: {
      const imgW = message.media_width;
      const imgH = message.media_height;
      // יחס אמיתי (גרף 16:9 נשאר רחב) — טווח כמו וואטסאפ; בלי מידות שמורות נמדד בטעינה
      const rawAspect = imgW && imgH ? imgW / imgH : 0.9;
      const aspectRatio = clampBubbleAspect(bubbleAspectCache.get(message.id) ?? rawAspect);
      const thumbUri =
        resolved.thumb ||
        getCachedChatMediaDisplayUri(message.media_thumbnail_url) ||
        message.media_thumbnail_url ||
        null;
      const fullUri = imageUri || '';
      const isDisplayableUri = (u: string | null | undefined) =>
        !!u &&
        (u.startsWith('http') || u.startsWith('file:') || u.startsWith('content:'));
      // ⚡ כמו וידאו: בועה מציגה thumb קטן; הקובץ המלא רק ב-MediaViewer
      const bubbleUri =
        (isDisplayableUri(sessionLocal) ? sessionLocal : null) ||
        (isDisplayableUri(thumbUri) ? thumbUri : null) ||
        (isDisplayableUri(fullUri) ? fullUri : null) ||
        '';

      return (
        <TouchableOpacity onPress={onMediaPress} activeOpacity={0.9} disabled={message.is_uploading}>
          <View style={{ position: 'relative' }}>
            {bubbleUri ? (
              <BubbleImage
                uri={bubbleUri}
                cacheKey={message.id}
                initialAspect={aspectRatio}
                knownAspect={!!(imgW && imgH)}
                style={[styles.mediaImage, wideStyle]}
                // Keyed by the picture, not the message id — the temp→server id swap must not reload it
                recyclingKey={`bubble-${bubbleUri}`}
              />
            ) : (
              <View style={[styles.mediaImage, wideStyle, styles.mediaImagePlaceholder, { aspectRatio }]}>
                <ActivityIndicator size="small" color={tokens.colors.text.tertiary} />
              </View>
            )}
            {timeOverlayNode}
            <UploadVeil uploading={!!message.is_uploading} style={[styles.uploadOverlay, { aspectRatio }]}>
              <ActivityIndicator size="small" color="#FFFFFF" />
            </UploadVeil>
          </View>
        </TouchableOpacity>
      );
    }

    case MessageType.VIDEO: {
      const isDisplayableUri = (u: string | null | undefined): u is string =>
        !!u &&
        (u.startsWith('http') || u.startsWith('file:') || u.startsWith('content:'));

      const serverThumb =
        resolved.thumb ||
        getCachedChatMediaDisplayUri(message.media_thumbnail_url) ||
        (isDisplayableUri(message.media_thumbnail_url) ? message.media_thumbnail_url : null) ||
        null;
      const serverThumbOk =
        isDisplayableUri(serverThumb) && !videoServerThumbFailed;

      // העדפה: פריים מקומי שנוצר (אמין) → thumb שרת → runtime poster
      const thumbUri =
        (isDisplayableUri(videoPoster) ? videoPoster : null) ||
        (serverThumbOk ? serverThumb : null) ||
        null;
      const videoThumbOk = isDisplayableUri(thumbUri);

      const vidW = message.media_width;
      const vidH = message.media_height;
      const videoAspect = clampBubbleAspect(vidW && vidH ? vidW / vidH : 0.9);

      return (
        <TouchableOpacity onPress={onMediaPress} activeOpacity={0.9}>
          <VideoFrameBox cacheKey={`v:${message.id}`} initialAspect={videoAspect} style={[styles.mediaVideo, wideStyle]}>
          {(onFrame) => (<>
            {videoThumbOk ? (
              <Image
                source={{ uri: thumbUri }}
                style={styles.mediaVideoFrame}
                contentFit="cover"
                onLoad={(e) => onFrame(e?.source?.width, e?.source?.height)}
                onError={() => onVideoThumbError?.()}
              />
            ) : (
              <View style={styles.videoPlaceholder}>
                <Ionicons name="videocam-outline" size={28} color={tokens.colors.text.tertiary} />
              </View>
            )}

            {/* Overlay עדין — לא מסתיר את הפריים */}
            <View style={styles.videoOverlay} pointerEvents="none" />

            <View style={styles.playButtonContainer} pointerEvents="none">
              <View style={styles.playButton}>
                <Ionicons name="play" size={22} color={tokens.colors.text.primary} style={{ marginLeft: 2 }} />
              </View>
            </View>
            {/* While uploading a spinner sits on the play button; when done it fades into it */}
            <UploadVeil uploading={!!message.is_uploading} style={styles.playButtonContainer}>
              <View style={styles.playButton}>
                <ActivityIndicator size="small" color={tokens.colors.primary.main} />
              </View>
            </UploadVeil>

            <LinearGradient
              colors={['transparent', StaticDesignTokens.colors.onMedia.scrimMedium]}
              locations={[0, 1]}
              style={styles.videoBottomBanner}
              pointerEvents="none"
            >
              {message.media_duration && message.media_duration > 0 ? (
                <View style={styles.videoDuration}>
                  <Ionicons name="play" size={10} color={whiteAlpha(0.93)} />
                  <Text style={styles.videoDurationText}>
                    {formatDuration(message.media_duration)}
                  </Text>
                </View>
              ) : (
                <View />
              )}
              {timeOverlayNode}
            </LinearGradient>
          </>)}
          </VideoFrameBox>
        </TouchableOpacity>
      );
    }

    case MessageType.AUDIO: {
      let audioDuration = message.media_duration || 0;
      if (audioDuration === 0 && message.content) {
        try {
          const parsed = JSON.parse(message.content);
          if (parsed.duration) audioDuration = parsed.duration;
        } catch { /* not JSON */ }
      }
      return (
        <AudioPlayer
          audioUrl={
            resolved.audio && isPlayableMediaUri(resolved.audio)
              ? resolved.audio
              : message.local_media_uri && isPlayableMediaUri(message.local_media_uri)
                ? message.local_media_uri
                : ''
          }
          duration={audioDuration}
          isMe={isMe}
          styles={styles}
          message={message}
          tokens={tokens}
          sentTimeText={audioMeta?.sentTimeText ?? ''}
          isEdited={audioMeta?.isEdited ?? false}
          onStatusPress={onStatusPress}
        />
      );
    }

    case MessageType.DOCUMENT:
      // חילוץ שם קובץ מה-URL אם חסר
      const fileName = message.media_file_name || extractFileNameFromUrl(message.media_url) || i18n.t('auto.components__chat__ChatMessage.s18');
      const fileExtension = getFileExtension(fileName);
      // הצג גודל אם קיים, אחרת הצג את סוג הקובץ
      const fileSizeText = message.media_size
        ? formatFileSize(message.media_size)
        : (fileExtension !== 'קובץ' && fileExtension !== i18n.t('auto.components__chat__ChatMessage.s33') ? fileExtension : '');

      {
        // מסמך: אריח אייקון עדין + שם עד שתי שורות ומתחתיו «PDF · 1.2 MB», ישירות על הבועה. כולו לחיץ.
        const ext = fileExtension !== 'קובץ' && fileExtension !== i18n.t('auto.components__chat__ChatMessage.s33') ? fileExtension.slice(0, 4) : '';
        const fg = isMe ? tokens.colors.bubbleMeText : tokens.colors.text.primary;
        const sub = isMe ? tokens.colors.bubbleMeMetaText : tokens.colors.text.secondary;
        const meta = [ext || null, message.media_size ? formatFileSize(message.media_size) : null]
          .filter(Boolean)
          .join(' · ');
        return (
          <TouchableOpacity
            onPress={onMediaPress}
            activeOpacity={0.75}
            style={styles.documentCard}
            accessibilityRole="button"
            accessibilityLabel={i18n.t('auto.components__chat__ChatMessage.s19', { v0: fileName })}
          >
            {/* אריח שקט בצבע הטקסט של הבועה (כמו כרטיס הלינק) — לא צבעי מותג שבורחים מהטופו */}
            <View style={styles.documentIconTile}>
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fg, opacity: 0.08, borderRadius: 10 }]} />
              <Ionicons name={getDocumentIcon(fileExtension)} size={20} color={fg} />
            </View>
            <View style={styles.documentTextContainer}>
              <Text style={[styles.documentName, { color: fg }]} numberOfLines={2}>
                {fileName}
              </Text>
              {meta ? <Text style={[styles.documentSize, { color: sub }]}>{meta}</Text> : null}
            </View>
          </TouchableOpacity>
        );
      }

    case MessageType.MEDIA_GROUP:
      return (
        <MediaGridBubble
          mediaItems={message.media_urls || []}
          localMediaItems={message.local_media_urls}
          isUploading={message.is_uploading}
          maxWidth={wide ? WIDE_MEDIA_W : ALBUM_W}
          senderName={album?.senderName}
          timeLabel={album?.timeLabel}
          onReplyItem={album?.onReplyItem}
        />
      );

    default:
      return null;
  }
}

function getSystemMessageText(message: ChatMessageType): string {
  const data = message.system_message_data || {};

  switch (message.system_message_type) {
    case 'group_created':
      return i18n.t('auto.components__chat__ChatMessage.s20');
    case 'user_joined':
      return i18n.t('auto.components__chat__ChatMessage.s21', { v0: data.user_name || 'משתמש' });
    case 'user_left':
      return i18n.t('auto.components__chat__ChatMessage.s22', { v0: data.user_name || 'משתמש' });
    case 'member_added':
      return i18n.t('auto.components__chat__ChatMessage.s23', { v0: data.user_name || 'משתמש' });
    case 'member_removed':
      return i18n.t('auto.components__chat__ChatMessage.s24', { v0: data.user_name || 'משתמש' });
    case 'member_promoted':
      return i18n.t('auto.components__chat__ChatMessage.s25', { v0: data.user_name || 'משתמש' });
    case 'member_demoted':
      return i18n.t('auto.components__chat__ChatMessage.s26', { v0: data.user_name || 'משתמש' });
    case 'group_name_changed':
      return i18n.t('auto.components__chat__ChatMessage.s27', { v0: data.new_value });
    case 'group_avatar_changed':
      return i18n.t('auto.components__chat__ChatMessage.s28');
    case 'group_description_changed':
      return i18n.t('auto.components__chat__ChatMessage.s29');
    default:
      return i18n.t('auto.components__chat__ChatMessage.s30');
  }
}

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

function parseTradePayloadFromMessage(message: ChatMessageType): ParsedTrade | null {
  if (message.message_type !== MessageType.TRADE || !message.content?.trim()) return null;
  try {
    const o = JSON.parse(message.content.trim()) as { trade?: ParsedTrade };
    const t = o.trade;
    if (!t || typeof t.symbol !== 'string') return null;
    return t;
  } catch {
    return null;
  }
}

function buildStubPollFromMessage(message: ChatMessageType): PollWithVotes | null {
  const data = message.system_message_data;
  const rawOptions = Array.isArray(data?.options) ? data.options : [];
  const options = rawOptions
    .map((opt: any, index: number) => ({
      id: typeof opt?.id === 'string' ? opt.id : `option_${index}`,
      text: typeof opt?.text === 'string' ? opt.text : String(opt?.text ?? ''),
      votes_count: typeof opt?.votes_count === 'number' ? opt.votes_count : 0,
    }))
    .filter((opt: { text: string }) => opt.text.length > 0);

  if (!message.content?.trim() && options.length === 0) return null;

  return {
    id: typeof data?.poll_id === 'string' ? data.poll_id : `pending-${message.id}`,
    chat_id: message.group_id,
    creator_id: message.sender_id,
    question: message.content?.trim() || i18n.t('auto.components__chat__ChatMessage.s31'),
    options,
    multiple_choice: !!data?.multiple_choice,
    allow_vote_change: !!data?.allow_vote_change,
    is_locked: false,
    created_at: message.created_at,
    user_votes: [],
    total_votes: options.reduce((sum: number, o: { votes_count: number }) => sum + o.votes_count, 0),
  };
}

function PollMessageContent({
  message,
  isMe,
}: {
  message: ChatMessageType;
  isMe: boolean;
}) {
  const { user } = useAuth();
  const pollId =
    typeof message.system_message_data?.poll_id === 'string'
      ? message.system_message_data.poll_id
      : null;
  const [poll, setPoll] = useState<PollWithVotes | null>(() => buildStubPollFromMessage(message));
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    setPoll(buildStubPollFromMessage(message));
  }, [
    message.id,
    message.content,
    message.group_id,
    message.sender_id,
    message.created_at,
    message.system_message_data?.poll_id,
    message.system_message_data?.multiple_choice,
    message.system_message_data?.allow_vote_change,
  ]);

  useEffect(() => {
    if (!pollId || pollId.startsWith('pending-') || pollId.startsWith('temp')) return;

    let cancelled = false;
    (async () => {
      try {
        const result = await PollService.getPollResults(pollId, user?.id);
        if (!cancelled && result) {
          setPoll(result);
          setLoadError(false);
        }
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pollId, user?.id]);

  if (!poll) {
    return (
      <View style={{ paddingVertical: 8, alignItems: 'center' }}>
        {loadError ? (
          <Text style={{ color: isMe ? whiteAlpha(0.85) : NEUTRAL_GRAY, textAlign: 'right' }}>{i18n.t('auto.components__chat__ChatMessage.s32')}</Text>
        ) : (
          <ActivityIndicator size="small" color={isMe ? PURE_WHITE : undefined} />
        )}
      </View>
    );
  }

  return (
    <PollMessage
      poll={poll}
      chatId={message.group_id}
      onPollUpdated={setPoll}
      isMe={isMe}
      embeddedInBubble
    />
  );
}


// פורמט גודל קובץ
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
}

// קבלת סיומת קובץ
function getFileExtension(fileName: string): string {
  if (!fileName) return i18n.t('auto.components__chat__ChatMessage.s33');
  const parts = fileName.split('.');
  if (parts.length > 1) {
    const ext = parts.pop()?.toUpperCase();
    return ext || i18n.t('auto.components__chat__ChatMessage.s33');
  }
  return i18n.t('auto.components__chat__ChatMessage.s33');
}

// חילוץ שם קובץ מ-URL
function extractFileNameFromUrl(url?: string): string | null {
  if (!url) return null;
  try {
    // נסה לחלץ את שם הקובץ מה-URL
    const urlParts = url.split('/');
    const lastPart = urlParts[urlParts.length - 1];
    // הסר query params
    const fileName = lastPart.split('?')[0];
    // decode URI
    return decodeURIComponent(fileName) || null;
  } catch (error) {
    logger.error('ChatMessage', 'File name extraction from URL error', error);
    return null;
  }
}

// קבלת צבע לפי סוג קובץ
/* eslint-disable no-restricted-syntax -- צבעי המותג של סוגי הקבצים (PDF / Word / Excel / PowerPoint): נתונים, לא צבעי ממשק */
function getDocumentColor(extension: string): string {
  const ext = extension.toUpperCase();
  switch (ext) {
    case 'PDF':
      return '#FF4444';
    case 'DOC':
    case 'DOCX':
      return '#2B579A';
    case 'XLS':
    case 'XLSX':
      return '#217346';
    case 'PPT':
    case 'PPTX':
      return '#D24726';
    case 'TXT':
      return '#6B7280';
    case 'ZIP':
    case 'RAR':
    case '7Z':
      return '#F59E0B';
    case 'MP3':
    case 'WAV':
    case 'AAC':
      return '#8B5CF6';
    default:
      return '#FF6B6B';
  }
}
/* eslint-enable no-restricted-syntax */

// קבלת אייקון לפי סוג קובץ
type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];
function getDocumentIcon(extension: string): IoniconsName {
  const ext = extension.toUpperCase();
  switch (ext) {
    case 'PDF':
      return 'document-text';
    case 'DOC':
    case 'DOCX':
    case 'TXT':
      return 'document-text';
    case 'XLS':
    case 'XLSX':
      return 'grid';
    case 'PPT':
    case 'PPTX':
      return 'easel';
    case 'ZIP':
    case 'RAR':
    case '7Z':
      return 'archive';
    case 'MP3':
    case 'WAV':
    case 'AAC':
      return 'musical-notes';
    case 'JPG':
    case 'JPEG':
    case 'PNG':
    case 'GIF':
      return 'image';
    default:
      return 'document';
  }
}

// ============================================
// Audio Player Component
// ============================================

function isPlayableMediaUri(uri: string): boolean {
  const t = uri.trim();
  if (!t) return false;
  return (
    t.startsWith('http://') ||
    t.startsWith('https://') ||
    t.startsWith('file://') ||
    t.startsWith('content://') ||
    t.startsWith('blob:')
  );
}

interface AudioPlayerProps {
  audioUrl: string;
  duration: number; // in seconds
  isMe: boolean;
  styles: any;
  message: ChatMessageType;
  tokens: ReturnType<typeof useDesignTokens>;
  sentTimeText: string;
  isEdited: boolean;
  onStatusPress?: () => void;
}

function AudioPlayer({
  audioUrl,
  duration,
  isMe,
  styles,
  message,
  tokens,
  sentTimeText,
  isEdited,
  onStatusPress,
}: AudioPlayerProps) {
  const soundRef = useRef<AudioSoundHandle | null>(null);
  /** URI אחרי ניסיון חידוש חתימה (מפחית 400 כשהטוקן בקאש פג) */
  const currentUriRef = useRef(audioUrl);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPositionRaw] = useState(0);
  // התווית מציגה שניות שלמות — state מתעדכן רק כשהשנייה משתנה. סטטוס האודיו מגיע
  // כל 80ms, ו-render של כל הבועה 12 פעמים בשנייה הוא מה שגרם לבועה לרצד בהשמעה.
  const setPosition = useCallback((sec: number) => {
    setPositionRaw((prev) => (Math.floor(prev) === Math.floor(sec) ? prev : sec));
  }, []);
  const [actualDuration, setActualDuration] = useState(duration);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const isMountedRef = useRef(true);
  const isScrubbingRef = useRef(false);
  const wasPlayingBeforeScrubRef = useRef(false);
  const playbackRateRef = useRef(playbackRate);
  const playerId = `msg:${message.id}`;
  const stopExternallyRef = useRef<() => Promise<void>>(async () => {});

  const progressSV = useSharedValue(0);
  /** מיקום האודיו האחרון שדווח (0–1) — ה-playhead מתקרב אליו ברכות */
  const audioTargetSV = useSharedValue(0);
  /** buffering — הנקודה מוקפאת (לא מאקסטרפלים ולא מצמידים אחורה) */
  const bufferingSV = useSharedValue(0);
  const audioAnchorSV = useSharedValue(0);
  const audioSeenSV = useSharedValue(-1);
  const audioActiveSV = useSharedValue(0);
  /** cursor clock base (progress at the last re-anchor) */
  const audioBaseSV = useSharedValue(0);
  /** 1 from the tap until the player is really playing — the cursor already runs (no stall while it loads) */
  const optimisticSV = useSharedValue(0);
  const isPlayingSV = useSharedValue(0);
  const lastPlayCmdAtRef = useRef(0);
  const isScrubbingSV = useSharedValue(0);
  const durationSV = useSharedValue(Math.max(0, duration));
  const rateSV = useSharedValue(1);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    rateSV.value = playbackRate;
  }, [playbackRate, rateSV]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    currentUriRef.current = audioUrl;
  }, [audioUrl]);

  useEffect(() => {
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
    }).catch(silent('ChatMessage'));
  }, []);

  useEffect(() => {
    if (duration > 0) {
      setActualDuration((prev) => (prev > 0 ? prev : duration));
      durationSV.value = duration;
    }
  }, [duration, durationSV]);

  useEffect(() => {
    if (actualDuration > 0) {
      durationSV.value = actualDuration;
    }
  }, [actualDuration, durationSV]);

  const resetPlayheadToStart = useCallback(async () => {
    progressSV.value = 0;
    audioTargetSV.value = progressSV.value;
    setPosition(0);
    setIsPlaying(false);
    isPlayingSV.value = 0;
    optimisticSV.value = 0;
    if (soundRef.current) {
      try {
        // stop לפני seek — מונע replay לא מכוון אחרי didJustFinish בחלק מהפלטפורמות
        await soundRef.current.stopAsync();
        await soundRef.current.setPositionAsync(0);
      } catch (e) {
        try {
          await soundRef.current?.setPositionAsync(0);
        } catch (e2) {
          if (isMountedRef.current) {
            logger.error('ChatMessage', 'Audio reset error', e2 ?? e);
          }
        }
      }
    }
  }, [progressSV, isPlayingSV]);

  // עצירה חיצונית כשנגן אחר תופס את הניגון
  stopExternallyRef.current = async () => {
    if (soundRef.current) {
      try {
        const st = await soundRef.current.getStatusAsync();
        if (st?.isLoaded && st.isPlaying) {
          await soundRef.current.pauseAsync();
        }
        await soundRef.current.setPositionAsync(0);
      } catch {
        /* noop */
      }
    }
    if (!isMountedRef.current) return;
    progressSV.value = 0;
    audioTargetSV.value = progressSV.value;
    setPosition(0);
    setIsPlaying(false);
    isPlayingSV.value = 0;
    optimisticSV.value = 0;
  };

  const claimExclusivePlayback = useCallback(() => {
    claimVoicePlayback(playerId, () => stopExternallyRef.current());
  }, [playerId]);

  const syncProgressFromAudio = useCallback(
    (posSeconds: number, durSeconds: number) => {
      if (isScrubbingRef.current) return;
      const d = Math.max(durSeconds, 0.001);
      const p = Math.max(0, Math.min(1, posSeconds / d));
      progressSV.value = p;
      audioTargetSV.value = progressSV.value;
      setPosition(posSeconds);
    },
    [progressSV],
  );

  // פלייהד חלק על ה-UI thread — כמו הוויבפורם החי (dt בין פריימים)
  // Optimistic playhead on the UI thread: a steady clock from the tap at the playback rate; the player's reports only
  // correct real drift (>0.25s ahead of us / >0.6s behind) — no stall while the file loads, no jitter between reports
  useFrameCallback((frame) => {
    'worklet';
    const optimistic = optimisticSV.value > 0.5;
    if ((isPlayingSV.value < 0.5 && !optimistic) || isScrubbingSV.value > 0.5 || (!optimistic && bufferingSV.value > 0.5)) {
      audioActiveSV.value = 0;
      return;
    }
    const d = durationSV.value;
    if (d <= 0) return;
    const now = frame.timestamp;
    const rep = audioTargetSV.value;
    if (audioActiveSV.value < 0.5) {
      // (re)start the clock from where the cursor is
      audioActiveSV.value = 1;
      audioAnchorSV.value = now;
      audioBaseSV.value = progressSV.value;
      audioSeenSV.value = rep;
    }
    let p = Math.min(1, audioBaseSV.value + (((now - audioAnchorSV.value) / 1000) * rateSV.value) / d);
    if (rep !== audioSeenSV.value) {
      audioSeenSV.value = rep;
      const driftSec = (rep - p) * d;
      if (driftSec > 0.25 || driftSec < -0.6) {
        audioBaseSV.value = rep;
        audioAnchorSV.value = now;
        p = rep;
      }
    }
    progressSV.value = p; // SMOOTH
  }, true);

  const createSoundWithSignedUrlRetry = async (initialUri: string) => {
    let uri = initialUri;
    if (!isPlayableMediaUri(uri) && message.media_url) {
      const signed = await getChatMediaDisplayUri(message.media_url);
      if (signed) {
        uri = signed;
        currentUriRef.current = signed;
      }
    }
    const initialStatus = {
      progressUpdateIntervalMillis: 80,
      isLooping: false,
      shouldPlay: false,
    } as const;
    try {
      return await Audio.Sound.createAsync({ uri }, initialStatus);
    } catch (first) {
      const ref = message.media_url;
      if (!ref) throw first;
      const path = chatMediaStoragePathFromRef(ref);
      if (path) invalidateChatMediaPathCache(path);
      const fresh = await getChatMediaDisplayUri(ref);
      if (!fresh || fresh === uri) throw first;
      currentUriRef.current = fresh;
      return await Audio.Sound.createAsync({ uri: fresh }, initialStatus);
    }
  };

  const handlePlaybackStatus = useCallback(
    (status: any) => {
      if (!isMountedRef.current || !status?.isLoaded) return;
      if (status.durationMillis && status.durationMillis > 0) {
        const sec = status.durationMillis / 1000;
        setActualDuration(sec);
        durationSV.value = sec;
      }
      if (status.didJustFinish) {
        // סיום טבעי: איפוס להתחלה, בלי לופ / playAsync מחדש
        releaseVoicePlayback(playerId);
        void resetPlayheadToStart();
        return;
      }
      if (isScrubbingRef.current) return;
      const pos = (status.positionMillis ?? 0) / 1000;
      const dur =
        status.durationMillis && status.durationMillis > 0
          ? status.durationMillis / 1000
          : actualDuration || duration;
      if (dur > 0) {
        const reported = Math.min(1, pos / dur);
        if (status.isPlaying) {
          // בניגון (גם buffering): רק יעד — ה-playhead עוקב ולא קופץ אחורה
          audioTargetSV.value = reported;
          setPosition(pos);
        }
        // עצור: דיווחי הנגן לא מזיזים את הנקודה (רק גרירה). בסיום ההשמעה מגיע דיווח אחרון
        // עם מיקום = סוף, אחרי האיפוס להתחלה — הוא סימן לרגע את כל הוויבפורם כנשמע.
      }
      if (status.isPlaying) {
        setIsPlaying(true);
        isPlayingSV.value = 1;
        optimisticSV.value = 0;
        bufferingSV.value = status.isBuffering ? 1 : 0;
      } else if (isPlayingSV.value > 0.5 && Date.now() - lastPlayCmdAtRef.current > 1500) {
        // (חסד של 1.5s אחרי «נגן» — ב-Android מגיעים קודם דיווחי playing=false בזמן הטעינה)
        // עצירה/תקיעה — הנקודה נשארת במקומה (קודם הוצמדה לדיווח המאחר → «חוזרת אחורה»)
        setIsPlaying(false);
        isPlayingSV.value = 0;
        optimisticSV.value = 0;
        bufferingSV.value = 0;
        audioTargetSV.value = progressSV.value;
      }
    },
    [
      actualDuration,
      duration,
      durationSV,
      isPlayingSV,
      playerId,
      progressSV,
      resetPlayheadToStart,
      syncProgressFromAudio,
    ],
  );

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      releaseVoicePlayback(playerId);
      if (soundRef.current) {
        void soundRef.current.unloadAsync();
        soundRef.current = null;
      }
    };
  }, [playerId]);

  const seekToProgress = useCallback(
    async (progress01: number, resumeIfNeeded: boolean) => {
      const dur = actualDuration > 0 ? actualDuration : duration;
      if (dur <= 0) return;
      const clamped = Math.max(0, Math.min(1, progress01));
      const targetMs = clamped * dur * 1000;
      progressSV.value = clamped;
      audioTargetSV.value = progressSV.value;
      setPosition(clamped * dur);

      try {
        if (!soundRef.current) {
          if (!isPlayableMediaUri(currentUriRef.current) && message.media_url) {
            const signed = await getChatMediaDisplayUri(message.media_url);
            if (signed) currentUriRef.current = signed;
          }
          if (!isPlayableMediaUri(currentUriRef.current)) return;
          const { sound } = await createSoundWithSignedUrlRetry(currentUriRef.current);
          await sound.setRateAsync(playbackRateRef.current, true);
          sound.setOnPlaybackStatusUpdate(handlePlaybackStatus);
          soundRef.current = sound;
          const st = await sound.getStatusAsync();
          if (st?.isLoaded && st.durationMillis && st.durationMillis > 0) {
            setActualDuration(st.durationMillis / 1000);
            durationSV.value = st.durationMillis / 1000;
          }
        }
        await soundRef.current.setPositionAsync(targetMs);
        if (resumeIfNeeded) {
          claimExclusivePlayback();
          lastPlayCmdAtRef.current = Date.now();
          await soundRef.current.setRateAsync(playbackRateRef.current, true);
          await soundRef.current.playAsync();
          setIsPlaying(true);
          isPlayingSV.value = 1;
          optimisticSV.value = 0;
        }
      } catch (error) {
        if (isMountedRef.current) {
          logger.error('ChatMessage', 'Audio seek error', error);
        }
      }
    },
    [
      actualDuration,
      claimExclusivePlayback,
      duration,
      progressSV,
      durationSV,
      isPlayingSV,
      handlePlaybackStatus,
      message.media_url,
    ],
  );

  const onScrubStart = useCallback(() => {
    isScrubbingRef.current = true;
    isScrubbingSV.value = 1;
    wasPlayingBeforeScrubRef.current = isPlayingSV.value > 0.5;
    if (soundRef.current && wasPlayingBeforeScrubRef.current) {
      void soundRef.current.pauseAsync();
      releaseVoicePlayback(playerId);
      setIsPlaying(false);
      isPlayingSV.value = 0;
      optimisticSV.value = 0;
    }
  }, [isScrubbingSV, isPlayingSV, playerId]);

  const onScrubUpdate = useCallback(
    (progress01: number) => {
      const dur = actualDuration > 0 ? actualDuration : duration;
      if (dur > 0) setPosition(progress01 * dur);
    },
    [actualDuration, duration],
  );

  const onScrubEnd = useCallback(
    (progress01: number) => {
      isScrubbingRef.current = false;
      isScrubbingSV.value = 0;
      void seekToProgress(progress01, wasPlayingBeforeScrubRef.current);
    },
    [isScrubbingSV, seekToProgress],
  );

  const togglePlayPause = async () => {
    if (!isExpoAvAvailable) {
      logger.warn('ChatMessage', 'Voice playback skipped — expo-av native module missing');
      return;
    }
    // going to play → the cursor starts now (optimistic), not after the file loads
    if (isPlayingSV.value < 0.5) optimisticSV.value = 1;
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        /* noop */
      }
    }
    try {
      if (!isPlayableMediaUri(currentUriRef.current) && message.media_url) {
        const signed = await getChatMediaDisplayUri(message.media_url);
        if (signed) currentUriRef.current = signed;
      }
      if (!isPlayableMediaUri(currentUriRef.current)) {
        logger.warn('ChatMessage', 'Audio URL not ready', { messageId: message.id });
        optimisticSV.value = 0;
        return;
      }

      if (!soundRef.current) {
        const { sound } = await createSoundWithSignedUrlRetry(currentUriRef.current);
        await sound.setRateAsync(playbackRateRef.current, true);
        sound.setOnPlaybackStatusUpdate(handlePlaybackStatus);
        const startProgress = progressSV.value;
        if (startProgress > 0.01) {
          const dur = actualDuration > 0 ? actualDuration : duration;
          if (dur > 0) {
            await sound.setPositionAsync(startProgress * dur * 1000);
          }
        }
        claimExclusivePlayback();
        lastPlayCmdAtRef.current = Date.now();
        await sound.playAsync();
        soundRef.current = sound;
        setIsPlaying(true);
        isPlayingSV.value = 1;
        optimisticSV.value = 0;
        const status = await sound.getStatusAsync();
        if (status?.isLoaded && status.durationMillis && status.durationMillis > 0) {
          setActualDuration(status.durationMillis / 1000);
          durationSV.value = status.durationMillis / 1000;
        } else if (duration > 0 && actualDuration === 0) {
          setActualDuration(duration);
          durationSV.value = duration;
        }
      } else {
        const status = await soundRef.current.getStatusAsync();
        // ההחלטה לפי המצב שלנו (מה שהמשתמש רואה), לא לפי הנגן — הוא מדווח באיחור ב-Android,
        // ואז לחיצה אחת «לא מגיבה» או הופכת פעמיים
        {
          if (isPlayingSV.value > 0.5) {
            await soundRef.current.pauseAsync();
            releaseVoicePlayback(playerId);
            setIsPlaying(false);
            isPlayingSV.value = 0;
            optimisticSV.value = 0;
            const pos = (status.positionMillis ?? 0) / 1000;
            const dur =
              status.durationMillis && status.durationMillis > 0
                ? status.durationMillis / 1000
                : actualDuration;
            if (dur > 0) {
              const reported = Math.min(1, pos / dur);
              if (Math.abs(reported - progressSV.value) * dur > 0.6) progressSV.value = reported;
              audioTargetSV.value = progressSV.value;
              setPosition(pos);
            }
          } else {
            if (status.didJustFinish || progressSV.value >= 0.995) {
              await soundRef.current.setPositionAsync(0);
              progressSV.value = 0;
              audioTargetSV.value = progressSV.value;
              setPosition(0);
            }
            claimExclusivePlayback();
            lastPlayCmdAtRef.current = Date.now();
            await soundRef.current.setRateAsync(playbackRateRef.current, true);
            await soundRef.current.playAsync();
            setIsPlaying(true);
            isPlayingSV.value = 1;
            optimisticSV.value = 0;
          }
        }
      }
    } catch (error) {
      optimisticSV.value = 0;
      logger.error('ChatMessage', 'Audio playback error', error);
    }
  };

  const togglePlaybackRate = async () => {
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        /* noop */
      }
    }
    const rates = [1.0, 1.5, 2.0];
    const currentIndex = rates.indexOf(playbackRate);
    const nextRate = rates[(currentIndex + 1) % rates.length];
    setPlaybackRate(nextRate);
    rateSV.value = nextRate;

    if (soundRef.current) {
      try {
        const status = await soundRef.current.getStatusAsync();
        if (status?.isLoaded) {
          await soundRef.current.setRateAsync(nextRate, true);
          if (status.isPlaying) {
            await soundRef.current.playAsync();
          }
        }
      } catch (error) {
        logger.error('ChatMessage', 'Audio playback error', error);
      }
    }
  };

  const displayDuration = actualDuration > 0 ? actualDuration : duration > 0 ? duration : 0;
  // כמו אינסטגרם: עצור = הזמן שנותר במקום כפתור המהירות; בהשמעה הזמן עולה וקטן
  // וכפתור המהירות מופיע מתחתיו (הזמן ממשיך לרדת)
  const remainingSec = Math.max(0, displayDuration - position);
  const sideProg = useSharedValue(isPlaying ? 1 : 0);
  useEffect(() => {
    sideProg.value = withTiming(isPlaying ? 1 : 0, {
      duration: 200,
      easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
    });
  }, [isPlaying, sideProg]);
  // כמו וואטסאפ: במנוחה — תמונת השולח עם מיקרופון; בניגון — התמונה מתחלפת בכפתור המהירות
  const sideAvatarStyle = useAnimatedStyle(() => ({
    opacity: 1 - sideProg.value,
    transform: [{ scale: 1 - 0.18 * sideProg.value }],
  }));
  const sideSpeedStyle = useAnimatedStyle(() => ({
    opacity: sideProg.value,
    transform: [{ translateY: 8 * (1 - sideProg.value) }],
  }));
  const sidePlayTimeStyle = useAnimatedStyle(() => ({
    opacity: sideProg.value,
    transform: [{ translateY: -6 * (1 - sideProg.value) }],
  }));

  // raw samples — VoiceWaveformWithProgress מנרמל ל־DISPLAY_BARS (מתיחה, לא ריפוד באפסים)
  const storedWaveform = useMemo(
    () => extractWaveformData(message),
    [message.content, message.metadata],
  );
  const [recoveredWaveform, setRecoveredWaveform] = useState<number[] | undefined>();

  // אם אין waveform שמור — מנסים peaks מקובץ מקומי (WAV) / URI זמני
  useEffect(() => {
    if (storedWaveform && storedWaveform.length >= 2) {
      setRecoveredWaveform(undefined);
      return;
    }
    const local = message.local_media_uri;
    if (!local || typeof local !== 'string') return;
    let cancelled = false;
    void (async () => {
      const peaks = await resolveMessageWaveform(local, [], WAVEFORM_STORE_BARS);
      if (!cancelled && peaks.length >= 2 && Math.max(...peaks) > 0.12) {
        setRecoveredWaveform(peaks);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storedWaveform, message.local_media_uri]);

  const waveformData = storedWaveform ?? recoveredWaveform;
  const lightBubble = (tokens.colors.background.primary as string) === LIGHT_CANVAS;
  const darkWave = isMe ? voiceWaveColors.darkMine : voiceWaveColors.darkOther;
  const waveThumb = lightBubble ? tokens.colors.text.primary : darkWave.thumb;
  const waveActive = lightBubble ? tokens.colors.text.primary : darkWave.active;
  const waveInactive = lightBubble ? voiceWaveColors.light.inactive : darkWave.inactive;
  const waveNear = lightBubble ? voiceWaveColors.light.near : darkWave.near;

  return (
    <View style={styles.mediaAudio}>
      <View style={styles.mediaAudioControlsRow}>
        <TouchableOpacity
          onPress={togglePlayPause}
          activeOpacity={0.7}
          style={styles.audioPlayButton}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={24}
            color={tokens.colors.text.primary}
            style={!isPlaying ? { marginLeft: 2 } : undefined}
          />
        </TouchableOpacity>

        <View style={styles.audioWaveformFlex}>
          <View style={styles.audioWaveformWrapper}>
            <VoiceWaveformWithProgress
              progress={progressSV}
              duration={displayDuration}
              isPlaying={isPlaying}
              waveformData={waveformData}
              interactive
              onScrubStart={onScrubStart}
              onScrubUpdate={onScrubUpdate}
              onScrubEnd={onScrubEnd}
              thumbColor={waveThumb}
              activeColor={waveActive}
              inactiveColor={waveInactive}
              nearActiveColor={waveNear}
            />
          </View>
        </View>

        <View style={styles.audioSideSlot}>
          <Reanimated.View style={[styles.audioSideTimeWrap, sideAvatarStyle]} pointerEvents="none">
            {message.sender?.profile_picture ? (
              <Image source={{ uri: message.sender.profile_picture }} style={styles.audioSenderAvatar} />
            ) : (
              <View style={[styles.audioSenderAvatar, styles.audioSenderAvatarFallback]}>
                <Text style={styles.audioSenderInitial}>
                  {(message.sender?.display_name || '?').charAt(0)}
                </Text>
              </View>
            )}
            <View style={styles.audioMicBadge}>
              <Ionicons name="mic" size={13} color={tokens.colors.primary.main} />
            </View>
          </Reanimated.View>
          {/* בניגון: הזמן שנותר למעלה והמהירות מתחתיו (כמו קודם); במנוחה — רק התמונה */}
          <Reanimated.View style={[styles.audioSidePlayTimeWrap, sidePlayTimeStyle]} pointerEvents="none">
            <Text
              style={[styles.audioSideTime, isMe ? styles.myTimeText : styles.theirTimeText]}
              accessibilityLabel={i18n.t('auto.components__chat__ChatMessage.s34', { v0: formatDuration(remainingSec) })}
            >
              {formatDuration(remainingSec)}
            </Text>
          </Reanimated.View>
          <Reanimated.View
            style={[styles.audioSideSpeedWrap, sideSpeedStyle]}
            pointerEvents={isPlaying ? 'auto' : 'none'}
          >
            <TouchableOpacity
              onPress={togglePlaybackRate}
              style={styles.audioSpeedButton}
              activeOpacity={0.7}
              accessibilityLabel={i18n.t('auto.components__chat__ChatMessage.s35', { v0: playbackRate.toFixed(1) })}
            >
              <Text style={styles.audioSpeedText}>{playbackRate.toFixed(1)}x</Text>
            </TouchableOpacity>
          </Reanimated.View>
        </View>
      </View>

      <View style={styles.audioMetadataMerged}>
        <View style={styles.audioMetadataLeft}>
          {message.is_starred_by_me ? (
            <Ionicons
              name="star"
              size={11}
              color={isMe ? tokens.colors.bubbleMeMetaText : tokens.colors.text.tertiary}
              style={styles.starredFooterIcon}
            />
          ) : null}
          {isEdited && (
            <Text style={[styles.timeText, isMe ? styles.myTimeText : styles.theirTimeText, styles.editedText]}>{i18n.t('auto.components__chat__ChatMessage.s36', { v0: ' ' })}
            </Text>
          )}
        </View>
        <View style={styles.audioMetadataRight}>
          {!!sentTimeText && (
            <Text style={[styles.timeText, isMe ? styles.myTimeText : styles.theirTimeText, styles.audioSentTimeText]}>
              {sentTimeText}
            </Text>
          )}
          {isMe && !message.send_error ? (
            <Ionicons
              name="checkmark"
              size={12}
              color={isMe ? tokens.colors.bubbleMeMetaText : tokens.colors.text.tertiary}
              style={styles.sentTick}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

export default memo(ChatMessage, (prevProps, nextProps) => {
  const a = prevProps.message;
  const b = nextProps.message;

  // Fast path: identical id + identical object reference means ChatContext
  // didn't replace the message object → nothing visible could have changed.
  if (a === b && prevProps.isHighlighted === nextProps.isHighlighted &&
      prevProps.isMe === nextProps.isMe &&
      prevProps.showAvatar === nextProps.showAvatar &&
      prevProps.showSenderName === nextProps.showSenderName &&
      prevProps.isAfterSenderChange === nextProps.isAfterSenderChange &&
      prevProps.showTail === nextProps.showTail &&
      prevProps.centered === nextProps.centered &&
      !!prevProps.onCommentsPress === !!nextProps.onCommentsPress &&
      prevProps.boldText === nextProps.boldText) {
    return true;
  }

  // Field-level comparator — every field that ChatMessage renders to the
  // screen MUST be listed here, otherwise edits/reactions/read-receipts
  // can silently fail to update.
  return (
    a.id === b.id &&
    a.content === b.content &&
    a.is_edited === b.is_edited &&
    a.is_deleted === b.is_deleted &&
    a.deleted_for_everyone === b.deleted_for_everyone &&
    a.deleted_for_me === b.deleted_for_me &&
    a.media_url === b.media_url &&
    a.media_thumbnail_url === b.media_thumbnail_url &&
    a.is_sending === b.is_sending &&
    a.send_error === b.send_error &&
    a.upload_progress === b.upload_progress &&
    a.is_uploading === b.is_uploading &&
    a.local_media_uri === b.local_media_uri &&
    a.reactions === b.reactions &&
    a.reactions_count === b.reactions_count &&
    a.comments_count === b.comments_count &&
    a.read_by_count === b.read_by_count &&
    a.is_starred_by_me === b.is_starred_by_me &&
    a.mentioned_users === b.mentioned_users &&
    a.mentions === b.mentions &&
    a.reply_to === b.reply_to &&
    prevProps.isMe === nextProps.isMe &&
    prevProps.showAvatar === nextProps.showAvatar &&
    prevProps.showSenderName === nextProps.showSenderName &&
    prevProps.isAfterSenderChange === nextProps.isAfterSenderChange &&
    prevProps.showTail === nextProps.showTail &&
      prevProps.centered === nextProps.centered &&
      !!prevProps.onCommentsPress === !!nextProps.onCommentsPress &&
    prevProps.isHighlighted === nextProps.isHighlighted &&
    prevProps.boldText === nextProps.boldText
  );
});

// ============================================
// Styles - Modern Design from Reference
// ============================================


