import { ROOT_DIR, UI_DIR } from '../../lib/i18n/direction';
import { SoftUI } from '../ui/softUiPalette';
import { rememberLocalMedia } from '../../lib/chatLocalMedia';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
// ============================================
// Chat Input Component
// ============================================
// שדה הקלדה ושליחת הודעות עם כל התכונות
// ============================================

import { useDelayedUnmount } from '../../hooks/useDelayedUnmount';
import React, { useState, useRef, useMemo, useEffect, useCallback, memo } from 'react';
import ReactionPicker from './ReactionPicker';
import { View, TextInput, TouchableOpacity, Pressable, Text, StyleSheet, Animated, Easing, Platform, Keyboard } from 'react-native';
import { legacyAlert } from '../../utils/appDialog';
import { chatInputBottomPadding, CHAT_COMPOSER_NATIVE_ID } from './chatInputLayout';
import { useDesignTokens } from '../ui/DesignTokens';
import UICard from '../ui/UICard';
import { CHROME_UICARD, chromeSurfaceCardStyle } from '../ui/chromeControl';
import * as ImagePicker from 'expo-image-picker';
import { ensureGalleryAccess } from '../../utils/galleryPermission';
import { promptPermissionSettings } from '../../lib/cameraSession';
import { Image as ExpoImage } from 'expo-image';
import AttachMenuSheet from './AttachMenuSheet';
import { ChatAttachCameraSheet } from './ChatAttachCameraSheet';
import ChatComposerBar from './ChatComposerBar';
import { LiquidGlassView } from '../ui/liquidGlass';
import { runAfterSheetDismiss } from './mediaPickerLaunch';
import PollCreationBottomSheet from './PollCreationBottomSheet';
import {
  recentToPicked,
  resolvePickedMedia,
  scheduleMediaRecentsPrefetch,
  type PickedRecentMedia,
} from '../../lib/mediaRecentsCache';

// ImagePicker media types - using new array format for Expo SDK 52+
import * as DocumentPicker from 'expo-document-picker';
import { Audio, isExpoAvAvailable, EXPO_AV_UNAVAILABLE_MESSAGE, type AudioRecordingHandle, type AudioRecordingOptions, type AudioRecordingStatus, type AudioSoundHandle } from '../../lib/expoAvSafe';
import { ChatMessage, ChatMessageType } from '../../types/chat.types';
import { chatMediaService, sendChatMessage } from '../../services/chat';
import { Ionicons } from '@expo/vector-icons';
import VoiceWaveform from './VoiceWaveform';
import VoiceWaveformWithProgress from './VoiceWaveformWithProgress';
import MediaPreviewModal from './MediaPreviewModal';
import { MediaFile } from '../../services/mediaService';
import { useChatActions } from '../../context/ChatContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useChatDraft } from '../../hooks/useChatDraft';
import { consumeShareForGroup, subscribePendingShare } from '../../lib/pendingShare';
import { useTypingBroadcast } from '../../hooks/useTypingBroadcast';
import { addPasteImagesListener } from '../../modules/clipboard-paste';
import { APP_TYPE } from '../ui/appType';
import MentionPickerSheet from '../share/MentionPickerSheet';
import type { CommunityMention } from '../../types/tweets.types';
import { logger } from '../../utils/logger';
import { getChatMessagePreview } from '../../utils/chatMessagePreview';
import { makeClientMessageId, makeLocalId } from '../../services/chat/chatOfflineQueue';
import {
  serializeEntityMessageContent,
  type ShareableAttachment,
} from '../../types/shareableEntity';
import EntityAttachPickerSheet from '../share/EntityAttachPickerSheet';
import EntityEmbedCard from '../share/EntityEmbedCard';
import { HapticFeedback } from '../../utils/hapticFeedback';
import {
  resampleWaveformSamples,
  WAVEFORM_STORE_BARS,
} from '../../utils/waveformSamples';
import { meteringDbToLevel, resolveMessageWaveform } from '../../utils/audioWaveformPeaks';
import {
  claimVoicePlayback,
  releaseVoicePlayback,
} from '../../utils/voicePlaybackController';
import { useFrameCallback, useSharedValue, runOnJS } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { isVideoCompressionAvailable } from '../../lib/videoCompressSafe';
import { ensureUgcTermsAccepted, isUgcAccepted, warmUgcAcceptance } from '../moderation/ugcTermsGate';
import { track } from '../../lib/analytics';
import type { TextInputInstance } from 'react-native';
import { createStyles } from './chatInputStyles';
import { whiteAlpha } from '../../components/ui/designTokensStatic';

import { PURE_WHITE, inkAlpha } from '../ui/designTokensStatic';
const PREVIEW_PLAYER_ID = 'chat-input-preview';

/** The send / mic button's shell — iOS Liquid Glass (green tint, interactive) wrapping the button; else a plain View */
function SendButtonShell({ style, tint, children }: { style: any; tint: string; children: React.ReactNode }) {
  if (!LiquidGlassView) return <View style={style}>{children}</View>;
  return (
    <LiquidGlassView
      glassEffectStyle="regular"
      // not interactive: the interactive glass's own gesture can swallow the first tap («had to press send twice»)
      isInteractive={false}
      tintColor={tint}
      style={[style, { backgroundColor: 'transparent', borderRadius: 23 }]}
    >
      {children}
    </LiquidGlassView>
  );
}
const MAX_CHAT_MENTIONS = 10;

function mentionTagOf(displayName: string): string {
  return `@${displayName.replace(/\s+/g, '')}`;
}

/**
 * אינדקס של `@` פעיל לתיוג: בתחילת מחרוזת או אחרי רווח/שורה,
 * ועדיין בלי רווח/שורה אחריו (אחרת זה לא query פתוח).
 */
function getActiveAtIndex(value: string): number {
  const lastAt = value.lastIndexOf('@');
  if (lastAt === -1) return -1;
  if (lastAt > 0 && !/[\s\n]/.test(value.charAt(lastAt - 1))) return -1;
  const afterAt = value.slice(lastAt + 1);
  if (afterAt.includes(' ') || afterAt.includes('\n')) return -1;
  return lastAt;
}

function hasActiveAtQuery(value: string): boolean {
  return getActiveAtIndex(value) !== -1;
}

/** true רק כשהמשתמש הקליד זה עתה `@` כטריגר תיוג חדש (לא תווים אחריו) */
function didTypeAtMentionTrigger(prev: string, next: string): boolean {
  if (next.length === prev.length + 1) {
    let i = 0;
    while (i < prev.length && prev.charAt(i) === next.charAt(i)) i += 1;
    if (next.charAt(i) !== '@') return false;
    if (next.slice(i + 1) !== prev.slice(i)) return false;
    return i === 0 || /[\s\n]/.test(next.charAt(i - 1));
  }
  // הדבקה / החלפת selection — פתיחה במעבר ל־query פעיל חדש
  return hasActiveAtQuery(next) && !hasActiveAtQuery(prev);
}

/** The tag is still in the text, whole — a char deleted from it (or typed into it) and it's plain text again */
function mentionTagPresent(value: string, tag: string): boolean {
  const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[\\s\\n])${esc}(?=$|[\\s\\n.,!?:;)\\]])`).test(value);
}

/** The composer's text with each live tag in green — rendered inside the field itself (no chip strip above it) */
function renderComposerSegments(value: string, tags: string[], green: string): React.ReactNode {
  if (!tags.length || !value) return value;
  const esc = tags.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(^|[\\s\\n])(${esc})(?=$|[\\s\\n.,!?:;)\\]])`, 'g');
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(value))) {
    const start = m.index + m[1].length;
    if (start > last) out.push(value.slice(last, start));
    out.push(
      <Text key={`m${k++}`} style={{ color: green, fontWeight: '600' }}>
        {m[2]}
      </Text>,
    );
    last = start + m[2].length;
  }
  if (last < value.length) out.push(value.slice(last));
  return out;
}

/** מחליף `@` / `@partial` פעיל ב־tag, או מוסיף בסוף */
function replaceOrAppendMentionTag(prev: string, tag: string): string {
  const atIdx = getActiveAtIndex(prev);
  if (atIdx !== -1) {
    return `${prev.slice(0, atIdx)}${tag} `;
  }
  if (prev.includes(tag)) return prev;
  const spacer = prev && !/\s$/.test(prev) ? ' ' : '';
  return `${prev}${spacer}${tag} `;
}

/**
 * שתי הפלטפורמות: AAC/m4a מונו 64kbps (~0.5MB לדקה; WAV היה ~1.9MB לדקה).
 * הוויבפורם נבנה מה-metering החי בזמן ההקלטה (handleRecordingStatus) — לא מהקובץ.
 * הודעות WAV ישנות ממשיכות להתנגן (הנגן לא תלוי בפורמט).
 */
const VOICE_RECORDING_OPTIONS: AudioRecordingOptions = {
  isMeteringEnabled: true,
  android: {
    extension: '.m4a',
    outputFormat: Audio.AndroidOutputFormat.MPEG_4,
    audioEncoder: Audio.AndroidAudioEncoder.AAC,
    sampleRate: 44100,
    numberOfChannels: 1,
    // AAC מונו 64kbps — שקוף לדיבור (WhatsApp ~16–32kbps Opus); חצי מ-128kbps
    bitRate: 64000,
  },
  ios: {
    extension: '.m4a',
    outputFormat: Audio.IOSOutputFormat.MPEG4AAC,
    audioQuality: Audio.IOSAudioQuality.HIGH,
    sampleRate: 44100,
    numberOfChannels: 1,
    bitRate: 64000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 128000,
  },
};

/**
 * חימום cache של expo-image ברגע שיש URI מקומי — כדי שהפריוויו יציג מיידית
 * במקום לפענח את הקובץ בזמן ה-mount.
 *
 * מנותק לחלוטין מזרימת הבחירה: מופעל דרך microtask ועטוף ב-catch, כך שגם אם
 * prefetch נכשל או נתקע (למשל ב-Expo Go) — פתיחת הפריוויו לעולם לא נחסמת.
 */
function warmImageCache(uris: string[]): void {
  if (uris.length === 0) return;
  void Promise.resolve()
    .then(() => ExpoImage.prefetch(uris, { cachePolicy: 'memory-disk' }))
    .catch(() => {
      /* best effort — נכשל בשקט, הפריוויו עדיין יטען מה-uri */
    });
}

/**
 * יוצר thumbnail מקומי קטן לתמונות (כמו poster של וידאו) — לא חוסם את פתיחת הפריוויו.
 * כשמוכן, מעדכן את selectedMedia כדי שהמודאל/בועה יציגו thumb מיידי.
 */
function attachLocalImageThumbs(
  files: MediaFile[],
  setMedia: React.Dispatch<React.SetStateAction<MediaFile[]>>,
): void {
  const needsThumb = files.filter((f) => f.type === 'image' && !f.thumbnail_url);
  if (needsThumb.length === 0) return;

  void Promise.all(
    needsThumb.map(async (f) => {
      const thumb = await chatMediaService.createLocalImageThumbnail(f.uri);
      return thumb ? { id: f.id, thumb } : null;
    }),
  )
    .then((results) => {
      const byId = new Map<string, string>();
      for (const r of results) {
        if (r) byId.set(r.id, r.thumb);
      }
      if (byId.size === 0) return;
      setMedia((prev) =>
        prev.map((f) => (byId.has(f.id) ? { ...f, thumbnail_url: byId.get(f.id) } : f)),
      );
      warmImageCache([...byId.values()]);
    })
    .catch(() => {
      /* best effort */
    });
}

/** פריים מקומי לסרטונים — בלי זה הבועה נשארת שחורה עד שהשרת/runtime מסיימים */
function attachLocalVideoThumbs(
  files: MediaFile[],
  setMedia: React.Dispatch<React.SetStateAction<MediaFile[]>>,
): void {
  const needsThumb = files.filter((f) => f.type === 'video' && !f.thumbnail_url);
  if (needsThumb.length === 0) return;

  void Promise.all(
    needsThumb.map(async (f) => {
      const thumb = await chatMediaService.createLocalVideoThumbnail(f.uri);
      return thumb ? { id: f.id, thumb } : null;
    }),
  )
    .then((results) => {
      const byId = new Map<string, string>();
      for (const r of results) {
        if (r) byId.set(r.id, r.thumb);
      }
      if (byId.size === 0) return;
      setMedia((prev) =>
        prev.map((f) => (byId.has(f.id) ? { ...f, thumbnail_url: byId.get(f.id) } : f)),
      );
      warmImageCache([...byId.values()]);
    })
    .catch(() => {
      /* best effort */
    });
}

interface ChatInputProps {
  groupId: string;
  /** שם הקבוצה — צ׳יפ «נשלח אל» בפריוויו המדיה */
  groupName?: string;
  onSendMessage: (content: string, mediaUrl?: string, mediaType?: ChatMessageType, metadata?: { waveformData?: number[];[key: string]: any }) => Promise<void>;
  onTyping?: (isTyping: boolean) => void;
  replyTo?: {
    id: string;
    senderName: string;
    content: string;
    messageType?: string;
    mediaUrl?: string;
  };
  onCancelReply?: () => void;
  /** Editing one of my messages in the composer (WhatsApp-style) — the field holds its text, send = save */
  editing?: { id: string; content: string } | null;
  onEditSubmit?: (id: string, text: string) => Promise<boolean>;
  onCancelEdit?: () => void;
  disabled?: boolean;
}

function ChatInputImpl({
  groupId,
  groupName,
  onSendMessage,
  onTyping,
  replyTo,
  onCancelReply,
  editing = null,
  onEditSubmit,
  onCancelEdit,
  disabled = false,
}: ChatInputProps) {
  const DesignTokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const { addOptimisticMediaMessage, updateOptimisticMessage } = useChatActions();
  // The quoted message on the bubble shown while sending — without it a reply sent as voice / media
  // appeared as a plain bubble and jumped into a reply bubble when the server's copy arrived
  const replyToRef = useRef(replyTo);
  replyToRef.current = replyTo;
  const optimisticReplyFields = useCallback((): Partial<ChatMessage> => {
    const r = replyToRef.current;
    if (!r?.id) return {};
    return {
      reply_to_message_id: r.id,
      reply_to: {
        message_id: r.id,
        content: r.content,
        message_type: (r.messageType as ChatMessageType) ?? ChatMessageType.TEXT,
        media_url: r.mediaUrl,
        sender_id: '',
        sender_name: r.senderName,
      },
    } as Partial<ChatMessage>;
  }, []);
  const { user } = useAuth();
  // community-terms acceptance into memory before the first send (no wait on the tap)
  useEffect(() => {
    void warmUgcAcceptance(user?.id);
  }, [user?.id]);

  /** על עיגול ירוק: כהה (לא לבן) — בבהיר inverse הוא לבן */
  const micOnGreenColor = isDarkMode
    ? DesignTokens.colors.text.inverse
    : DesignTokens.colors.text.primary;

  const inputBottomPadding = chatInputBottomPadding(
    Math.max(DesignTokens.spacing.sm, 6),
  );

  const styles = useMemo(() => {
    return createStyles(DesignTokens, inputBottomPadding);
  }, [DesignTokens, inputBottomPadding]);

  // Per-group draft autosave: text typed but not sent survives screen exits,
  // app background, and process death. The hook restores any saved draft
  // when the user re-enters the same chat.
  const { draft, setDraft, clearDraft, isDraftHydrated } = useChatDraft(groupId);
  const text = draft;
  const setText = setDraft;

  const [isRecording, setIsRecording] = useState(false);

  // Throttled typing broadcaster: first keystroke fires immediately, then at
  // most once every 1.5s. Idle → fires `false` once after 2s of inactivity.
  const { reportKeystroke: reportTypingKeystroke, flushStop: stopTyping } =
    useTypingBroadcast(onTyping);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0); // רמת קול אמיתית
  const [waveformSamples, setWaveformSamples] = useState<number[]>([]); // שמירת ה-waveform data
  const [isUploading, setIsUploading] = useState(false);
  const [recordedAudioUri, setRecordedAudioUri] = useState<string | null>(null);

  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewPosition, setPreviewPositionRaw] = useState(0);
  // מוצג בשניות שלמות — עדכון state רק כשהשנייה משתנה (לא כל 80ms: render של כל ה-input ריצד)
  const setPreviewPosition = useCallback((ms: number) => {
    setPreviewPositionRaw((prev) => (Math.floor(prev / 1000) === Math.floor(ms / 1000) ? prev : ms));
  }, []);
  const [previewDuration, setPreviewDuration] = useState(0);

  // Media Preview State
  const [showMediaPreview, setShowMediaPreview] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<MediaFile[]>([]);
  const [mediaPickerVisible, setMediaPickerVisible] = useState(false);
  const [attachCameraOpen, setAttachCameraOpen] = useState(false);
  const [pollCreationVisible, setPollCreationVisible] = useState(false);
  const [entityPickerVisible, setEntityPickerVisible] = useState(false);
  const [pendingEntity, setPendingEntity] = useState<ShareableAttachment | null>(null);
  const [mentionSheetOpen, setMentionSheetOpen] = useState(false);
  const [communityMentions, setCommunityMentions] = useState<CommunityMention[]>([]);


  const textInputRef = useRef<TextInputInstance>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const recordingRef = useRef<AudioRecordingHandle | null>(null);
  const soundRef = useRef<AudioSoundHandle | null>(null);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const waveformIntervalRef = useRef<NodeJS.Timeout | null>(null);
  // ערכי metering חיים בלי לגרום ל-re-render של ChatInput (חוסך עומס JS thread)
  const audioLevelRef = useRef(0);
  const waveformSamplesRef = useRef<number[]>([]);
  // מדידת משך אמיתית מבוססת timestamp (לא תלויה בדיוק ה-interval)
  const recordingStartRef = useRef(0);
  const recordingAccumMsRef = useRef(0);
  /** false בהשהיה — טיק מאוחר של האינטרוול לא מקדם את השעון */
  const recordingClockActiveRef = useRef(false);
  const recordingClockGenRef = useRef(0);
  const previewPositionInterval = useRef<NodeJS.Timeout | null>(null);
  const recordingDotOpacity = useRef(new Animated.Value(1)).current;
  const timelineProgress = useSharedValue(0);
  const previewPlayingSV = useSharedValue(0);
  /** מיקום הפריוויו האחרון שדווח (0–1) — ה-playhead מתקרב אליו ברכות */
  const previewTargetSV = useSharedValue(0);
  const previewBufferingSV = useSharedValue(0);
  const previewAnchorSV = useSharedValue(0);
  const previewSeenSV = useSharedValue(-1);
  const previewActiveSV = useSharedValue(0);
  /** cursor clock base (progress at the last re-anchor) */
  const previewBaseSV = useSharedValue(0);
  /** 1 from the tap until the preview really plays — the cursor already runs (no stall while it loads) */
  const previewOptimisticSV = useSharedValue(0);
  const previewScrubbingSV = useSharedValue(0);
  const previewDurationSV = useSharedValue(0);
  const isPreviewScrubbingRef = useRef(false);
  const wasPreviewPlayingBeforeScrubRef = useRef(false);
  const stopPreviewExternallyRef = useRef<() => Promise<void>>(async () => {});
  const sendBtnScale = useRef(new Animated.Value(1)).current;
  const attachmentIconRotate = useRef(new Animated.Value(0)).current;
  const isStartingRecordingRef = useRef<boolean>(false);
  const pulseAnimationRef = useRef<Animated.CompositeAnimation | null>(null);

  const [isLocked, setIsLocked] = useState(false);
  const isLockedRef = useRef(false);

  // Callback refs (מונעים closures ישנים ב-handlers)
  const cancelRecordingRef = useRef<() => void>(() => {});
  const stopRecordingRef = useRef<() => void>(() => {});
  const isRecordingRef = useRef(false);
  const isPausedRef = useRef(false);
  const disabledRef = useRef(disabled);
  const isUploadingRef = useRef(false);

  // ⚡ וידאו מתחיל לעלות כבר בפריוויו (בזמן כתיבת הכיתוב) — בשליחה ממשיכים מאותה העלאה
  type PreUpload = {
    promise: Promise<Awaited<ReturnType<typeof chatMediaService.uploadVideo>>>;
    progress: number;
    listener?: (progress: number) => void;
  };
  const preUploadsRef = useRef(new Map<string, PreUpload>());
  const startPreUpload = useCallback(
    (uri: string) => {
      if (!uri || uri.startsWith('ph://') || preUploadsRef.current.has(uri)) return;
      const entry: PreUpload = { promise: null as never, progress: 0 };
      entry.promise = chatMediaService.uploadVideo(uri, groupId, (p) => {
        entry.progress = p.progress;
        entry.listener?.(p.progress);
      });
      preUploadsRef.current.set(uri, entry);
    },
    [groupId],
  );
  /** העלאות שלא נשלחו (ביטול / הסרה מהבחירה) — מוחקים את הקובץ שכבר עלה */
  const discardPreUploads = useCallback(() => {
    for (const entry of preUploadsRef.current.values()) {
      void entry.promise
        .then((res) => {
          if (res?.url) void chatMediaService.deleteMedia(res.url, groupId);
        })
        .catch(() => undefined);
    }
    preUploadsRef.current.clear();
  }, [groupId]);
  const sendInFlightRef = useRef(false);
  const keepComposerFocusRef = useRef(false);
  const keepComposerFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textRef = useRef(text);

  const armKeepComposerFocus = useCallback(() => {
    keepComposerFocusRef.current = true;
    if (keepComposerFocusTimerRef.current) {
      clearTimeout(keepComposerFocusTimerRef.current);
    }
    keepComposerFocusTimerRef.current = setTimeout(() => {
      keepComposerFocusRef.current = false;
      keepComposerFocusTimerRef.current = null;
    }, 280);
  }, []);

  const focusComposerIfBlurred = useCallback(() => {
    const input = textInputRef.current;
    if (!input) return;
    if (typeof input.isFocused === 'function' && input.isFocused()) return;
    input.focus();
  }, []);

  /** פריוויו אחרי עצירת הקלטה — URI + peaks מוכנים, לפני שליחה */
  const isVoicePreview = isPaused && !!recordedAudioUri;
  /** הקלטה פעילה או מושהית (עדיין אפשר להמשיך) — לפני פריוויו */
  const isVoiceCapturing = isRecording || (isPaused && !recordedAudioUri);

  const MAX_RECORDING_DURATION = 60; // מקסימום 60 שניות

  // מעבר מיידי מיק↔שליחה לפי תוכן (בלי spring — נתקע לפעמים אחרי re-render / typing)
  const hasText = text.trim().length > 0 || !!pendingEntity;

  // ============================================
  // Cleanup typing status when unmounting
  // ============================================

  useEffect(() => {
    return () => {
      if (keepComposerFocusTimerRef.current) {
        clearTimeout(keepComposerFocusTimerRef.current);
        keepComposerFocusTimerRef.current = null;
      }
      // useTypingBroadcast already publishes onTyping(false) on unmount,
      // so we don't need to duplicate that here. Kept as a defence in depth
      // in case parents swap onTyping at runtime.
      stopTyping();
    };
  }, [stopTyping]);

  // prefetch recents ב-idle — פתיחת הצירוף היא cache-hit, בלי דיאלוג הרשאה
  useEffect(() => {
    const recents = scheduleMediaRecentsPrefetch('all');
    ImagePicker.getCameraPermissionsAsync().then(({ status }) => {
      if (status !== 'granted') ImagePicker.requestCameraPermissionsAsync().catch((error: unknown) => { logger.error('ChatInput', 'Camera permission request error', error); });
    });
    return () => recents.cancel();
  }, []);

  // ============================================
  // Auto-focus composer on reply
  // ============================================
  // כשמסמנים הודעה כ־reply target (swipe ימין / לונג-פרס → השב) המקלדת חייבת
  // לקפוץ מיד. בלי זה הבועה מסומנת אבל המשתמש צריך להקיש שוב על השדה.
  // מפעילים .focus() רק במעבר ל־id חדש כדי לא לגנוב פוקוס בכל re-render.
  // editing: the composer takes the message's text and focus; leaving edit clears it
  const editingId = editing?.id;
  useEffect(() => {
    if (!editingId) return;
    const t = editing?.content ?? '';
    textRef.current = t;
    setText(t);
    requestAnimationFrame(() => textInputRef.current?.focus());
  }, [editingId]); // eslint-disable-line react-hooks/exhaustive-deps

  const prevReplyIdRef = useRef<string | undefined>(replyTo?.id);
  useEffect(() => {
    const prevId = prevReplyIdRef.current;
    const nextId = replyTo?.id;
    prevReplyIdRef.current = nextId;

    if (!nextId || prevId === nextId) return;

    const focusInput = () => {
      const input = textInputRef.current;
      if (!input) return;
      const alreadyFocused = typeof input.isFocused === 'function' && input.isFocused();
      if (!alreadyFocused) {
        input.focus();
      }
      // הצבת סמן בסוף הטיוטה הקיימת כדי שהמשתמש ימשיך להקליד ברצף
      const len = textRef.current?.length ?? 0;
      if (len > 0) {
        try {
          input.setNativeProps({ selection: { start: len, end: len } });
        } catch {
          /* noop — setNativeProps עלול לזרוק בקונפיגורציות מסוימות באנדרואיד */
        }
      }
    };

    // אם הקומפוזר כבר מפוקס — לא לקרוא focus() מחדש (מאתחל IME = הבהוב).
    // דחיה קלה רק כשצריך לפתוח מקלדת אחרי סגירת BottomSheet / ContextMenu.
    const alreadyOpen =
      typeof textInputRef.current?.isFocused === 'function' &&
      textInputRef.current.isFocused();
    if (alreadyOpen) {
      focusInput();
      return;
    }

    const raf = requestAnimationFrame(focusInput);
    const timer = setTimeout(focusInput, 80);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [replyTo?.id]);

  // ============================================
  // Handle Text Change
  // ============================================

  const handleTextChange = (newText: string) => {
    const prevText = textRef.current;
    textRef.current = newText;
    setText(newText);
    // a tag that no longer matches exactly (a char deleted / typed into it) stops being a mention — just text
    setCommunityMentions((prev) => {
      const kept = prev.filter((m) => mentionTagPresent(newText, mentionTagOf(m.displayName)));
      return kept.length === prev.length ? prev : kept;
    });

    // הקלדת `@` (תחילת מילה) → MentionPickerSheet
    if (
      communityMentions.length < MAX_CHAT_MENTIONS &&
      !mentionSheetOpen &&
      didTypeAtMentionTrigger(prevText, newText)
    ) {
      Keyboard.dismiss();
      setMentionSheetOpen(true);
    }

    // Throttled typing-indicator broadcast (≤ 1Hz to the realtime channel).
    reportTypingKeystroke(newText);
  };

  const addCommunityMention = useCallback(
    (mention: CommunityMention) => {
      setCommunityMentions((prev) => {
        if (prev.some((m) => m.userId === mention.userId)) return prev;
        if (prev.length >= MAX_CHAT_MENTIONS) return prev;
        return [...prev, mention];
      });
      // setText → useChatDraft.setDraft — חייב מחרוזת בלבד (לא React updater),
      // אחרת AsyncStorage מקבל function ו־TurboModule יכול לעשות abort ב־Expo Go.
      const next = replaceOrAppendMentionTag(
        textRef.current,
        mentionTagOf(mention.displayName)
      );
      textRef.current = next;
      setText(next);
      setMentionSheetOpen(false);
      requestAnimationFrame(() => textInputRef.current?.focus());
    },
    [setText]
  );

  // only tags still whole in the text count (the text is the truth)
  const buildMentionsPayload = useCallback((): CommunityMention[] => {
    const current = textRef.current;
    return communityMentions
      .filter((m) => mentionTagPresent(current, mentionTagOf(m.displayName)))
      .slice(0, MAX_CHAT_MENTIONS);
  }, [communityMentions]);

  const clearComposerMentions = useCallback(() => {
    setCommunityMentions([]);
  }, []);

  // ============================================
  // Send Text Message
  // ============================================

  const handleSend = async () => {
    if (sendInFlightRef.current) return;
    // community terms: already accepted (in memory, warmed on open) → no await at all, the tap sends at once
    if (!isUgcAccepted(user?.id)) {
      // claim the send before anything async — two calls in the same tap used to slip past the guard together
      sendInFlightRef.current = true;
      const accepted = await ensureUgcTermsAccepted(user?.id).catch(() => false);
      sendInFlightRef.current = false;
      if (!accepted) return;
    }
    if (editing?.id && onEditSubmit) {
      const next = text.trim();
      if (!next) return;
      sendInFlightRef.current = true;
      const ok = await onEditSubmit(editing.id, next).catch(() => false);
      sendInFlightRef.current = false;
      if (ok) {
        void HapticFeedback.impactLight();
        textRef.current = '';
        setText('');
      }
      return;
    }
    track('message_sent');
    void HapticFeedback.impactLight();
    const messageText = text.trim();
    armKeepComposerFocus();

    // Multiverse entity (+ optional caption)
    if (pendingEntity && !disabled && user?.id) {
      sendInFlightRef.current = true;
      const caption = messageText;
      const attachment = pendingEntity;
      const mentionsPayload = buildMentionsPayload();
      const mentionedUserIds = mentionsPayload.map((m) => m.userId);
      clearDraft();
      clearComposerMentions();
      stopTyping();
      setPendingEntity(null);

      const content = serializeEntityMessageContent(attachment, caption || undefined);
      const tempId = makeLocalId();
      const clientMessageId = makeClientMessageId();
      const optimisticMessage: ChatMessage = {
        ...optimisticReplyFields(),
        id: tempId,
        local_id: tempId,
        client_message_id: clientMessageId,
        group_id: groupId,
        sender_id: user.id,
        content,
        message_type: ChatMessageType.ENTITY,
        is_forwarded: false,
        mentioned_users: mentionedUserIds,
        mentions: mentionsPayload,
        is_edited: false,
        is_deleted: false,
        deleted_for_everyone: false,
        is_silent: false,
        is_system_message: false,
        is_sending: true,
        created_at: new Date().toISOString(),
        reactions_count: 0,
        read_by_count: 0,
        sender: {
          id: user.id,
          display_name: (user as any)?.display_name || i18n.t('auto.components__chat__ChatInput.s1'),
          profile_picture: (user as any)?.profile_picture,
          is_online: true,
        },
      };
      addOptimisticMediaMessage(optimisticMessage);
      void onSendMessage(content, undefined, ChatMessageType.ENTITY, {
        existing_optimistic_id: tempId,
        client_message_id: clientMessageId,
        mentioned_users: mentionedUserIds,
        mentions: mentionsPayload,
      }).catch((e: any) => {
        updateOptimisticMessage(tempId, { is_sending: false, send_failed: true } as any);
        legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), e?.message || i18n.t('auto.components__chat__ChatInput.s3'));
      });
      sendInFlightRef.current = false;
      return;
    }

    if (!messageText || disabled) {
      return;
    }

    // Extract mentions before clearing
    const mentionsPayload = buildMentionsPayload();
    const mentionedUserIds = mentionsPayload.map((m) => m.userId);

    const textToSend = messageText;
    sendInFlightRef.current = true;
    // Clear local draft state AND persisted AsyncStorage draft. We do this
    // BEFORE awaiting the send: optimistic UI means the bubble shows up
    // instantly, and the user expects the input to clear instantly too.
    clearDraft();
    clearComposerMentions();
    stopTyping();

    try {
      // Send message with mentions
      onSendMessage(textToSend, undefined, undefined, {
        mentioned_users: mentionedUserIds,
        mentions: mentionsPayload,
      }).catch((error) => {
        const errorMessage = error instanceof Error ? error.message : String(error);
        legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), errorMessage || i18n.t('auto.components__chat__ChatInput.s4'));
        // Restore draft on send error so the user can edit and retry. This
        // also re-persists it via useChatDraft's debounce.
        setText(textToSend);
      });

      // WhatsApp: לא סוגרים מקלדת בשליחה. persist taps מונע blur; onBlur
      // הוא רק רשת ביטחון בלי focus() מושהה שגורם לסגירה-ואז-פתיחה.
      sendInFlightRef.current = false;
    } catch (error) {
      sendInFlightRef.current = false;
      const errorMessage = error instanceof Error ? error.message : String(error);
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), errorMessage || i18n.t('auto.components__chat__ChatInput.s4'));
      setText(textToSend);
    }
  };

  // ============================================
  // Send Media with Caption
  // ============================================

  /**
   * «שלח גם ל…» מהפריוויו: אחרי שהמדיה עלתה — אותה הודעה (אותו קובץ בשרת) לכל קבוצה נוספת.
   * הודעה רגילה (לא «הועבר»), בלי העלאה חוזרת.
   */
  const sendCopiesToGroups = (
    groupIds: string[],
    content: string,
    mediaUrl: string,
    messageType: ChatMessageType,
    metadata: Record<string, any>,
  ) => {
    if (!user || groupIds.length === 0) return;
    for (const gid of groupIds) {
      void sendChatMessage(
        {
          group_id: gid,
          content,
          message_type: messageType,
          media_url: mediaUrl,
          media_thumbnail_url: metadata.media_thumbnail_url,
          media_size: metadata.media_size,
          media_duration: metadata.media_duration,
          media_width: metadata.media_width,
          media_height: metadata.media_height,
          media_file_name: metadata.media_file_name,
          client_message_id: makeClientMessageId(),
          metadata,
        },
        user.id,
      )
        .then(({ error }) => {
          if (error) logger.warn('ChatInput', `send copy to ${gid} failed`, error);
        })
        .catch((e) => logger.warn('ChatInput', `send copy to ${gid} threw`, e));
    }
  };

  const previewMounted = useDelayedUnmount(showMediaPreview);
  // המדיה האחרונה — לרינדור בזמן אנימציית הסגירה (selectedMedia מתרוקן מיד בשליחה)
  const lastPreviewMediaRef = useRef<MediaFile[]>([]);
  if (selectedMedia.length > 0) lastPreviewMediaRef.current = selectedMedia;

  const handleSendMedia = async (
    mediaFiles: MediaFile[],
    captions: Record<string, string>,
    extraGroupIds: string[] = [],
  ) => {
    if (mediaFiles.length === 0 || !user) {
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s5'));
      return;
    }
    // כללי הקהילה גם לפני תמונה / וידאו ראשונים (Apple 1.2)
    if (!isUgcAccepted(user?.id) && !(await ensureUgcTermsAccepted(user?.id))) return;

    const MAX_SIZE: Record<string, number> = {
      image: 10 * 1024 * 1024,
      // עם דחיסה נייטיב — המקור יכול להיות גדול; המגבלה (100MB) נבדקת על הקובץ הדחוס ב-uploadVideo
      video: isVideoCompressionAvailable() ? 1024 * 1024 * 1024 : 100 * 1024 * 1024,
      audio: 50 * 1024 * 1024,
      document: 50 * 1024 * 1024,
    };

    for (const file of mediaFiles) {
      const limit = MAX_SIZE[file.type] ?? 50 * 1024 * 1024;
      if (file.size && file.size > limit) {
        legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s6', { v0: file.name || '', v1: Math.round(limit / 1024 / 1024) }));
        return;
      }
    }

    setShowMediaPreview(false);
    setSelectedMedia([]);

    // העלאות מוקדמות של הקבצים שנשלחים — לוקחים אותן; השאר (הוסרו מהבחירה) נמחקים
    const preUploads = new Map<string, PreUpload>();
    for (const f of mediaFiles) {
      const entry = preUploadsRef.current.get(f.uri);
      if (entry) {
        preUploads.set(f.uri, entry);
        preUploadsRef.current.delete(f.uri);
      }
    }
    discardPreUploads();
    const uploadVideoOrResume = (
      uri: string,
      onProgress: (p: { progress: number }) => void,
    ): ReturnType<typeof chatMediaService.uploadVideo> => {
      const entry = preUploads.get(uri);
      if (!entry) return chatMediaService.uploadVideo(uri, groupId, onProgress);
      entry.listener = (p) => onProgress({ progress: p });
      if (entry.progress > 0) onProgress({ progress: entry.progress });
      return entry.promise;
    };

    const tempId = makeLocalId();
    const clientMessageId = makeClientMessageId();

    // Get first caption (used for all media in group)
    const firstCaption = Object.values(captions).find(c => c.trim()) || '';

    // Single media - send as IMAGE/VIDEO
    if (mediaFiles.length === 1) {
      const mediaFile = mediaFiles[0];

      let messageType: ChatMessageType;
      switch (mediaFile.type) {
        case 'image': messageType = ChatMessageType.IMAGE; break;
        case 'video': messageType = ChatMessageType.VIDEO; break;
        case 'audio': messageType = ChatMessageType.AUDIO; break;
        default: messageType = ChatMessageType.IMAGE;
      }

      const optimisticMessage: ChatMessage = {

        ...optimisticReplyFields(),
        id: tempId,
        local_id: tempId,
        client_message_id: clientMessageId,
        group_id: groupId,
        sender_id: user.id,
        content: firstCaption.trim(),
        message_type: messageType,
        media_url: undefined,
        local_media_uri: mediaFile.uri,
        // ⚡ thumb מקומי לבועה מיידית (כמו וידאו) — בלי decode של הקובץ המלא
        media_thumbnail_url: mediaFile.thumbnail_url,
        media_width: mediaFile.width,
        media_height: mediaFile.height,
        media_duration:
          mediaFile.type === 'video' && mediaFile.duration && mediaFile.duration > 0
            ? mediaFile.duration
            : undefined,
        is_uploading: true,
        upload_progress: 0,
        is_sending: true,
        is_forwarded: false,
        mentioned_users: [],
        is_edited: false,
        is_deleted: false,
        deleted_for_everyone: false,
        is_silent: false,
        is_system_message: false,
        created_at: new Date().toISOString(),
        reactions_count: 0,
        read_by_count: 0,
        sender: {
          id: user.id,
          display_name: user?.display_name || i18n.t('auto.components__chat__ChatInput.s1'),
          profile_picture: user?.profile_picture,
          is_online: true,
        },
      };

      addOptimisticMediaMessage(optimisticMessage);

      // אם ה-thumb עוד לא מוכן (שליחה מיידית) — יצירה ברקע ועדכון הבועה
      if (mediaFile.type === 'image' && !mediaFile.thumbnail_url) {
        void chatMediaService.createLocalImageThumbnail(mediaFile.uri).then((thumb) => {
          if (thumb) updateOptimisticMessage(tempId, { media_thumbnail_url: thumb });
        });
      }
      if (mediaFile.type === 'video' && !mediaFile.thumbnail_url) {
        void chatMediaService.createLocalVideoThumbnail(mediaFile.uri).then((thumb) => {
          if (thumb) updateOptimisticMessage(tempId, { media_thumbnail_url: thumb });
        });
      }

      setIsUploading(true);
      (async () => {
        try {
          const onProgress = (progress: { progress: number }) => {
            updateOptimisticMessage(tempId, { upload_progress: progress.progress });
          };

          let uploadResult: { url: string | null; error: any; thumbnail_url?: string | null };
          if (mediaFile.type === 'image') {
            uploadResult = await chatMediaService.uploadImage(mediaFile.uri, groupId, onProgress, {
              localThumbnailUri: mediaFile.thumbnail_url,
              hd: mediaFile.hd,
            });
          } else if (mediaFile.type === 'video') {
            uploadResult = await uploadVideoOrResume(mediaFile.uri, onProgress);
          } else {
            uploadResult = await chatMediaService.uploadImage(mediaFile.uri, groupId, onProgress, {
              localThumbnailUri: mediaFile.thumbnail_url,
            });
          }

          if (uploadResult.error || !uploadResult.url) {
            updateOptimisticMessage(tempId, {
              is_uploading: false,
              is_sending: false,
              send_error: uploadResult.error?.message || i18n.t('auto.components__chat__ChatInput.s7')
            });
            return;
          }

          // משאירים media_thumbnail_url מקומי (אם יש) לבועה מיידית עד שהודעה אמיתית מגיעה
          // The bubble keeps the local file after the swap to the server copy — no white flash
          rememberLocalMedia(uploadResult.url, mediaFile.uri);
          updateOptimisticMessage(tempId, {
            media_url: uploadResult.url,
            is_uploading: false,
            local_media_uri: undefined,
          });

          const metadata: Record<string, any> = {
            existing_optimistic_id: tempId,
            client_message_id: clientMessageId,
          };
          if ('thumbnail_url' in uploadResult && uploadResult.thumbnail_url) {
            metadata.media_thumbnail_url = uploadResult.thumbnail_url;
          }
          if (mediaFile.type === 'video' && mediaFile.duration && mediaFile.duration > 0) {
            metadata.media_duration = mediaFile.duration;
          }
          // מידות — הבועה מוצגת ביחס האמיתי (גרף 16:9 לא נחתך לריבוע).
          // תמונה: המידות/גודל של הקובץ שעלה בפועל (אחרי הקטנה ל-2048px), אחרת של הבחירה
          const uploaded = uploadResult as { width?: number; height?: number; size?: number };
          if (mediaFile.type === 'image' && uploaded.width && uploaded.height) {
            metadata.media_width = uploaded.width;
            metadata.media_height = uploaded.height;
          } else if (mediaFile.width && mediaFile.height) {
            metadata.media_width = mediaFile.width;
            metadata.media_height = mediaFile.height;
          }
          if (uploaded.size && uploaded.size > 0) metadata.media_size = uploaded.size;

          await onSendMessage(firstCaption.trim(), uploadResult.url, messageType, metadata);
          sendCopiesToGroups(extraGroupIds, firstCaption.trim(), uploadResult.url, messageType, metadata);

        } catch (error: any) {
          updateOptimisticMessage(tempId, {
            is_uploading: false,
            is_sending: false,
            send_error: error?.message || i18n.t('auto.components__chat__ChatInput.s7')
          });
        } finally {
          setIsUploading(false);
        }
      })();
      return;
    }

    // Multiple media - send each as a separate message (like WhatsApp)
    // This avoids the MEDIA_GROUP type that's not in the database constraint

    // אלבום — כל ההודעות חולקות media_group_id ומוצגות כגריד אחד
    const mediaGroupId = makeClientMessageId(); // UUID v4

    // Create optimistic messages for each media file
    const optimisticIds: string[] = [];
    const optimisticClientIds: string[] = [];

    for (let i = 0; i < mediaFiles.length; i++) {
      const mediaFile = mediaFiles[i];
      const itemTempId = makeLocalId();
      const itemClientId = makeClientMessageId();
      optimisticIds.push(itemTempId);
      optimisticClientIds.push(itemClientId);

      let messageType: ChatMessageType;
      switch (mediaFile.type) {
        case 'image': messageType = ChatMessageType.IMAGE; break;
        case 'video': messageType = ChatMessageType.VIDEO; break;
        case 'audio': messageType = ChatMessageType.AUDIO; break;
        default: messageType = ChatMessageType.IMAGE;
      }

      const optimisticMessage: ChatMessage = {

        ...optimisticReplyFields(),
        id: itemTempId,
        local_id: itemTempId,
        client_message_id: itemClientId,
        group_id: groupId,
        sender_id: user.id,
        content: i === 0 ? firstCaption.trim() : '', // Only first message gets caption
        message_type: messageType,
        media_group_id: mediaGroupId,
        media_url: undefined,
        local_media_uri: mediaFile.uri,
        media_thumbnail_url: mediaFile.thumbnail_url,
        media_width: mediaFile.width,
        media_height: mediaFile.height,
        media_duration:
          mediaFile.type === 'video' && mediaFile.duration && mediaFile.duration > 0
            ? mediaFile.duration
            : undefined,
        is_uploading: true,
        upload_progress: 0,
        is_sending: true,
        is_forwarded: false,
        mentioned_users: [],
        is_edited: false,
        is_deleted: false,
        deleted_for_everyone: false,
        is_silent: false,
        is_system_message: false,
        created_at: new Date(Date.now() + i).toISOString(), // Slight offset to maintain order
        reactions_count: 0,
        read_by_count: 0,
        sender: {
          id: user.id,
          display_name: user?.display_name || i18n.t('auto.components__chat__ChatInput.s1'),
          profile_picture: user?.profile_picture,
          is_online: true,
        },
      };

      addOptimisticMediaMessage(optimisticMessage);

      if (mediaFile.type === 'image' && !mediaFile.thumbnail_url) {
        void chatMediaService.createLocalImageThumbnail(mediaFile.uri).then((thumb) => {
          if (thumb) updateOptimisticMessage(itemTempId, { media_thumbnail_url: thumb });
        });
      }
      if (mediaFile.type === 'video' && !mediaFile.thumbnail_url) {
        void chatMediaService.createLocalVideoThumbnail(mediaFile.uri).then((thumb) => {
          if (thumb) updateOptimisticMessage(itemTempId, { media_thumbnail_url: thumb });
        });
      }
    }

    setIsUploading(true);
    (async () => {
      const uploadPromises = mediaFiles.map(async (mediaFile, index) => {
        const itemTempId = optimisticIds[index];

        try {
          const onProgress = (progress: { progress: number }) => {
            updateOptimisticMessage(itemTempId, { upload_progress: progress.progress });
          };

          let uploadResult: { url: string | null; error: any; thumbnail_url?: string | null;[key: string]: any };
          if (mediaFile.type === 'image') {
            uploadResult = await chatMediaService.uploadImage(mediaFile.uri, groupId, onProgress, {
              localThumbnailUri: mediaFile.thumbnail_url,
              hd: mediaFile.hd,
            });
          } else if (mediaFile.type === 'video') {
            uploadResult = await uploadVideoOrResume(mediaFile.uri, onProgress);
          } else {
            uploadResult = await chatMediaService.uploadImage(mediaFile.uri, groupId, onProgress, {
              localThumbnailUri: mediaFile.thumbnail_url,
            });
          }

          if (uploadResult.error || !uploadResult.url) {
            updateOptimisticMessage(itemTempId, {
              is_uploading: false,
              is_sending: false,
              send_error: uploadResult.error?.message || i18n.t('auto.components__chat__ChatInput.s7')
            });
            return null;
          }

          // עדכון במקום הסרה – מונע flicker; שומרים thumb מקומי לבועה
          rememberLocalMedia(uploadResult.url, mediaFile.uri);
          updateOptimisticMessage(itemTempId, {
            media_url: uploadResult.url,
            is_uploading: false,
            local_media_uri: undefined,
          });

          let messageType: ChatMessageType;
          switch (mediaFile.type) {
            case 'image': messageType = ChatMessageType.IMAGE; break;
            case 'video': messageType = ChatMessageType.VIDEO; break;
            case 'audio': messageType = ChatMessageType.AUDIO; break;
            default: messageType = ChatMessageType.IMAGE;
          }

          const metadata: Record<string, any> = {
            existing_optimistic_id: itemTempId,
            client_message_id: optimisticClientIds[index],
            media_group_id: mediaGroupId,
            // תמונה: מידות הקובץ שעלה בפועל (אחרי הקטנה), אחרת של הבחירה
            ...(mediaFile.type === 'image' && uploadResult.width && uploadResult.height
              ? { media_width: uploadResult.width, media_height: uploadResult.height }
              : mediaFile.width && mediaFile.height
                ? { media_width: mediaFile.width, media_height: mediaFile.height }
                : {}),
            ...(uploadResult.size > 0 ? { media_size: uploadResult.size } : {}),
          };
          if ('thumbnail_url' in uploadResult && uploadResult.thumbnail_url) {
            metadata.media_thumbnail_url = uploadResult.thumbnail_url;
          }
          if (mediaFile.type === 'video' && mediaFile.duration && mediaFile.duration > 0) {
            metadata.media_duration = mediaFile.duration;
          }

          await onSendMessage(
            index === 0 ? firstCaption.trim() : '', // Only first message gets caption
            uploadResult.url,
            messageType,
            metadata
          );
          sendCopiesToGroups(
            extraGroupIds,
            index === 0 ? firstCaption.trim() : '',
            uploadResult.url,
            messageType,
            metadata,
          );

          return uploadResult.url;

        } catch (error: any) {
          updateOptimisticMessage(itemTempId, {
            is_uploading: false,
            is_sending: false,
            send_error: error?.message || i18n.t('auto.components__chat__ChatInput.s7')
          });
          return null;
        }
      });

      await Promise.all(uploadPromises);
      setIsUploading(false);
    })();
  };

  useEffect(() => {
    if (!showMediaPreview) return;
    for (const f of selectedMedia) {
      if (f.type === 'video' && f.uri) startPreUpload(f.uri);
    }
  }, [showMediaPreview, selectedMedia, startPreUpload]);

  const applyPickedMedia = useCallback((items: PickedRecentMedia[], fromLibrary = true) => {
    if (items.length === 0) return;
    const mediaFiles: MediaFile[] = items.map((item, index) => ({
      id: item.id || `${Date.now()}_${index}`,
      uri: item.uri,
      type: item.type,
      name: item.name,
      width: item.width,
      height: item.height,
      duration: item.duration,
      thumbnail_url: item.thumbnailUri,
    }));
    setSelectedMedia(mediaFiles);
    setShowMediaPreview(true);
    warmImageCache(mediaFiles.map((file) => file.thumbnail_url || file.uri));
    attachLocalImageThumbs(mediaFiles, setSelectedMedia);
    attachLocalVideoThumbs(mediaFiles, setSelectedMedia);
    if (!fromLibrary) return;
    void resolvePickedMedia(items).then((resolved) => {
      const changed: MediaFile[] = [];
      setSelectedMedia((prev) =>
        prev.map((file) => {
          const next = resolved.find((item) => item.id === file.id);
          if (!next || next.uri === file.uri) return file;
          const updated = { ...file, uri: next.uri };
          // וידאו: תמונה ממוזערת מ-ph:// נכשלת — יוצרים מהקובץ המקומי
          if (updated.type === 'video' && !updated.thumbnail_url && !next.uri.startsWith('ph://')) {
            changed.push(updated);
          }
          return updated;
        }),
      );
      if (changed.length) attachLocalVideoThumbs(changed, setSelectedMedia);
    });
  }, []);

  // «הדבק» של iOS/המקלדת עם תמונה בלוח → פריוויו (מודול נייטיב clipboard-paste).
  // בבילד ישן בלי המודול — צ'יפ «הדבק תמונה» מעל שורת הכתיבה
  useEffect(() => {
    const sub = addPasteImagesListener((items) => {
      if (!items.length || disabled || !textInputRef.current?.isFocused()) return;
      void HapticFeedback.selection();
      const stamp = Date.now();
      applyPickedMedia(
        items.map((item, index) => ({
          id: `clipboard-${stamp}-${index}`,
          uri: item.uri,
          thumbnailUri: item.uri,
          type: 'image' as const,
          name: `photo_${stamp}_${index}.jpg`,
          width: item.width,
          height: item.height,
        })),
        false,
      );
    });
    return () => sub?.remove();
  }, [applyPickedMedia, disabled]);
  const [shareTick, setShareTick] = useState(0);
  useEffect(() => subscribePendingShare(() => setShareTick((n) => n + 1)), []);
  useEffect(() => {
    if (!isDraftHydrated) return;
    const share = consumeShareForGroup(groupId);
    if (!share) return;
    if (share.text) {
      const current = textRef.current.trim();
      setText(current ? `${current}\n${share.text}` : share.text);
    }
    if (share.media.length > 0) {
      applyPickedMedia(share.media, false);
    }
    if (share.entity) {
      setPendingEntity(share.entity);
      // כמו בוואטסאפ: המקלדת נפתחת לכיתוב
      setTimeout(() => textInputRef.current?.focus(), 350);
    }
  }, [groupId, isDraftHydrated, shareTick, applyPickedMedia, setText]);

  const onAttachCameraCapture = useCallback(
    (result: { uri: string; width?: number; height?: number; mediaType?: 'image' | 'video'; durationMs?: number }) => {
      const isVideo = result.mediaType === 'video';
      const picked: PickedRecentMedia = {
        id: `camera-${Date.now()}`,
        uri: result.uri,
        thumbnailUri: result.uri,
        type: isVideo ? 'video' : 'image',
        name: isVideo ? `video_${Date.now()}.mp4` : `photo_${Date.now()}.jpg`,
        width: result.width,
        height: result.height,
        duration: result.durationMs != null ? result.durationMs / 1000 : undefined,
      };
      applyPickedMedia([picked]);
    },
    [applyPickedMedia],
  );

  // ============================================
  // Pick Image
  // ============================================

  const handlePickImage = async () => {
    try {
      // denied → the «Open Settings» dialog (iOS won't ask again by itself)
      if (!(await ensureGalleryAccess())) return;

      // ⚡ quality 0.8 = החזרה מהירה מהמערכת + תמונה יפה
      let result;
      try {
        result = await ImagePicker.launchImageLibraryAsync({
          // גלריה משיט הצירוף — תמונות וסרטונים יחד (אלבום משולב)
          mediaTypes: ['images', 'videos'],
          videoMaxDuration: 300,
          allowsMultipleSelection: true,
          selectionLimit: 10,
          quality: 0.8,
          exif: false,
        });
      } catch (launchError) {
        legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s10'));
        return;
      }

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const mediaFiles: MediaFile[] = result.assets.map((asset, index) => {
          const isVideo = asset.type === 'video';
          return {
            id: `${Date.now()}_${index}`,
            uri: asset.uri,
            type: isVideo ? ('video' as const) : ('image' as const),
            name: asset.fileName || (isVideo ? `video_${index + 1}.mp4` : `image_${index + 1}.jpg`),
            size: asset.fileSize,
            width: asset.width,
            height: asset.height,
            duration: isVideo && asset.duration ? asset.duration / 1000 : undefined,
          };
        });
        // ⚡ פריוויו מיידי — בלי לחכות ל-decode/thumb
        setSelectedMedia(mediaFiles);
        setShowMediaPreview(true);
        warmImageCache(mediaFiles.map((f) => f.uri));
        // ⚡ thumb מקומי ברקע (כמו poster לווידאו) — אז הפריוויו/בועה מרגישים מיידיים
        attachLocalImageThumbs(mediaFiles, setSelectedMedia);
        attachLocalVideoThumbs(mediaFiles, setSelectedMedia);
      }
    } catch (error) {
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s11'));
    }
  };

  // ============================================
  // Pick Document
  // ============================================

  const handlePickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        // חובה להעתיק: באנדרואיד בלי העתקה מתקבל content:// — getInfoAsync / readAsStringAsync נכשלים
        // וההודעה נשארת «שגיאה בשליחה» (QA 1.5). עם העתקה — file:// במטמון, כמו ב-MediaPicker.
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets[0] && user) {
        const asset = result.assets[0];
        const fileName = asset.name || 'document';
        const fileSize = asset.size || 0;
        const tempId = makeLocalId();
        const clientMessageId = makeClientMessageId();

        // Create optimistic message immediately
        const optimisticMessage: ChatMessage = {
          ...optimisticReplyFields(),
          id: tempId,
          local_id: tempId,
          client_message_id: clientMessageId,
          group_id: groupId,
          sender_id: user.id,
          content: '',
          message_type: ChatMessageType.DOCUMENT,
          media_url: undefined,
          local_media_uri: asset.uri,
          media_file_name: fileName,
          media_size: fileSize,
          is_uploading: true,
          upload_progress: 0,
          is_sending: true,
          is_forwarded: false,
          mentioned_users: [],
          is_edited: false,
          is_deleted: false,
          deleted_for_everyone: false,
          is_silent: false,
      is_system_message: false,
      created_at: new Date().toISOString(),
      reactions_count: 0,
      read_by_count: 0,
      metadata: { waveformData: undefined },
      sender: {
        id: user.id,
        display_name: user?.display_name || i18n.t('auto.components__chat__ChatInput.s1'),
        profile_picture: user?.profile_picture,
        is_online: true,
      },
    };

    // Add optimistic message immediately - user sees it right away!
    addOptimisticMediaMessage(optimisticMessage);

        setIsUploading(true);
        (async () => {
          try {
            const uploadResult = await chatMediaService.uploadDocument(
              asset.uri,
              fileName,
              groupId,
              (progress) => {
                updateOptimisticMessage(tempId, { upload_progress: progress.progress });
              }
            );

            if (uploadResult.error || !uploadResult.url) {
              updateOptimisticMessage(tempId, {
                is_uploading: false,
                is_sending: false,
                send_error: uploadResult.error?.message || i18n.t('auto.components__chat__ChatInput.s7')
              });
              return;
            }

            updateOptimisticMessage(tempId, { media_url: uploadResult.url, is_uploading: false, local_media_uri: undefined });

            await onSendMessage('', uploadResult.url, ChatMessageType.DOCUMENT, {
              existing_optimistic_id: tempId,
              client_message_id: clientMessageId,
              media_file_name: fileName,
              media_size: fileSize,
            });
          } catch (error: any) {
            updateOptimisticMessage(tempId, {
              is_uploading: false,
              is_sending: false,
              send_error: error?.message || i18n.t('auto.components__chat__ChatInput.s7')
            });
          } finally {
            setIsUploading(false);
          }
        })();
      }
    } catch (error) {
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s12'));
    }
  };

  // Create Poll
  // ============================================
  const handleCreatePoll = () => {
    runAfterSheetDismiss(() => setPollCreationVisible(true));
  };

  const handleOpenEntityPicker = () => {
    // MediaPickerSheet כבר קורא ל-runAfterSheetDismiss, אז פשוט פותחים ישירות
    setEntityPickerVisible(true);
  };

  const handlePollCreated = (_poll: any) => {
    // הסקר יוצג אוטומטית בצ'אט דרך PollService.createPollMessage
    setPollCreationVisible(false);
  };

  // Handle Audio from Media Picker
  // ============================================
  const handleStartAudioRecording = () => {
    runAfterSheetDismiss(() => {
      void startRecording({ openInLockedMode: true });
    });
  };

  // ============================================
  // Record Audio
  // ============================================

  /**
   * Metering חי כל ~32ms: raw לשמירה, envelope עם attack מיידי + decay מהיר ל־UI.
   * בלי smoothing משותף — כדי שהברים יקפצו ויפלו עם הקול (לא נתקעים בשיא).
   */
  const handleRecordingStatus = useCallback((status: AudioRecordingStatus) => {
    if (!status.isRecording || !recordingClockActiveRef.current) return;
    if (typeof status.durationMillis === 'number' && status.durationMillis >= 0) {
      // משך הדיבור מהרקורדר — לא כולל השהיה
      recordingAccumMsRef.current = status.durationMillis;
      recordingStartRef.current = Date.now();
      publishRecordingSeconds(status.durationMillis);
    }
    const metering = status.metering;
    if (typeof metering !== 'number') return;

    const raw = meteringDbToLevel(metering);
    // בלי החלקה כאן — הגל החי מחליק פעם אחת (החלקה כפולה «שיטחה» את התגובה)
    audioLevelRef.current = raw < 0.02 ? 0 : Math.min(1, raw);
    waveformSamplesRef.current.push(raw);
  }, []);

  const clearWaveformPolling = useCallback(() => {
    if (waveformIntervalRef.current) {
      clearInterval(waveformIntervalRef.current);
      waveformIntervalRef.current = null;
    }
  }, []);

  const clearRecordingClock = useCallback(() => {
    recordingClockActiveRef.current = false;
    recordingClockGenRef.current += 1;
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }, []);

  const publishRecordingSeconds = useCallback((elapsedMs: number) => {
    const seconds = Math.floor(Math.max(0, elapsedMs) / 1000);
    const progress = Math.min(seconds / MAX_RECORDING_DURATION, 1);
    timelineProgress.value = progress;
    previewTargetSV.value = timelineProgress.value;
    setRecordingDuration((prev) => (prev === seconds ? prev : seconds));
  }, [timelineProgress]);

  /** שעון רק בזמן הקלטה פעילה. בהשהיה לא רץ. */
  const startRecordingClock = useCallback(() => {
    clearRecordingClock();
    const gen = recordingClockGenRef.current;
    recordingClockActiveRef.current = true;
    recordingStartRef.current = Date.now();
    recordingTimerRef.current = setInterval(() => {
      if (gen !== recordingClockGenRef.current || !recordingClockActiveRef.current) return;
      const elapsedMs = recordingAccumMsRef.current + (Date.now() - recordingStartRef.current);
      publishRecordingSeconds(elapsedMs);
    }, 250);
  }, [clearRecordingClock, publishRecordingSeconds]);

  /** עוצר מיד, לפני await — הזמן שנצבר לא כולל את ההשהיה */
  const freezeRecordingClock = useCallback(() => {
    if (recordingClockActiveRef.current) {
      recordingAccumMsRef.current += Date.now() - recordingStartRef.current;
    }
    clearRecordingClock();
    publishRecordingSeconds(recordingAccumMsRef.current);
  }, [clearRecordingClock, publishRecordingSeconds]);

  const startRecording = async (opts?: { openInLockedMode?: boolean }) => {
    if (!isExpoAvAvailable) {
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s13'), EXPO_AV_UNAVAILABLE_MESSAGE);
      return;
    }

    if (isStartingRecordingRef.current) {
      return;
    }

    if (isRecording || isPaused) {
      return;
    }

    isStartingRecordingRef.current = true;

    try {
      // נקה הקלטה קודמת אם יש
      if (recordingRef.current) {
        try {
          await recordingRef.current.stopAndUnloadAsync();
        } catch (error) {
          logger.error('ChatInput', 'Recording error', error);
        }
        recordingRef.current = null;
      }

      // נקה גם sound אם יש
      if (soundRef.current) {
        releaseVoicePlayback(PREVIEW_PLAYER_ID);
        try {
          await soundRef.current.unloadAsync();
        } catch (error) {
          logger.error('ChatInput', 'Recording error', error);
        }
        soundRef.current = null;
      }

      const { status } = await Audio.requestPermissionsAsync();

      if (status !== 'granted') {
        // the microphone is blocked — offer Settings instead of a dead-end alert
        isStartingRecordingRef.current = false;
        void promptPermissionSettings('microphone');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      // יצירת recording — m4a/AAC + metering חי לוויבפורם (שתי הפלטפורמות)
      const recording = new Audio.Recording();
      await recording.prepareToRecordAsync(VOICE_RECORDING_OPTIONS);
      recording.setOnRecordingStatusUpdate(handleRecordingStatus);
      recording.setProgressUpdateInterval(32);
      await recording.startAsync();

      recordingRef.current = recording;
      // תחילת הקלטה — impactMedium (טופולוגיית רטט)
      void HapticFeedback.impactMedium();
      setIsRecording(true);
      setRecordingDuration(0);
      setAudioLevel(0);
      setWaveformSamples([]);
      audioLevelRef.current = 0;
      waveformSamplesRef.current = [];
      recordingAccumMsRef.current = 0;
      timelineProgress.value = 0;
      previewTargetSV.value = timelineProgress.value;

      pulseAnimationRef.current?.stop();
      const pulseAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(recordingDotOpacity, {
            toValue: 0.15,
            duration: 450,
            useNativeDriver: true,
          }),
          Animated.timing(recordingDotOpacity, {
            toValue: 1,
            duration: 450,
            useNativeDriver: true,
          }),
        ])
      );
      pulseAnimationRef.current = pulseAnim;
      pulseAnim.start();

      if (opts?.openInLockedMode) {
        setIsLocked(true);
        isLockedRef.current = true;
      }

      startRecordingClock();

      isStartingRecordingRef.current = false;
    } catch (error) {
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s15'));
      clearRecordingClock();
      isStartingRecordingRef.current = false;

      // נקה את recordingRef אם יש
      if (recordingRef.current) {
        try {
          await recordingRef.current.stopAndUnloadAsync();
        } catch (cleanupError) {
          logger.error('ChatInput', 'Recording error', cleanupError);
        }
        recordingRef.current = null;
      }
    }
  };

  // השהיית הקלטה (pause) - ממשיך מאיפה שעצרנו
  const pauseRecording = async () => {
    if (!recordingRef.current) {
      return;
    }

    // לפני await — טיק שרץ בזמן ההשהיה לא ימשיך את השעון
    freezeRecordingClock();

    try {
      await recordingRef.current.pauseAsync();

      clearWaveformPolling();
      recordingRef.current?.setOnRecordingStatusUpdate(null);

      setIsRecording(false);
      setIsPaused(true);
      setAudioLevel(0);
      audioLevelRef.current = 0;
      // raw — VoiceWaveformWithProgress מעצב עם shapeWaveformLevel
      setWaveformSamples([...waveformSamplesRef.current]);

      pulseAnimationRef.current?.stop();
      pulseAnimationRef.current = null;
      recordingDotOpacity.setValue(1);
    } catch (error) {
      logger.error('ChatInput', 'Recording error', error);
      let stillRecording = false;
      try {
        const status = await recordingRef.current?.getStatusAsync();
        stillRecording = !!status?.isRecording;
      } catch {
        stillRecording = false;
      }
      if (stillRecording) {
        startRecordingClock();
        return;
      }
      setIsRecording(false);
      setIsPaused(true);
      clearWaveformPolling();
      recordingRef.current?.setOnRecordingStatusUpdate(null);
      pulseAnimationRef.current?.stop();
      pulseAnimationRef.current = null;
      recordingDotOpacity.setValue(1);
    }
  };

  // המשך הקלטה אחרי pause
  const resumeRecording = async () => {
    try {
      if (!recordingRef.current) {
        // אם אין הקלטה פעילה, התחל מחדש
        await startRecording({ openInLockedMode: true });
        return;
      }

      // Resume the recording
      await recordingRef.current.startAsync();

      setIsRecording(true);
      setIsPaused(false);

      pulseAnimationRef.current?.stop();
      const pulseAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(recordingDotOpacity, {
            toValue: 0.15,
            duration: 450,
            useNativeDriver: true,
          }),
          Animated.timing(recordingDotOpacity, {
            toValue: 1,
            duration: 450,
            useNativeDriver: true,
          }),
        ])
      );
      pulseAnimationRef.current = pulseAnim;
      pulseAnim.start();

      // המשך מדידת הזמן מהנקודה שעצרנו — בלי הזמן של ההשהיה
      startRecordingClock();

      recordingRef.current.setOnRecordingStatusUpdate(handleRecordingStatus);
      recordingRef.current.setProgressUpdateInterval(32);
    } catch (error) {
      logger.error('ChatInput', 'Recording error', error);
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s16'));
    }
  };

  // סיום הקלטה → מצב פריוויו (בלי שליחה). ✓ / שחרור החזקה.
  const stopRecording = async () => {
    try {
      pulseAnimationRef.current?.stop();
      pulseAnimationRef.current = null;
      recordingDotOpacity.setValue(1);

      if (!recordingRef.current) {
        setIsPaused(true);
        setIsRecording(false);
        setIsLocked(false);
        isLockedRef.current = false;
        return;
      }

      freezeRecordingClock();

      clearWaveformPolling();
      recordingRef.current.setOnRecordingStatusUpdate(null);

      const status = await recordingRef.current.getStatusAsync();
      const liveSamples = [...waveformSamplesRef.current];
      const stopped = await recordingRef.current.stopAndUnloadAsync();
      const uri = stopped?.uri ?? recordingRef.current.getURI?.() ?? null;
      recordingRef.current = null;

      // זמן דיבור בלבד. durationMillis אחרי השהיה לפעמים כולל את ההפסקה.
      const speechMs = recordingAccumMsRef.current;
      const nativeMs = typeof status.durationMillis === 'number' ? status.durationMillis : speechMs;
      const totalMs = speechMs > 0 ? Math.min(speechMs, nativeMs > 0 ? nativeMs : speechMs) : nativeMs;
      publishRecordingSeconds(totalMs);
      recordingAccumMsRef.current = totalMs;

      setIsRecording(false);
      setIsPaused(true);
      setIsLocked(false);
      isLockedRef.current = false;
      setAudioLevel(0);
      audioLevelRef.current = 0;
      recordingDotOpacity.setValue(1);
      setIsPlayingPreview(false);
      previewPlayingSV.value = 0;
      previewOptimisticSV.value = 0;

      // envelope מה-metering החי (או peaks מקובץ WAV אם אין מספיק דגימות) — raw; עיצוב בתצוגה
      const finalWave = await resolveMessageWaveform(uri, liveSamples, WAVEFORM_STORE_BARS);
      waveformSamplesRef.current = finalWave;
      setWaveformSamples(finalWave);

      // אחרי הקלטה — מצב ניגון (iOS) כדי שהפריוויו יישמע מיד
      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
        });
      } catch {
        /* noop */
      }

      if (uri) {
        setRecordedAudioUri(uri);
        setPreviewDuration(totalMs);
        previewDurationSV.value = totalMs;
        setPreviewPosition(0);
        timelineProgress.value = 0;
        previewTargetSV.value = timelineProgress.value;
      }
    } catch (error) {
      logger.error('ChatInput', 'Recording error', error);
      setIsRecording(false);
      setIsPaused(true);
      setIsLocked(false);
      isLockedRef.current = false;
    }
  };

  // Optimistic preview playhead (UI thread): a steady clock from the tap; the player's reports only correct real
  // drift (>0.25s ahead of us / >0.6s behind) — no stall at the start, no jitter between reports
  useFrameCallback((frame) => {
    'worklet';
    const optimistic = previewOptimisticSV.value > 0.5;
    if ((previewPlayingSV.value < 0.5 && !optimistic) || previewScrubbingSV.value > 0.5 || (!optimistic && previewBufferingSV.value > 0.5)) {
      previewActiveSV.value = 0;
      return;
    }
    const d = previewDurationSV.value;
    if (d <= 0) return;
    const now = frame.timestamp;
    const rep = previewTargetSV.value;
    if (previewActiveSV.value < 0.5) {
      previewActiveSV.value = 1;
      previewAnchorSV.value = now;
      previewBaseSV.value = timelineProgress.value;
      previewSeenSV.value = rep;
    }
    let p = Math.min(1, previewBaseSV.value + (now - previewAnchorSV.value) / d);
    if (rep !== previewSeenSV.value) {
      previewSeenSV.value = rep;
      const driftSec = ((rep - p) * d) / 1000;
      if (driftSec > 0.25 || driftSec < -0.6) {
        previewBaseSV.value = rep;
        previewAnchorSV.value = now;
        p = rep;
      }
    }
    timelineProgress.value = p; // SMOOTH
  }, true);

  const resetPreviewPlayhead = useCallback(async () => {
    timelineProgress.value = 0;
    previewTargetSV.value = timelineProgress.value;
    setPreviewPosition(0);
    setIsPlayingPreview(false);
    previewPlayingSV.value = 0;
    previewOptimisticSV.value = 0;
    releaseVoicePlayback(PREVIEW_PLAYER_ID);
    if (previewPositionInterval.current) {
      clearInterval(previewPositionInterval.current);
      previewPositionInterval.current = null;
    }
    if (soundRef.current) {
      try {
        await soundRef.current.stopAsync();
        await soundRef.current.setPositionAsync(0);
      } catch {
        try {
          await soundRef.current?.setPositionAsync(0);
        } catch {
          /* noop */
        }
      }
    }
  }, [timelineProgress, previewPlayingSV]);

  stopPreviewExternallyRef.current = async () => {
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
    timelineProgress.value = 0;
    previewTargetSV.value = timelineProgress.value;
    setPreviewPosition(0);
    setIsPlayingPreview(false);
    previewPlayingSV.value = 0;
    previewOptimisticSV.value = 0;
  };

  // שמיעת ההקלטה (preview) — resume ממקום השהייה/סקראב
  const playPreview = async () => {
    if (!recordedAudioUri) return;
    // the cursor starts on the tap (optimistic), not after the file loads
    previewOptimisticSV.value = 1;

    try {
      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
        });
      } catch {
        /* עדיין מנסים לנגן */
      }
      claimVoicePlayback(PREVIEW_PLAYER_ID, () => stopPreviewExternallyRef.current());

      if (soundRef.current) {
        const status = await soundRef.current.getStatusAsync();
        if (status?.isLoaded) {
          if (status.didJustFinish || timelineProgress.value >= 0.995) {
            await soundRef.current.setPositionAsync(0);
            timelineProgress.value = 0;
            previewTargetSV.value = timelineProgress.value;
            setPreviewPosition(0);
          }
          await soundRef.current.playAsync();
          setIsPlayingPreview(true);
          previewPlayingSV.value = 1;
          previewOptimisticSV.value = 0;
          return;
        }
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      const startMs = timelineProgress.value > 0.01 && previewDuration > 0
        ? timelineProgress.value * previewDuration
        : 0;

      const { sound } = await Audio.Sound.createAsync(
        { uri: recordedAudioUri },
        {
          shouldPlay: true,
          positionMillis: startMs,
          progressUpdateIntervalMillis: 80,
          isLooping: false,
        },
      );

      soundRef.current = sound;
      setIsPlayingPreview(true);
      previewPlayingSV.value = 1;
      previewOptimisticSV.value = 0;

      const status = await sound.getStatusAsync();
      if (status?.isLoaded) {
        const dur = status.durationMillis || 0;
        setPreviewDuration(dur);
        previewDurationSV.value = dur;
        if (dur > 0) {
          timelineProgress.value = (status.positionMillis || startMs) / dur;
          previewTargetSV.value = timelineProgress.value;
        }
      }

      sound.setOnPlaybackStatusUpdate((st: any) => {
        if (!st?.isLoaded) return;
        if (st.durationMillis && st.durationMillis > 0) {
          setPreviewDuration(st.durationMillis);
          previewDurationSV.value = st.durationMillis;
        }
        if (st.didJustFinish) {
          // סיום טבעי — איפוס בלי לופ
          void resetPreviewPlayhead();
          return;
        }
        if (isPreviewScrubbingRef.current) return;
        const dur = st.durationMillis || previewDurationSV.value;
        if (dur > 0) {
          const pos = st.positionMillis || 0;
          const reported = Math.min(1, pos / dur);
          if (st.isPlaying) {
            // בניגון: רק יעד — ה-playhead עוקב ולא קופץ אחורה
            previewTargetSV.value = reported;
          }
          // עצור: דיווחים לא מזיזים את הנקודה (דיווח «סוף» אחרי איפוס סימן הכל כנשמע)
          setPreviewPosition(pos);
        }
        if (st.isPlaying) {
          setIsPlayingPreview(true);
          previewPlayingSV.value = 1;
          previewOptimisticSV.value = 0;
          previewBufferingSV.value = st.isBuffering ? 1 : 0;
        }
      });
    } catch (error) {
      previewOptimisticSV.value = 0;
      releaseVoicePlayback(PREVIEW_PLAYER_ID);
      logger.error('ChatInput', 'Playback error', error);
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s17'));
    }
  };

  // עצירת שמיעת ההקלטה
  const pausePreview = async () => {
    if (soundRef.current) {
      try {
        const status = await soundRef.current.getStatusAsync();
        if (status?.isLoaded) {
          await soundRef.current.pauseAsync();
          const dur = status.durationMillis || previewDuration;
          if (dur > 0) {
            // pause: הנקודה נשארת במקומה אלא אם הסטייה אמיתית
            const reported = (status.positionMillis || 0) / dur;
            if (Math.abs(reported - timelineProgress.value) * (dur / 1000) > 0.6) {
              timelineProgress.value = reported;
            }
            previewTargetSV.value = timelineProgress.value;
            setPreviewPosition(status.positionMillis || 0);
          }
        }
      } catch (error) {
        logger.error('ChatInput', 'Pause preview error', error);
      }
      releaseVoicePlayback(PREVIEW_PLAYER_ID);
      setIsPlayingPreview(false);
      previewPlayingSV.value = 0;
      previewOptimisticSV.value = 0;
      if (previewPositionInterval.current) {
        clearInterval(previewPositionInterval.current);
        previewPositionInterval.current = null;
      }
    }
  };

  const onPreviewScrubStart = useCallback(() => {
    isPreviewScrubbingRef.current = true;
    previewScrubbingSV.value = 1;
    wasPreviewPlayingBeforeScrubRef.current = previewPlayingSV.value > 0.5;
    if (soundRef.current && wasPreviewPlayingBeforeScrubRef.current) {
      void soundRef.current.pauseAsync();
      releaseVoicePlayback(PREVIEW_PLAYER_ID);
      setIsPlayingPreview(false);
      previewPlayingSV.value = 0;
      previewOptimisticSV.value = 0;
    }
  }, [previewScrubbingSV, previewPlayingSV]);

  const onPreviewScrubUpdate = useCallback(
    (progress01: number) => {
      if (previewDuration > 0) {
        setPreviewPosition(progress01 * previewDuration);
      }
    },
    [previewDuration],
  );

  const onPreviewScrubEnd = useCallback(
    async (progress01: number) => {
      isPreviewScrubbingRef.current = false;
      previewScrubbingSV.value = 0;
      const dur = previewDuration > 0 ? previewDuration : previewDurationSV.value;
      if (dur <= 0 || !recordedAudioUri) return;
      const clamped = Math.max(0, Math.min(1, progress01));
      const targetMs = clamped * dur;
      timelineProgress.value = clamped;
      previewTargetSV.value = timelineProgress.value;
      setPreviewPosition(targetMs);

      try {
        if (!soundRef.current) {
          const { sound } = await Audio.Sound.createAsync(
            { uri: recordedAudioUri },
            {
              progressUpdateIntervalMillis: 80,
              positionMillis: targetMs,
              isLooping: false,
              shouldPlay: false,
            },
          );
          soundRef.current = sound;
          sound.setOnPlaybackStatusUpdate((st: any) => {
            if (!st?.isLoaded) return;
            if (st.didJustFinish) {
              void resetPreviewPlayhead();
              return;
            }
            if (isPreviewScrubbingRef.current) return;
            const d = st.durationMillis || previewDurationSV.value;
            if (d > 0) {
              timelineProgress.value = (st.positionMillis || 0) / d;
              previewTargetSV.value = timelineProgress.value;
              setPreviewPosition(st.positionMillis || 0);
            }
          });
        } else {
          await soundRef.current.setPositionAsync(targetMs);
        }

        if (wasPreviewPlayingBeforeScrubRef.current) {
          claimVoicePlayback(PREVIEW_PLAYER_ID, () => stopPreviewExternallyRef.current());
          await soundRef.current.playAsync();
          setIsPlayingPreview(true);
          previewPlayingSV.value = 1;
          previewOptimisticSV.value = 0;
        }
      } catch (error) {
        logger.error('ChatInput', 'Preview seek error', error);
      }
    },
    [
      previewDuration,
      previewDurationSV,
      previewScrubbingSV,
      previewPlayingSV,
      recordedAudioUri,
      timelineProgress,
      resetPreviewPlayhead,
    ],
  );

  // שליחת ההקלטה
  const sendRecordedAudio = async () => {
    if (!isUgcAccepted(user?.id) && !(await ensureUgcTermsAccepted(user?.id))) return;
    if (!recordedAudioUri || !user) return;

    const tempId = makeLocalId();
    const clientMessageId = makeClientMessageId();
    const audioUri = recordedAudioUri;
    const duration = recordingDuration;
    // אחרי stopRecording כבר יש peaks סופיים ב-ref; אם חסר — מחלצים שוב מהקובץ
    // raw resampled — העיצוב לתצוגה ב־normalizeWaveformSamples / shapeWaveformLevel
    let waveform =
      waveformSamplesRef.current.length >= 2
        ? resampleWaveformSamples(waveformSamplesRef.current, WAVEFORM_STORE_BARS)
        : await resolveMessageWaveform(
            audioUri,
            waveformSamples.length >= 2 ? waveformSamples : [],
            WAVEFORM_STORE_BARS,
          );
    waveformSamplesRef.current = waveform;

    // Create optimistic message immediately
    const optimisticMessage: ChatMessage = {
      ...optimisticReplyFields(),
      id: tempId,
      local_id: tempId,
      client_message_id: clientMessageId,
      group_id: groupId,
      sender_id: user.id,
      content: JSON.stringify({ waveform, waveformData: waveform, duration }),
      message_type: ChatMessageType.AUDIO,
      media_url: undefined,
      local_media_uri: audioUri,
      media_duration: duration,
      is_uploading: true,
      upload_progress: 0,
      is_sending: true,
      is_forwarded: false,
      mentioned_users: [],
      is_edited: false,
      is_deleted: false,
      deleted_for_everyone: false,
      is_silent: false,
      is_system_message: false,
      created_at: new Date().toISOString(),
      reactions_count: 0,
      read_by_count: 0,
      metadata: { waveformData: waveform },
      sender: {
        id: user.id,
        display_name: user?.display_name || i18n.t('auto.components__chat__ChatInput.s1'),
        profile_picture: user?.profile_picture,
        is_online: true,
      },
    };

    // Add optimistic message immediately - user sees it right away!
    addOptimisticMediaMessage(optimisticMessage);

    // נקה את ההקלטה מיד כדי שה-UI יתעדכן
    releaseVoicePlayback(PREVIEW_PLAYER_ID);
    if (soundRef.current) {
      soundRef.current.unloadAsync().catch((error: unknown) => { logger.error('ChatInput', 'Playback error', error); });
      soundRef.current = null;
    }
    if (previewPositionInterval.current) {
      clearInterval(previewPositionInterval.current);
      previewPositionInterval.current = null;
    }
    setRecordedAudioUri(null);
    setRecordingDuration(0);
    setWaveformSamples([]);
    setIsPaused(false);
    setIsPlayingPreview(false);
    previewPlayingSV.value = 0;
    previewOptimisticSV.value = 0;
    setPreviewPosition(0);
    setPreviewDuration(0);
    previewDurationSV.value = 0;
    setIsLocked(false);
    isLockedRef.current = false;
    timelineProgress.value = 0;
    previewTargetSV.value = timelineProgress.value;

    setIsUploading(true);
    (async () => {
      try {
        const uploadResult = await chatMediaService.uploadAudio(
          audioUri,
          groupId,
          duration,
          (progress) => {
            updateOptimisticMessage(tempId, { upload_progress: progress.progress });
          }
        );

        if (uploadResult.error || !uploadResult.url) {
          updateOptimisticMessage(tempId, {
            is_uploading: false,
            is_sending: false,
            send_error: uploadResult.error?.message || i18n.t('auto.components__chat__ChatInput.s7')
          });
          return;
        }

        updateOptimisticMessage(tempId, { media_url: uploadResult.url, is_uploading: false, local_media_uri: undefined });

        await onSendMessage('', uploadResult.url, ChatMessageType.AUDIO, {
          existing_optimistic_id: tempId,
          client_message_id: clientMessageId,
          waveformData: waveform,
          media_duration: duration,
        });
      } catch (error: any) {
        updateOptimisticMessage(tempId, {
          is_uploading: false,
          is_sending: false,
          send_error: error?.message || i18n.t('auto.components__chat__ChatInput.s7')
        });
      } finally {
        setIsUploading(false);
      }
    })();
  };

  const cancelRecording = () => {
    clearRecordingClock();
    recordingAccumMsRef.current = 0;
    clearWaveformPolling();
    pulseAnimationRef.current?.stop();
    pulseAnimationRef.current = null;
    recordingDotOpacity.setValue(1);
    releaseVoicePlayback(PREVIEW_PLAYER_ID);

    // עצור שמיעה אם יש
    if (soundRef.current) {
      soundRef.current.unloadAsync().catch((error: unknown) => { logger.error('ChatInput', 'Playback error', error); });
      soundRef.current = null;
    }
    if (previewPositionInterval.current) {
      clearInterval(previewPositionInterval.current);
      previewPositionInterval.current = null;
    }

    setRecordedAudioUri(null);
    setRecordingDuration(0);
    setIsRecording(false);
    setIsPaused(false);
    setIsPlayingPreview(false);
    previewPlayingSV.value = 0;
    previewOptimisticSV.value = 0;
    setPreviewPosition(0);
    setPreviewDuration(0);
    previewDurationSV.value = 0;
    setIsLocked(false);
    isLockedRef.current = false;
    timelineProgress.value = 0;
    previewTargetSV.value = timelineProgress.value;

    if (recordingRef.current) {
      recordingRef.current.setOnRecordingStatusUpdate(null);
      recordingRef.current.stopAndUnloadAsync().catch((error: unknown) => { logger.error('ChatInput', 'Recording error', error); });
      recordingRef.current = null;
    }
    waveformSamplesRef.current = [];
    setWaveformSamples([]);
  };

  /** לחיצה קצרה על המיקרופון → הקלטה + ממשק נעול (מחיקה / השהה / ✓ → פריוויו) */
  const handleMicTapToRecord = () => {
    if (
      isRecordingRef.current ||
      isPausedRef.current ||
      disabledRef.current ||
      isUploadingRef.current ||
      textRef.current.trim().length > 0
    ) {
      return;
    }
    void startRecording({ openInLockedMode: true });
  };

  // Latest-handler refs: gesture callbacks below reference refs (not closures)
  // so we don't re-register the native RNGH gesture on every render. Without
  // this, the LongPress/Tap gets torn down and rebuilt too often and Android
  // may miss the first touch entirely (which is exactly the bug we're fixing).
  const startRecordingLatestRef = useRef(startRecording);
  const stopRecordingLatestRef = useRef(stopRecording);
  const cancelRecordingLatestRef = useRef(cancelRecording);
  const handleMicTapLatestRef = useRef(handleMicTapToRecord);

  // Keep callback refs in sync (runs every render, no deps needed)
  useEffect(() => {
    cancelRecordingRef.current = cancelRecording;
    stopRecordingRef.current = stopRecording;
    isRecordingRef.current = isRecording;
    isPausedRef.current = isPaused;
    disabledRef.current = disabled;
    isUploadingRef.current = isUploading;
    textRef.current = text;
    startRecordingLatestRef.current = startRecording;
    stopRecordingLatestRef.current = stopRecording;
    cancelRecordingLatestRef.current = cancelRecording;
    handleMicTapLatestRef.current = handleMicTapToRecord;
  });

  // ============================================
  // Record button gestures (RNGH-native — fixes Android touch bug)
  // ============================================
  //
  // Why: on Android the mic button is a <Pressable> that sits inside a glass
  // pill (UICard variant="glass" with a blur overlay) next to a focused
  // multi-line <TextInput>, inside a KeyboardAvoidingView-adjacent layout.
  // Under those exact conditions RN's Android touch responder occasionally
  // fails to route the initial down/up cleanly to the Pressable — the tap is
  // simply swallowed and `onPress` never fires. iOS's UIGestureRecognizer
  // graph handles it fine, which is why the bug is Android-only.
  //
  // Fix: express the mic as a first-class RNGH LongPress+Tap via
  // GestureDetector. RNGH's native gesture pipeline receives touches
  // BEFORE RN's touch responder tries to negotiate them, so the button
  // becomes rock-solid regardless of nearby focused inputs or blur layers.
  //
  // Bonus UX: LongPress adds a WhatsApp-style "hold to record → release to
  // preview" mode. A quick Tap starts a locked recording session
  // (trash / pause / ✓ stop → preview), so nothing regresses for users who tap.
  const invokeHoldStart = useCallback(() => {
    if (disabledRef.current || isUploadingRef.current) return;
    if (textRef.current.trim().length > 0) return;
    if (isRecordingRef.current || isPausedRef.current) return;
    logger.debug('ChatInput', 'record LongPress started');
    void HapticFeedback.impactLight();
    void startRecordingLatestRef.current?.({ openInLockedMode: false });
  }, []);

  const invokeHoldEnd = useCallback((success: boolean) => {
    logger.debug('ChatInput', 'record LongPress ended', { success });
    // If the user locked the recording (tap-to-lock), don't auto-stop on
    // release — the locked UI (trash / pause / ✓) takes over.
    if (isLockedRef.current) return;
    // Recording may still be preparing when the finger lifts (native prepare
    // ~50–100ms). In that race we treat it as a cancel — safer than opening
    // an empty preview.
    if (!isRecordingRef.current) {
      cancelRecordingLatestRef.current?.();
      return;
    }
    if (success) {
      // שחרור החזקה → פריוויו (האזנה לפני שליחה), לא שליחה מיידית
      void stopRecordingLatestRef.current?.();
    } else {
      // finger drifted outside maxDistance — treat as cancel
      logger.debug('ChatInput', 'record swipe cancel');
      cancelRecordingLatestRef.current?.();
    }
  }, []);

  const invokeMicTap = useCallback(() => {
    logger.debug('ChatInput', 'record Tap fallback fired');
    handleMicTapLatestRef.current?.();
  }, []);

  const recordGesture = useMemo(() => {
    const longPress = Gesture.LongPress()
      .minDuration(240)
      // don't cancel if the finger drifts a bit while holding — Android
      // touchpanels report micro-movements even on a stationary press.
      .maxDistance(1000)
      .onStart(() => {
        'worklet';
        runOnJS(invokeHoldStart)();
      })
      .onEnd((_e, success) => {
        'worklet';
        runOnJS(invokeHoldEnd)(success);
      });

    const tap = Gesture.Tap()
      .maxDuration(400)
      .maxDistance(24)
      .onEnd((_e, success) => {
        'worklet';
        if (success) runOnJS(invokeMicTap)();
      });

    // LongPress is evaluated first — if the finger releases before 240ms,
    // LongPress fails and Tap takes over. This is what makes both gestures
    // coexist cleanly without a global race condition.
    return Gesture.Exclusive(longPress, tap);
  }, [invokeHoldStart, invokeHoldEnd, invokeMicTap]);

  // Send — the same native (RNGH) path as the mic: a JS <Pressable> in the glass pill next to the focused
  // input could lose the first touch («had to press send twice»). Fires on touch-down, like iMessage.
  const sendLatestRef = useRef<() => void>(() => {});
  sendLatestRef.current = () => {
    if (disabledRef.current || isUploadingRef.current) return;
    armKeepComposerFocus();
    void HapticFeedback.impactLight();
    Animated.sequence([
      Animated.timing(sendBtnScale, { toValue: 0.82, duration: 70, useNativeDriver: true }),
      Animated.spring(sendBtnScale, { toValue: 1, tension: 200, friction: 8, useNativeDriver: true }),
    ]).start();
    void handleSend();
  };
  const invokeSend = useCallback(() => sendLatestRef.current(), []);
  const sendGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDuration(2000)
        .maxDistance(40)
        .onBegin(() => {
          'worklet';
          runOnJS(invokeSend)();
        }),
    [invokeSend],
  );

  // ============================================
  // Show Attachment Options
  // ============================================

  const handlePickVideo = async () => {
    try {
      // denied → the «Open Settings» dialog (iOS won't ask again by itself)
      if (!(await ensureGalleryAccess())) return;

      let result;
      try {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['videos'],
          allowsMultipleSelection: true,
          selectionLimit: 5,
          quality: 0.9,
          videoQuality: 1,
        });
      } catch (launchError) {
        legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s10'));
        return;
      }

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const mediaFiles: MediaFile[] = result.assets.map((asset, index) => ({
          id: `${Date.now()}_${index}`,
          uri: asset.uri,
          type: 'video' as const,
          name: asset.fileName || `video_${index + 1}.mp4`,
          size: asset.fileSize,
          // ImagePicker מחזיר duration במילישניות — שומרים בשניות כמו אודיו
          duration:
            asset.duration != null && asset.duration > 0
              ? asset.duration / 1000
              : undefined,
          width: asset.width,
          height: asset.height,
        }));
        // ⚡ Show preview IMMEDIATELY
        setSelectedMedia(mediaFiles);
        setShowMediaPreview(true);
        attachLocalVideoThumbs(mediaFiles, setSelectedMedia);
      }
    } catch (error) {
      legacyAlert(i18n.t('auto.components__chat__ChatInput.s2'), i18n.t('auto.components__chat__ChatInput.s18'));
    }
  };

  const showAttachmentOptions = () => {
    Keyboard.dismiss();
    attachmentIconRotate.setValue(0);
    Animated.sequence([
      Animated.timing(attachmentIconRotate, {
        toValue: 1,
        duration: 110,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(attachmentIconRotate, {
        toValue: 0,
        friction: 6,
        tension: 140,
        useNativeDriver: true,
      }),
    ]).start();
    setMediaPickerVisible(true);
    void scheduleMediaRecentsPrefetch('all');
  };

  // ============================================
  // Format Recording Duration
  // ============================================

  const formatRecordingTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      releaseVoicePlayback(PREVIEW_PLAYER_ID);
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch((error: unknown) => { logger.error('ChatInput', 'Recording error', error); });
        recordingRef.current = null;
      }
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch((error: unknown) => { logger.error('ChatInput', 'Playback error', error); });
        soundRef.current = null;
      }
      recordingClockActiveRef.current = false;
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      if (waveformIntervalRef.current) {
        clearInterval(waveformIntervalRef.current);
      }
      if (previewPositionInterval.current) {
        clearInterval(previewPositionInterval.current);
      }
      pulseAnimationRef.current?.stop();
      pulseAnimationRef.current = null;
    };
  }, []);

  // ============================================
  // Render
  // ============================================

  return (
    <>
      {/* Editing — the same strip as a reply: «Edit message» + the original, X cancels */}
      {editing ? (
        <View style={styles.replyPreviewContainer}>
          <TouchableOpacity
            onPress={() => {
              void HapticFeedback.selection();
              textRef.current = '';
              setText('');
              onCancelEdit?.();
            }}
            style={styles.cancelReply}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            <Ionicons name="close" size={20} color={DesignTokens.colors.text.tertiary} />
          </TouchableOpacity>
          <View style={styles.replyContent}>
            <Text style={styles.replyLabel}>{i18n.t('auto.components__chat__ChatInput.editing')}</Text>
            <Text style={styles.replyText} numberOfLines={1}>
              {editing.content}
            </Text>
          </View>
          <View style={styles.replyPreviewBar} />
        </View>
      ) : null}
      {/* Reply Preview - Simple card ABOVE input area */}
      {replyTo && !editing ? (
        <View style={styles.replyPreviewContainer}>
          {/* X button on the LEFT — in RTL Hebrew it appears at the leading/far end */}
          <TouchableOpacity
            onPress={() => {
              void HapticFeedback.selection();
              onCancelReply?.();
            }}
            style={styles.cancelReply}
            activeOpacity={0.7}
          >
            <Ionicons name="close" size={20} color={DesignTokens.colors.text.tertiary} />
          </TouchableOpacity>
          {/* תמונה ממוזערת בקצה (ליד ה-X) — הפס הירוק צמוד לטקסט, כמו תשובה בבועה */}
          {replyTo.mediaUrl ? (
            <ExpoImage
              source={{ uri: replyTo.mediaUrl }}
              style={styles.replyThumb}
              contentFit="cover"
            />
          ) : null}
          <View style={styles.replyContent}>
            <Text style={styles.replyLabel}>{i18n.t('auto.components__chat__ChatInput.s19', { v0: replyTo.senderName })}</Text>
            <Text style={styles.replyText} numberOfLines={1}>
              {getChatMessagePreview(replyTo.messageType, replyTo.content)}
            </Text>
          </View>
          {/* Green bar on the RIGHT — adjacent to text in RTL reading direction */}
          <View style={styles.replyPreviewBar} />
        </View>
      ) : null}


      {(isRecording || isPaused) ? (
      <View style={styles.container}>
        {/* הקלטה / פריוויו — פעולה ראשית מחוץ לגלולה (✓ לעצירה, מטוס לשליחה) */}
        <UICard
          {...CHROME_UICARD}
          style={[styles.inputCardOuter, chromeSurfaceCardStyle(DesignTokens)]}
          contentContainerStyle={styles.inputCardContent}
        >
          {isVoiceCapturing ? (
            <View style={styles.recordingRowFull}>
              <View style={styles.recordingLeftCluster}>
                <TouchableOpacity
                  onPress={() => {
                    void HapticFeedback.impactLight();
                    void cancelRecording();
                  }}
                  style={styles.cancelButton}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s20')}
                >
                  <Ionicons name="trash-outline" size={20} color={DesignTokens.colors.onMedia.record} />
                </TouchableOpacity>
                {isRecording ? (
                  <TouchableOpacity
                    onPress={() => {
                      void HapticFeedback.selection();
                      void pauseRecording();
                    }}
                    style={styles.pauseResumeButton}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s21')}
                  >
                    <Ionicons name="pause" size={20} color={DesignTokens.colors.text.primary} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => {
                      void HapticFeedback.selection();
                      void resumeRecording();
                    }}
                    style={styles.pauseResumeButton}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s22')}
                  >
                    <Ionicons name="mic" size={20} color={DesignTokens.colors.text.primary} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.recordingCenterCluster}>
                <View style={styles.waveformWrapper}>
                  <VoiceWaveform isRecording={isRecording} audioLevelRef={audioLevelRef} />
                </View>
                <View style={styles.timerContainer}>
                  <Text style={styles.recordingTime}>{formatRecordingTime(recordingDuration)}</Text>
                  {isRecording ? (
                    <Animated.View style={[styles.recordingDot, { opacity: recordingDotOpacity }]} />
                  ) : (
                    <View style={styles.recordingDot} />
                  )}
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.recordingRowFull}>
              <View style={styles.recordingLeftCluster}>
                <TouchableOpacity
                  onPress={() => {
                    void HapticFeedback.impactLight();
                    void cancelRecording();
                  }}
                  style={styles.cancelButton}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s20')}
                >
                  <Ionicons name="trash-outline" size={20} color={DesignTokens.colors.onMedia.record} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    void HapticFeedback.selection();
                    if (isPlayingPreview) {
                      void pausePreview();
                    } else {
                      void playPreview();
                    }
                  }}
                  style={styles.pauseResumeButton}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={isPlayingPreview ? i18n.t('auto.components__chat__ChatInput.s23') : i18n.t('auto.components__chat__ChatInput.s24')}
                >
                  <Ionicons
                    name={isPlayingPreview ? 'pause' : 'play'}
                    size={20}
                    color={DesignTokens.colors.text.primary}
                    style={!isPlayingPreview ? { marginLeft: 2 } : undefined}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.recordingCenterCluster}>
                <View style={styles.waveformPreviewWrapper}>
                  <VoiceWaveformWithProgress
                    progress={timelineProgress}
                    duration={previewDuration}
                    isPlaying={isPlayingPreview}
                    waveformData={waveformSamples}
                    interactive
                    onScrubStart={onPreviewScrubStart}
                    onScrubUpdate={onPreviewScrubUpdate}
                    onScrubEnd={onPreviewScrubEnd}
                    thumbColor={isDarkMode ? whiteAlpha(0.92) : DesignTokens.colors.text.primary}
                    activeColor={isDarkMode ? whiteAlpha(0.72) : DesignTokens.colors.text.primary}
                    inactiveColor={isDarkMode ? whiteAlpha(0.28) : inkAlpha(0.9)}
                    nearActiveColor={isDarkMode ? whiteAlpha(0.5) : inkAlpha(0.72)}
                  />
                </View>
                <View style={styles.timerContainer}>
                  <Text style={styles.recordingTime}>
                    {formatRecordingTime(
                      isPlayingPreview && previewDuration > 0
                        ? Math.max(0, Math.floor(previewPosition / 1000))
                        : Math.max(0, Math.floor((previewDuration || recordingDuration * 1000) / 1000)),
                    )}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </UICard>

        {/* Same interactive green glass as the send button outside recording */}
        <SendButtonShell style={styles.sendBtnOuter} tint={`${SoftUI.brand}${isDarkMode ? '99' : 'E0'}`}>
          {isVoicePreview ? (
            <Pressable
              unstable_pressDelay={0}
              onPress={() => {
                void HapticFeedback.impactLight();
                void sendRecordedAudio();
              }}
              style={styles.sendBtnTouchable}
              disabled={isUploading || !recordedAudioUri}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s25')}
            >
              <Ionicons name="arrow-up" size={24} color={PURE_WHITE} />
            </Pressable>
          ) : (
            <Pressable
              unstable_pressDelay={0}
              onPress={() => {
                void HapticFeedback.selection();
                void stopRecording();
              }}
              style={styles.sendBtnTouchable}
              disabled={isUploading}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s26')}
            >
              <Ionicons name="checkmark" size={28} color={LiquidGlassView ? PURE_WHITE : DesignTokens.colors.text.inverse} />
            </Pressable>
          )}
        </SendButtonShell>
      </View>
      ) : (
        <>
        {pendingEntity ? (
          <View style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
            <EntityEmbedCard
              attachment={pendingEntity}
              compact
              onPress={() => setPendingEntity(null)}
            />
            <TouchableOpacity
              onPress={() => setPendingEntity(null)}
              style={{ alignSelf: 'flex-start', marginTop: 4 }}
            >
              <Text style={{ color: DesignTokens.colors.text.tertiary, fontSize: 12 }}>{i18n.t('auto.components__chat__ChatInput.s27')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <ChatComposerBar
          value={text}
          // tags in green inside the field
          richValue={
            communityMentions.length
              ? renderComposerSegments(text, communityMentions.map((m) => mentionTagOf(m.displayName)), DesignTokens.colors.primary.main)
              : undefined
          }
          onChangeText={handleTextChange}
          onBlur={() => {
            stopTyping();
            if (!keepComposerFocusRef.current) return;
            keepComposerFocusRef.current = false;
            focusComposerIfBlurred();
          }}
          inputRef={textInputRef}
          nativeID={CHAT_COMPOSER_NATIVE_ID}
          // ההעלאה מוצגת על בועת המדיה (ספינר) — השדה נשאר רגיל ופתוח לכתיבה
          placeholder={
            pendingEntity
              ? i18n.t('auto.components__chat__ChatInput.s30')
              : i18n.t('auto.components__chat__ChatInput.s31')
          }
          placeholderTextColor={DesignTokens.colors.text.secondary}
          editable={!disabled}
          maxLength={10000}
          // no line cap — iOS now honours numberOfLines on a multiline field (it clipped at ~2–3 lines);
          // the field's maxHeight (5 lines) is the limit, then it scrolls
          numberOfLines={undefined}
          containerStyle={{ paddingBottom: inputBottomPadding }}
          leading={
            <TouchableOpacity
              onPress={() => {
                void HapticFeedback.impactLight();
                showAttachmentOptions();
              }}
              // On the glass pill the attach button is plain (no disc inside the glass)
              style={[styles.iconButton, LiquidGlassView ? { backgroundColor: 'transparent' } : null]}
              disabled={disabled || isUploading}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s32')}
            >
              <Animated.View
                style={{
                  transform: [
                    {
                      rotate: attachmentIconRotate.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0deg', '45deg'],
                      }),
                    },
                  ],
                }}
              >
                <Ionicons name="add" size={28} color={DesignTokens.colors.text.secondary} />
              </Animated.View>
            </TouchableOpacity>
          }
          overlay={
            <>
              {text.length > 8000 ? (
                <Text style={[
                  styles.charCounter,
                  text.length > 9500 && styles.charCounterDanger,
                ]}>
                  {10000 - text.length}
                </Text>
              ) : null}
              {/* אימוג'י בתוך השדה (QA 4.1) — לא תלוי במקלדת של היצרן */}
              <TouchableOpacity
                onPress={() => {
                  void HapticFeedback.selection();
                  Keyboard.dismiss();
                  setEmojiPickerOpen(true);
                }}
                style={styles.emojiButton}
                disabled={disabled || isUploading}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s37')}
              >
                <Ionicons name="happy-outline" size={22} color={DesignTokens.colors.text.secondary} />
              </TouchableOpacity>
            </>
          }
          trailing={
            <SendButtonShell style={styles.sendBtnOuter} tint={`${SoftUI.brand}${isDarkMode ? '99' : 'E0'}`}>
              {/* iOS Liquid Glass wraps the button (interactive): the touch lands inside the glass, so it plays
                  iOS's press animation; the button inside still gets the press */}
              {hasText ? (
                <GestureDetector gesture={sendGesture}>
                  <View
                    style={[styles.sendBtnTouchable, (disabled || isUploading) ? { opacity: 0.5 } : null]}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    collapsable={false}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s33')}
                    accessibilityState={{ disabled: disabled || isUploading }}
                    onAccessibilityTap={invokeSend}
                  >
                    <Animated.View style={{ transform: [{ scale: sendBtnScale }] }}>
                      <Ionicons name={editing ? 'checkmark' : 'arrow-up'} size={24} color={PURE_WHITE} />
                    </Animated.View>
                  </View>
                </GestureDetector>
              ) : isExpoAvAvailable ? (
                // Native RNGH gesture (see recordGesture above). Wrapping View
                // uses collapsable={false} + zIndex/elevation so Android never
                // merges it into a sibling and nothing sitting on top (glass
                // blur, gradients, overlay text) intercepts the touch. hitSlop
                // widens the reachable area defensively.
                <GestureDetector gesture={recordGesture}>
                  <View
                    style={[
                      styles.sendBtnTouchable,
                      styles.micGestureTarget,
                      (disabled || isUploading) ? { opacity: 0.5 } : null,
                    ]}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    collapsable={false}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s34')}
                    accessibilityState={{ disabled: disabled || isUploading }}
                  >
                    <Ionicons name="mic" size={24} color={LiquidGlassView ? PURE_WHITE : DesignTokens.colors.text.inverse} />
                  </View>
                </GestureDetector>
              ) : (
                <View
                  style={[styles.sendBtnTouchable, { opacity: 0.35 }]}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={i18n.t('auto.components__chat__ChatInput.s35')}
                  accessibilityState={{ disabled: true }}
                >
                  <Ionicons name="mic-off" size={24} color={DesignTokens.colors.text.inverse} />
                </View>
              )}
            </SendButtonShell>
          }
        />
        </>
      )}

      {/* Media Preview Modal */}
      {/* נשאר ממונט עד סוף הסגירה — הסרת Modal פתוח ב-iOS משאירה מודל יתום שמקפיא את הבא */}
      {previewMounted && (selectedMedia.length > 0 || lastPreviewMediaRef.current.length > 0) && (
        <MediaPreviewModal
          visible={showMediaPreview}
          onClose={() => {
            discardPreUploads();
            setShowMediaPreview(false);
            setSelectedMedia([]);
          }}
          onSend={handleSendMedia}
          mediaFiles={selectedMedia.length > 0 ? selectedMedia : lastPreviewMediaRef.current}
          currentGroupId={groupId}
          targetGroupName={groupName}
        />
      )}

      {/* Custom Media Picker Sheet */}
      {/* שיט צירוף (QA 4.2) — תמונות אחרונות + גריד: גלריה · מצלמה · מסמך · סקר */}
      <AttachMenuSheet
        visible={mediaPickerVisible}
        onClose={() => setMediaPickerVisible(false)}
        onCamera={() => setAttachCameraOpen(true)}
        onGallery={() => void handlePickImage()}
        onDocument={handlePickDocument}
        onPoll={handleCreatePoll}
        onPickRecent={(asset) => applyPickedMedia([recentToPicked(asset)])}
      />


      <ReactionPicker
        visible={emojiPickerOpen}
        onClose={() => setEmojiPickerOpen(false)}
        title={i18n.t('auto.components__chat__ChatInput.s36')}
        onReaction={(emoji) => {
          handleTextChange(`${text}${emoji}`);
          setTimeout(focusComposerIfBlurred, 320);
        }}
      />
      <ChatAttachCameraSheet
        visible={attachCameraOpen}
        onClose={() => setAttachCameraOpen(false)}
        onCapture={onAttachCameraCapture}
        // הטקסט שכבר הוקלד עובר לכיתוב התמונה, ומתנקה מהתיבה אחרי השליחה (QA 1.2)
        initialCaption={text}
        onCommit={(result, caption) => {
          if (text.trim()) clearDraft();
          const isVideo = result.mediaType === 'video';
          const id = `camera-${Date.now()}`;
          const file: MediaFile = {
            id,
            uri: result.uri,
            type: isVideo ? 'video' : 'image',
            name: isVideo ? `video_${Date.now()}.mp4` : `photo_${Date.now()}.jpg`,
            width: result.width,
            height: result.height,
            duration: result.durationMs != null ? result.durationMs / 1000 : undefined,
            thumbnail_url: result.uri,
          };
          return handleSendMedia([file], caption.trim() ? { [id]: caption } : {});
        }}
      />

      <EntityAttachPickerSheet
        visible={entityPickerVisible}
        onClose={() => setEntityPickerVisible(false)}
        onSelect={(att) => {
          setPendingEntity(att);
          setEntityPickerVisible(false);
          void HapticFeedback.selection();
        }}
      />

      {/* Poll Creation Bottom Sheet */}
      <PollCreationBottomSheet
        visible={pollCreationVisible}
        onClose={() => setPollCreationVisible(false)}
        chatId={groupId}
        onPollCreated={handlePollCreated}
      />

      <MentionPickerSheet
        visible={mentionSheetOpen}
        onClose={() => setMentionSheetOpen(false)}
        onSelect={addCommunityMention}
        excludeUserIds={communityMentions.map((m) => m.userId)}
      />
    </>
  );
}

// PERF: ChatInput hosts a lot of internal state (recording, animations,
// pickers, mention dropdown) that should NOT remount every time the parent
// screen re-renders. With React.memo + memoised handler props in
// ChatGroupScreen, the entire input subtree stays stable while the user
// types — which is what makes the send button feel instant.
const ChatInput = memo(ChatInputImpl, (prev, next) => {
  return (
    prev.groupId === next.groupId &&
    prev.groupName === next.groupName &&
    prev.onSendMessage === next.onSendMessage &&
    prev.onTyping === next.onTyping &&
    prev.onCancelReply === next.onCancelReply &&
    prev.disabled === next.disabled &&
    prev.replyTo?.id === next.replyTo?.id &&
    prev.editing?.id === next.editing?.id &&
    prev.onEditSubmit === next.onEditSubmit &&
    prev.onCancelEdit === next.onCancelEdit &&
    prev.replyTo?.content === next.replyTo?.content &&
    prev.replyTo?.senderName === next.replyTo?.senderName &&
    prev.replyTo?.messageType === next.replyTo?.messageType &&
    prev.replyTo?.mediaUrl === next.replyTo?.mediaUrl
  );
});

export default ChatInput;

// ============================================
// Styles - Modern Design from Reference
// ============================================


