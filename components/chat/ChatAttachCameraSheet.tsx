import { ROOT_DIR } from '../../lib/i18n/direction';
import { GlassBackdrop, glassBg, HAS_LIQUID_GLASS, useGlassOverMedia, useIsDarkCanvas } from '../ui/GlassBackdrop';
import { useDesignTokens } from '../ui/DesignTokens';

/** The camera is always on black — dark glass in both themes (the light theme's white glass hid the white icons) */
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
/**
 * מצלמת צירוף לצ'אט — פריסת וואטסאפ: סגירה, פלאש, גלריה, תריס, היפוך.
 * מצבים: וידאו ותמונה. בלי פוטו נוט.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ActivityIndicator } from '../ui/AppSpinner';
import { logger } from '../../utils/logger';
import { enterCameraAudioSession, ensurePermissionOrSettings, exitCameraAudioSession, requestCameraWithDialog } from '../../lib/cameraSession';
import { stableCameraPreviewFrame } from '../../lib/cameraFrame';
import { InAppGalleryPanel, type InAppGalleryPick } from './InAppGalleryPanel';
import * as ImagePicker from 'expo-image-picker';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_TYPE, appPhysicalRightText } from '../ui/appType';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { legacyAlert } from '../../utils/appDialog';
import MediaPreviewModal from './MediaPreviewModal';
import { useCaptureCameraMode } from '../../hooks/useCaptureCameraMode';
import type { MediaFile } from '../../services/mediaService';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { whiteAlpha } from '../../components/ui/designTokensStatic';

import { NEAR_BLACK } from '../ui/designTokensStatic';
/** כרום מעל מדיה (מצלמה / סטורי) — טוקנים קבועים, פריט 44 */
const M = StaticDesignTokens.colors.onMedia;

export type ChatAttachCameraResult = {
  uri: string;
  width?: number;
  height?: number;
  mediaType?: 'image' | 'video';
  durationMs?: number;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onCapture: (result: ChatAttachCameraResult) => void;
  /** שליחה מהפריביו שנפתח מיד אחרי הצילום, בלי לחזור לצ'אט. */
  onCommit?: (result: ChatAttachCameraResult, caption: string) => void | Promise<void>;
  /** הטקסט שכבר הוקלד בתיבת ההודעה — עובר לכיתוב התמונה (QA 1.2) */
  initialCaption?: string;
};

type CaptureMode = 'photo' | 'video';

const SCREEN_W = Dimensions.get('window').width;
const MODE_PILL_W = 78;
const MODE_PILL_GAP = 6;
const MODE_SPRING = { damping: 22, stiffness: 220, mass: 0.8 };
const RECORD_RED = M.record;

function shotToMediaFile(shot: ChatAttachCameraResult): MediaFile {
  const isVideo = shot.mediaType === 'video';
  return {
    id: `camera-${shot.uri}`,
    uri: shot.uri,
    type: isVideo ? 'video' : 'image',
    name: isVideo ? `video_${Date.now()}.mp4` : `photo_${Date.now()}.jpg`,
    width: shot.width,
    height: shot.height,
    duration: shot.durationMs != null ? shot.durationMs / 1000 : undefined,
    thumbnail_url: shot.uri,
  };
}

export function ChatAttachCameraSheet({ visible, onClose, onCapture, onCommit, initialCaption }: Props) {
  const insets = useSafeAreaInsets();
  // same glass as the story camera: the theme's glass, and an icon colour that reads on it
  const cameraGlass = useGlassOverMedia();
  const themeTokens = useDesignTokens();
  const chromeInk = useIsDarkCanvas() ? M.text : themeTokens.colors.text.primary;
  const [permission, requestPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [flashOn, setFlashOn] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>('photo');
  const modeIndex = useSharedValue(0);
  const modeDragStart = useSharedValue(0);
  const [capturing, setCapturing] = useState(false);
  const [recording, setRecording] = useState(false);
  const recordingRef = useRef(false);
  recordingRef.current = recording;
  const [shot, setShot] = useState<ChatAttachCameraResult | null>(null);
  const cameraRef = useRef<CameraView>(null);
  // Android: במצב 'video' אין צילום תמונה — מחליפים mode לפי הפעולה
  const camMode = useCaptureCameraMode();
  const recordStartedAt = useRef(0);
  const discardRecordingRef = useRef(false);
  const sentShotRef = useRef(false);

  const close = useCallback(() => {
    discardRecordingRef.current = true;
    if (recording) {
      cameraRef.current?.stopRecording();
    }
    void HapticFeedback.selection();
    onClose();
  }, [onClose, recording]);

  const flip = useCallback(() => {
    if (recording) return;
    void HapticFeedback.impactLight();
    setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
  }, [recording]);

  // הרשאה חסומה → דיאלוג «פתח הגדרות» (כמו בהתראות)
  // דיאלוג לפי הטופו לפני בקשת המערכת (במקום כפתור «אפשר מצלמה»)
  const ensurePermission = useCallback(
    () => requestCameraWithDialog(permission, requestPermission),
    [permission, requestPermission],
  );

  const ensureMic = useCallback(
    () => ensurePermissionOrSettings(micPermission, requestMicPermission, 'microphone'),
    [micPermission, requestMicPermission],
  );

  // סשן אודיו שמאפשר הקלטה לפני שמרכיבים את המצלמה (אחרת היא נתקעת על הפריים הראשון)
  const [sessionReady, setSessionReady] = useState(false);
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setSessionReady(false);
    void enterCameraAudioSession().then(() => {
      if (!cancelled) setSessionReady(true);
    });
    return () => {
      cancelled = true;
      void exitCameraAudioSession();
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    void ensurePermission();
  }, [ensurePermission, visible]);

  useEffect(() => {
    if (visible) {
      discardRecordingRef.current = false;
      sentShotRef.current = false;
      return;
    }
    setRecording(false);
    setCapturing(false);
    setCaptureMode('photo');
    modeIndex.value = 0;
    setShot(null);
  }, [modeIndex, visible]);

  const finish = useCallback((result: ChatAttachCameraResult) => {
    setShot(result);
  }, []);

  const takePhoto = useCallback(async () => {
    if (capturing || recording) return;
    const ok = await ensurePermission();
    if (!ok || !cameraRef.current) return;
    setCapturing(true);
    void HapticFeedback.impactMedium();
    try {
      await camMode.ensurePictureMode();
      if (!cameraRef.current) return;
      // בלי skipProcessing: באנדרואיד הוא החזיר את תמונת החיישן הגולמית — בלי סיבוב ובלי ביטול ההיפוך של
      // הסלפי, עם מידות לרוחב לתמונה לאורך → הבועה חתכה את האמצע והסלפי נשלח הפוך (QA 1.1 / 1.3)
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        ...(Platform.OS === 'ios' ? { shutterSound: true } : {}),
      });
      if (!photo?.uri) return;
      finish({
        uri: photo.uri,
        width: photo.width,
        height: photo.height,
        mediaType: 'image',
      });
    } catch {
      legacyAlert(i18n.t('auto.components__chat__ChatAttachCameraSheet.s1'), i18n.t('auto.components__chat__ChatAttachCameraSheet.s2'));
    } finally {
      setCapturing(false);
    }
  }, [camMode, capturing, ensurePermission, finish, recording]);

  const stopRecording = useCallback(() => {
    cameraRef.current?.stopRecording();
  }, []);

  const startRecording = useCallback(async () => {
    if (recording || capturing || !cameraRef.current) return;
    const camOk = await ensurePermission();
    const micOk = await ensureMic();
    if (!camOk || !micOk || !cameraRef.current) return;
    setRecording(true);
    void HapticFeedback.impactMedium();
    try {
      await camMode.ensureVideoMode();
      if (!cameraRef.current) return;
      recordStartedAt.current = Date.now();
      const video = await cameraRef.current.recordAsync({ maxDuration: 60 });
      if (discardRecordingRef.current || !video?.uri) return;
      finish({
        uri: video.uri,
        mediaType: 'video',
        durationMs: Date.now() - recordStartedAt.current,
      });
    } catch {
      if (!discardRecordingRef.current) {
        legacyAlert(i18n.t('auto.components__chat__ChatAttachCameraSheet.s1'), i18n.t('auto.components__chat__ChatAttachCameraSheet.s3'));
      }
    } finally {
      setRecording(false);
    }
  }, [camMode, capturing, ensureMic, ensurePermission, finish, recording]);

  const onShutter = useCallback(() => {
    if (captureMode === 'video') {
      if (recording) stopRecording();
      else void startRecording();
      return;
    }
    void takePhoto();
  }, [captureMode, recording, startRecording, stopRecording, takePhoto]);

  // גלריה בתוך המסך (לא בוחר המערכת) — לא יוצאים מהמצלמה
  const [galleryOpen, setGalleryOpen] = useState(false);
  const openGallery = useCallback(() => {
    if (recording || capturing) return;
    void HapticFeedback.selection();
    // אנדרואיד: בוחר התמונות של המערכת (Photo Picker) — בלי הרשאת READ_MEDIA_*, לפי מדיניות Google Play
    if (Platform.OS === 'android') {
      void (async () => {
        try {
          const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1 });
          const a = res.canceled ? null : res.assets[0];
          if (!a) return;
          finish({
            uri: a.uri,
            width: a.width,
            height: a.height,
            mediaType: a.type === 'video' ? 'video' : 'image',
            durationMs: a.duration ?? undefined,
          });
        } catch (err) {
          logger.error('ChatAttachCameraSheet', 'system picker failed', err);
        }
      })();
      return;
    }
    setGalleryOpen(true);
  }, [capturing, finish, recording]);
  const onGalleryPick = useCallback(
    (pick: InAppGalleryPick) => {
      setGalleryOpen(false);
      finish(pick);
    },
    [finish],
  );

  const commitMode = useCallback((idx: number) => {
    const mode: CaptureMode = idx <= 0 ? 'photo' : 'video';
    if (recordingRef.current) {
      if (mode !== 'photo') return;
      stopRecording();
    }
    setCaptureMode((current) => {
      if (current !== mode) void HapticFeedback.selection();
      return mode;
    });
  }, [stopRecording]);

  const switchMode = useCallback((mode: CaptureMode) => {
    if (recording && mode === 'video') return;
    if (recording && mode === 'photo') stopRecording();
    modeIndex.value = withSpring(mode === 'photo' ? 0 : 1, MODE_SPRING);
    if (captureMode !== mode) void HapticFeedback.selection();
    setCaptureMode(mode);
  }, [captureMode, modeIndex, recording, stopRecording]);

  const modeSwipe = Gesture.Pan()
    .maxPointers(1)
    .activeOffsetX([-28, 28])
    .failOffsetY([-18, 18])
    .enabled(!recording && !capturing)
    .onStart(() => {
      'worklet';
      modeDragStart.value = modeIndex.value;
    })
    .onUpdate((e) => {
      'worklet';
      const raw = modeDragStart.value + -e.translationX / SCREEN_W;
      modeIndex.value = Math.max(0, Math.min(1, raw));
    })
    .onEnd((e) => {
      'worklet';
      let target = Math.round(modeIndex.value);
      if (e.velocityX < -400) target = Math.min(1, Math.ceil(modeIndex.value));
      else if (e.velocityX > 400) target = Math.max(0, Math.floor(modeIndex.value));
      modeIndex.value = withSpring(target, MODE_SPRING);
      runOnJS(commitMode)(target);
    });

  const modeHighlightStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: modeIndex.value * (MODE_PILL_W + MODE_PILL_GAP) }],
  }));
  const photoLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(modeIndex.value, [0, 1], [1, 0.5]),
  }));
  const videoLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(modeIndex.value, [0, 1], [0.5, 1]),
  }));

  const previewFiles = useMemo(
    () => (shot ? [shotToMediaFile(shot)] : []),
    [shot],
  );

  if (!visible) return null;

  const granted = permission?.granted === true;
  const frame = stableCameraPreviewFrame();

  return (
    <Modal
      visible={visible}
      animationType={shot ? 'none' : 'slide'}
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (shot) setShot(null);
        else close();
      }}
    >
      <GestureHandlerRootView style={styles.root}>
        {shot ? (
          <MediaPreviewModal
            embedded
            visible
            mediaFiles={previewFiles}
            initialCaption={initialCaption}
            onClose={() => {
              if (sentShotRef.current) return;
              setShot(null);
            }}
            onSend={(_files, captions) => {
              const caption = Object.values(captions).find((line) => line.trim()) || '';
              sentShotRef.current = true;
              if (onCommit) void onCommit(shot, caption);
              else onCapture(shot);
              onClose();
            }}
          />
        ) : null}
        {shot ? null : (<>
        {granted && !sessionReady ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: M.base }]} />
        ) : granted ? (
          <GestureDetector gesture={modeSwipe}>
            <View style={[StyleSheet.absoluteFill, styles.previewStage]} collapsable={false}>
              <CameraView
                ref={cameraRef}
                // צילום תמונה: מסגרת 3:4 כמו מצלמת המכשיר — מה שרואים = מה שנשלח, בלי «זום» של
                // מילוי המסך (חיתוך 4:3 ל-9:20). וידאו נשאר במסך מלא (QA 1.3)
                style={camMode.mode === 'picture' ? styles.photoPreview : StyleSheet.absoluteFill}
                // סלפי לא הפוך בתמונה הנשלחת (כמו בוואטסאפ) — מפורש, לא רק ברירת המחדל
                mirror={false}
                {...(Platform.OS === 'android' && camMode.mode === 'picture' ? { ratio: '4:3' as const } : {})}

                facing={facing}
                mode={camMode.mode}
                flash={flashOn ? 'on' : 'off'}
                enableTorch={flashOn && facing === 'back'}
                animateShutter={false}
                // וידאו לצ'אט: 1080p (ברירת המחדל, מפורש) + 8Mbps — באנדרואיד ברירת המחדל
                // של CameraX היא ~12–20Mbps; 8Mbps H.264 ב-1080p נראה זהה ושוקל ~חצי.
                // ב-iOS ה-bitrate מוחל רק עם codec מפורש ב-recordAsync — לא משנים שם.
                videoQuality="1080p"
                videoBitrate={8_000_000}
                // אבחון קפיאה: מוכנות / שגיאת הרכבה ב-Metro
                onCameraReady={() => {
                  logger.debug('ChatAttachCamera', 'camera ready');
                  camMode.notifyCameraReady();
                }}
                onMountError={(e) => logger.error('ChatAttachCamera', 'camera mount error', e?.message)}
              />
            </View>
          </GestureDetector>
        ) : (
          // בלי הרשאה: הממשק הרגיל על רקע שחור — הבקשה בדיאלוג (בפתיחה / בלחיצה על הצילום)
          <View style={[StyleSheet.absoluteFill, { backgroundColor: M.base }]} />
        )}

        {/* «חלון» המצלמה — המצלמה במסך מלא (כמו קודם; מיכל בגודל מותאם הקפיא את התצוגה ב-iOS)
            ופסים שחורים מעליו ומתחתיו */}
        <View pointerEvents="none" style={[styles.mask, { top: 0, height: frame.top }]} />
        <View pointerEvents="none" style={[styles.mask, { top: frame.top + frame.height, bottom: 0 }]} />

        <View style={[styles.topBar, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
          <Pressable
            onPress={close}
            style={styles.circleBtn}
            accessibilityRole="button"
            accessibilityLabel={i18n.t('auto.components__chat__ChatAttachCameraSheet.s4')}
          ><GlassBackdrop interactive tint={cameraGlass} />
            <Ionicons pointerEvents="none" name="close" size={26} color={chromeInk} />
          </Pressable>
          <Pressable
            onPress={() => {
              void HapticFeedback.selection();
              setFlashOn((on) => !on);
            }}
            style={styles.circleBtn}
            accessibilityRole="button"
            accessibilityLabel={flashOn ? i18n.t('auto.components__chat__ChatAttachCameraSheet.s5') : i18n.t('auto.components__chat__ChatAttachCameraSheet.s6')}
          ><GlassBackdrop interactive tint={cameraGlass} />
            <Ionicons pointerEvents="none" name={flashOn ? 'flash' : 'flash-off'} size={22} color={chromeInk} />
          </Pressable>
        </View>

        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 8) }]} pointerEvents="box-none">
          <View style={styles.controls}>
            <View style={styles.sideCluster}>
              <Pressable
                onPress={openGallery}
                style={styles.circleBtn}
                accessibilityRole="button"
                accessibilityLabel={i18n.t('auto.components__chat__ChatAttachCameraSheet.s7')}
              ><GlassBackdrop interactive tint={cameraGlass} />
                <Ionicons pointerEvents="none" name="images" size={22} color={chromeInk} />
              </Pressable>
            </View>

            <Pressable
              onPress={onShutter}
              disabled={!granted || capturing}
              style={({ pressed }) => [
                styles.shutterOuter,
                pressed && { opacity: 0.88 },
                (!granted || capturing) && { opacity: 0.45 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={captureMode === 'video' ? (recording ? i18n.t('auto.components__chat__ChatAttachCameraSheet.s8') : i18n.t('auto.components__chat__ChatAttachCameraSheet.s9')) : i18n.t('auto.components__chat__ChatAttachCameraSheet.s10')}
            >
              {capturing ? (
                <ActivityIndicator color={M.text} />
              ) : (
                <View
                  style={[
                    styles.shutterInner,
                    captureMode === 'video' && styles.shutterVideo,
                    recording && styles.shutterRecording,
                  ]}
                />
              )}
            </Pressable>

            <View style={[styles.sideCluster, styles.sideClusterEnd]}>
              <Pressable
                onPress={flip}
                style={styles.circleBtn}
                accessibilityRole="button"
                accessibilityLabel={i18n.t('auto.components__chat__ChatAttachCameraSheet.s11')}
              ><GlassBackdrop interactive tint={cameraGlass} />
                <Ionicons pointerEvents="none" name="camera-reverse-outline" size={26} color={chromeInk} />
              </Pressable>
            </View>
          </View>

          <View style={styles.modeBar}>
            <View style={styles.modeTrack}>
              <Animated.View style={[styles.modeHighlight, modeHighlightStyle]} />
              <Pressable
                onPress={() => switchMode('photo')}
                style={styles.modePill}
                accessibilityRole="button"
                accessibilityState={{ selected: captureMode === 'photo' }}
                accessibilityLabel={i18n.t('auto.components__chat__ChatAttachCameraSheet.s12')}
              >
                <Animated.Text style={[styles.modeLabel, photoLabelStyle]}>{i18n.t('auto.components__chat__ChatAttachCameraSheet.s12')}</Animated.Text>
              </Pressable>
              <Pressable
                onPress={() => switchMode('video')}
                style={styles.modePill}
                accessibilityRole="button"
                accessibilityState={{ selected: captureMode === 'video' }}
                accessibilityLabel={i18n.t('auto.components__chat__ChatAttachCameraSheet.s13')}
              >
                <Animated.Text style={[styles.modeLabel, videoLabelStyle]}>{i18n.t('auto.components__chat__ChatAttachCameraSheet.s13')}</Animated.Text>
              </Pressable>
            </View>
          </View>
        </View>
        </>)}
        {shot ? null : (
          <InAppGalleryPanel
            visible={galleryOpen}
            onClose={() => setGalleryOpen(false)}
            onPick={onGalleryPick}
          />
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  previewStage: {
    backgroundColor: M.base,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoPreview: {
    width: SCREEN_W,
    height: (SCREEN_W * 4) / 3,
  },
  root: {
    flex: 1,
    backgroundColor: M.base,
  },
  permissionFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 32,
    backgroundColor: M.base,
  },
  permissionText: {
    ...appPhysicalRightText,
    color: M.textMuted,
    fontSize: APP_TYPE.body.fontSize,
    textAlign: 'center',
  },
  permissionBtn: {
    marginTop: 8,
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: M.text,
  },
  permissionBtnLabel: {
    fontSize: APP_TYPE.body.fontSize,
    fontWeight: '600',
    color: NEAR_BLACK,
  },
  mask: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: M.base,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    direction: ROOT_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
  },
  controls: {
    direction: ROOT_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingBottom: 16,
  },
  sideCluster: {
    width: 112,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  sideClusterEnd: {
    justifyContent: 'flex-end',
  },
  circleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    // זכוכית בהירה — קריאה גם על הפסים השחורים וגם על התמונה
    backgroundColor: HAS_LIQUID_GLASS ? 'transparent' : whiteAlpha(0.16),
  },
  shutterOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
    borderColor: M.text,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  shutterInner: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: M.text,
  },
  shutterVideo: {
    backgroundColor: RECORD_RED,
  },
  shutterRecording: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: RECORD_RED,
  },
  modeBar: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 8,
  },
  modeTrack: {
    direction: 'ltr',
    flexDirection: 'row',
    backgroundColor: whiteAlpha(0.14),
    borderRadius: 22,
    padding: 3,
    gap: MODE_PILL_GAP,
  },
  modeHighlight: {
    position: 'absolute',
    top: 3,
    left: 3,
    width: MODE_PILL_W,
    height: 32,
    borderRadius: 19,
    backgroundColor: whiteAlpha(0.22),
  },
  modePill: {
    width: MODE_PILL_W,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
  },
  modeLabel: {
    fontSize: APP_TYPE.cardSubtitle.fontSize,
    lineHeight: APP_TYPE.cardSubtitle.lineHeight,
    fontWeight: '700',
    color: M.text,
    writingDirection: TEXT_DIR,
  },
});
