import { ROOT_DIR } from '../../lib/i18n/direction';
import { GlassBackdrop, glassBg, HAS_LIQUID_GLASS } from '../ui/GlassBackdrop';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { ActivityIndicator } from '../ui/AppSpinner';
import { Image as ExpoImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_TYPE } from '../ui/appType';
import {
  getMediaLibraryReadStatus,
  loadMediaRecentsPage,
  peekMediaRecents,
  requestMediaLibraryRead,
  resolveMediaRecentLocalUri,
  type MediaRecentAsset,
} from '../../lib/mediaRecentsCache';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { openAppSettings } from '../../lib/cameraSession';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { whiteAlpha } from '../../components/ui/designTokensStatic';

import { formatClock } from '../../utils/format/date';
const formatDuration = (sec: number) => formatClock(Math.round(sec || 0));
/** כרום מעל מדיה — טוקנים קבועים (פריט 44) */
const M = StaticDesignTokens.colors.onMedia;

const COLS = 4;
const GAP = 2;

export type InAppGalleryPick = {
  uri: string;
  width?: number;
  height?: number;
  mediaType: 'image' | 'video';
  durationMs?: number;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onPick: (pick: InAppGalleryPick) => void;
};

/**
 * גלריית המכשיר בתוך מסך המצלמה (צ'אט / סטורי) — במקום בוחר התמונות של המערכת,
 * כך שלא יוצאים מהמסך. עולה מלמטה מעל המצלמה; בחירה אחת סוגרת וממשיכה לפריוויו.
 */
export function InAppGalleryPanel(props: Props) {
  return Platform.OS === 'android' ? <AndroidSystemGallery {...props} /> : <DeviceGalleryPanel {...props} />;
}

/**
 * אנדרואיד: אין הרשאת קריאה לגלריה (מדיניות Google Play) — פותחים את Photo Picker של המערכת,
 * שלא דורש הרשאה, ומחזירים את הבחירה באותו פורמט.
 */
function AndroidSystemGallery({ visible, onClose, onPick }: Props) {
  const onPickRef = useRef(onPick);
  const onCloseRef = useRef(onClose);
  onPickRef.current = onPick;
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1 }).catch(
        () => null,
      );
      if (cancelled) return;
      const a = res && !res.canceled ? res.assets[0] : undefined;
      if (!a) {
        onCloseRef.current();
        return;
      }
      void HapticFeedback.selection();
      const isVideo = a.type === 'video';
      onPickRef.current({
        uri: a.uri,
        width: a.width || undefined,
        height: a.height || undefined,
        mediaType: isVideo ? 'video' : 'image',
        durationMs: isVideo && a.duration ? Math.round(a.duration) : undefined,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);
  return null;
}

function DeviceGalleryPanel({ visible, onClose, onPick }: Props) {
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const cell = Math.floor((screenW - GAP * (COLS - 1)) / COLS);
  const cached = peekMediaRecents('all');
  const [assets, setAssets] = useState<MediaRecentAsset[]>(cached?.assets ?? []);
  const [cursor, setCursor] = useState<string | null>(cached?.endCursor ?? null);
  const [hasMore, setHasMore] = useState(cached?.hasNextPage ?? true);
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(!cached);
  const loadingMoreRef = useRef(false);
  const [mounted, setMounted] = useState(visible);
  const [resolving, setResolving] = useState(false);

  const y = useSharedValue(screenH);
  useEffect(() => {
    if (visible) setMounted(true);
    y.value = withTiming(visible ? 0 : screenH, {
      duration: 260,
      easing: Easing.out(Easing.cubic),
    });
    if (!visible) {
      const t = setTimeout(() => setMounted(false), 280);
      return () => clearTimeout(t);
    }
  }, [visible, screenH, y]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      const status = await getMediaLibraryReadStatus();
      const readable = status.readable || (status.canAskAgain && (await requestMediaLibraryRead()));
      if (cancelled) return;
      if (!readable) {
        setDenied(true);
        setLoading(false);
        return;
      }
      setDenied(false);
      try {
        const page = await loadMediaRecentsPage('all');
        if (cancelled) return;
        setAssets(page.assets);
        setCursor(page.endCursor);
        setHasMore(page.hasNextPage);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMoreRef.current || !cursor) return;
    loadingMoreRef.current = true;
    try {
      const page = await loadMediaRecentsPage('all', cursor);
      setAssets((prev) => [...prev, ...page.assets]);
      setCursor(page.endCursor);
      setHasMore(page.hasNextPage);
    } finally {
      loadingMoreRef.current = false;
    }
  }, [cursor, hasMore]);

  const pick = useCallback(
    async (asset: MediaRecentAsset) => {
      void HapticFeedback.selection();
      const isVideo = asset.mediaType === 'video';
      let uri = await resolveMediaRecentLocalUri(asset.id, asset.uri, { isVideo });
      // וידאו ב-iCloud: אין קובץ מקומי (ph://) — הנגן מציג שחור. מבקשים מהמערכת להוריד
      if (uri.startsWith('ph://')) {
        setResolving(true);
        try {
          uri = await resolveMediaRecentLocalUri(asset.id, asset.uri, { downloadFromNetwork: true, isVideo });
        } finally {
          setResolving(false);
        }
      }
      onPick({
        uri,
        width: asset.width || undefined,
        height: asset.height || undefined,
        mediaType: isVideo ? 'video' : 'image',
        durationMs: isVideo && asset.duration > 0 ? Math.round(asset.duration * 1000) : undefined,
      });
    },
    [onPick],
  );

  if (!mounted) return null;

  return (
    <Animated.View style={[styles.root, { paddingTop: insets.top }, slide]}>
      <View style={styles.header}>
        <Pressable onPress={onClose} style={styles.circleBtn} accessibilityRole="button" accessibilityLabel={i18n.t('auto.components__chat__InAppGalleryPanel.s1')}><GlassBackdrop clear />
          <Ionicons name="chevron-down" size={24} color={M.text} />
        </Pressable>
        <Text style={styles.title}>{i18n.t('auto.components__chat__InAppGalleryPanel.s2')}</Text>
        <View style={styles.circleSpacer} />
      </View>

      {denied ? (
        <View style={styles.center}>
          <Text style={styles.message}>{i18n.t('auto.components__chat__InAppGalleryPanel.s3')}</Text>
          <Pressable onPress={openAppSettings} style={styles.settingsBtn} accessibilityRole="button">
            <Text style={styles.settingsBtnText}>{i18n.t('auto.components__chat__InAppGalleryPanel.s4')}</Text>
          </Pressable>
        </View>
      ) : loading && assets.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={M.text} />
        </View>
      ) : (
        <FlatList
          data={assets}
          keyExtractor={(a) => a.id}
          numColumns={COLS}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ gap: GAP, paddingBottom: insets.bottom + 12 }}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.6}
          initialNumToRender={24}
          windowSize={7}
          removeClippedSubviews
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => void pick(item)}
              activeOpacity={0.85}
              style={{ width: cell, height: cell }}
              accessibilityRole="button"
              accessibilityLabel={item.mediaType === 'video' ? i18n.t('auto.components__chat__InAppGalleryPanel.s5') : i18n.t('auto.components__chat__InAppGalleryPanel.s6')}
            >
              <ExpoImage
                source={{ uri: item.uri }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={item.id}
                transition={0}
              />
              {item.mediaType === 'video' ? (
                <View style={styles.videoBadge} pointerEvents="none">
                  <Ionicons name="videocam" size={12} color={M.text} />
                  <Text style={styles.videoText}>{formatDuration(item.duration)}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          )}
        />
      )}
      {resolving ? (
        <View style={styles.resolving} pointerEvents="auto">
          <ActivityIndicator color={M.text} />
          <Text style={styles.message}>{i18n.t('auto.components__chat__InAppGalleryPanel.s7')}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
}


const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: M.base,
    zIndex: 50,
    // מעל שכבות הכרום של המצלמה (באנדרואיד הסדר לפי elevation)
    elevation: 60,
  },
  header: {
    direction: ROOT_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HAS_LIQUID_GLASS ? 'transparent' : whiteAlpha(0.14),
  },
  circleSpacer: {
    width: 44,
    height: 44,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    color: M.text,
    fontSize: APP_TYPE.sectionTitle.fontSize,
    lineHeight: APP_TYPE.sectionTitle.lineHeight,
    fontWeight: APP_TYPE.sectionTitle.fontWeight,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  message: {
    color: whiteAlpha(0.75),
    fontSize: APP_TYPE.cardBody.fontSize,
    lineHeight: APP_TYPE.cardBody.lineHeight,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  resolving: {
    ...StyleSheet.absoluteFill,
    backgroundColor: StaticDesignTokens.colors.onMedia.scrimMedium,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  settingsBtn: {
    marginTop: 16,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: whiteAlpha(0.16),
  },
  settingsBtnText: {
    color: M.text,
    fontSize: APP_TYPE.cardTitle.fontSize,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
  },
  videoBadge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: StaticDesignTokens.colors.onMedia.scrimMedium,
  },
  videoText: {
    color: M.text,
    fontSize: APP_TYPE.caption.fontSize,
    fontVariant: ['tabular-nums'],
  },
});

export default InAppGalleryPanel;
