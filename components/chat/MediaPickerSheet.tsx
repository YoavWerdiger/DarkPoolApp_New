import { ROOT_DIR, UI_DIR } from '../../lib/i18n/direction';
import { GlassBackdrop, glassBg } from '../ui/GlassBackdrop';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import {
  FlatList,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { ActivityIndicator } from '../ui/AppSpinner';
import { Image as ExpoImage } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  AtSign,
  Camera,
  ChartColumnBig,
  FileText,
  Images,
  Mic,
  type LucideIcon,
} from '../ui/icons';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import UIButton from '../ui/UIButton';
import { ChatBottomSheet, ChatSheetTopoHeader } from './ChatBottomSheet';
import { APP_LAYOUT } from '../ui/appLayout';
import { DAY_NAV_BUTTON_SIZE, headerExitButtonFill } from '../ui/DayNavBlurButton';
import { sheetContentBottomPadding } from '../ui/BottomSheet/sheetGlass';
import { useDesignTokens } from '../ui/DesignTokens';
import { APP_TYPE, appPhysicalRightText } from '../ui/appType';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { runAfterSheetDismiss } from './mediaPickerLaunch';
import { SHEET_CLOSE_MS } from '../ui/BottomSheet/sheetMotion';
import {
  MEDIA_ATTACH_EXPANDED_SNAP,
  MEDIA_ATTACH_FIRST_PAGE,
  MEDIA_ATTACH_GRID_COLS,
  MEDIA_ATTACH_GRID_GAP,
  MEDIA_ATTACH_GRID_ROW,
  MEDIA_ATTACH_ACTION_BTN_PX,
  MEDIA_ATTACH_ACTION_ROW_GAP,
  MEDIA_ATTACH_PRIMARY_ROW_PX,
  MEDIA_ATTACH_PEEK_THUMBS,
  MEDIA_ATTACH_PEEK_THUMB_GAP,
  MEDIA_ATTACH_PEEK_THUMB_PX,
  MEDIA_ATTACH_PEEK_THUMB_RADIUS,
  MEDIA_ATTACH_PEEK_STRIP_GAP,
  MEDIA_ATTACH_PERMISSION_CTA,
  mediaAttachActionColumns,
  MEDIA_ATTACH_SKELETON_CELLS,
  MEDIA_ATTACH_SNAP_POINTS,
  formatMediaDuration,
  mediaAttachActionsBlockHeightPx,
  mediaAttachCellSize,
  mediaAttachPeekPlan,
  mediaAttachPresentation,
  mediaAttachShouldQueryLibrary,
  toggleMediaSelection,
  type MediaAttachPermission,
  mediaAttachSelectionPeekSnap,
} from '../../lib/mediaAttachSheet';
import { DayNavBlurButton } from '../ui/DayNavBlurButton';
import { ChatAttachCameraSheet } from './ChatAttachCameraSheet';
import {
  filterRecentsByKind,
  getMediaLibraryReadStatus,
  loadMediaRecentsPage,
  peekMediaRecents,
  prefetchMediaRecents,
  recentToPicked,
  requestMediaLibraryRead,
  scheduleMediaRecentsPrefetch,
  type MediaRecentAsset,
  type MediaRecentsKind,
  type PickedRecentMedia,
} from '../../lib/mediaRecentsCache';
import type { ViewInstance } from 'react-native';
import { blackAlpha, whiteAlpha } from '../../components/ui/designTokensStatic';

import { PURE_WHITE, NEAR_BLACK } from '../ui/designTokensStatic';
export type { PickedRecentMedia };

const ATTACH_SNAP_POINTS: number[] = [...MEDIA_ATTACH_SNAP_POINTS];

type AttachOpenLock = {
  snaps: number[];
  thumbs: MediaRecentAsset[];
};

function countSecondaryAttachActions(input: {
  onDocument?: boolean;
  onMention?: boolean;
  onAudio?: boolean;
  onPoll?: boolean;
}): number {
  let n = 0;
  if (input.onDocument) n += 1;
  if (input.onMention) n += 1;
  if (input.onAudio) n += 1;
  if (input.onPoll) n += 1;
  return n;
}

const PEEK_MORE_ID = '__peek_more__';
/** אריח «הכל» בסוף רצועת האחרונים */
const PEEK_MORE_ITEM = { id: PEEK_MORE_ID } as MediaRecentAsset;

function lockAttachOpen(input: {
  kind: MediaRecentsKind;
  screenHeight: number;
  thumbSize: number;
  bottomPad: number;
  secondaryCount: number;
  primaryCount: number;
}): AttachOpenLock {
  const hit = peekMediaRecents(input.kind) ?? peekMediaRecents('all');
  const cached = filterRecentsByKind(hit?.assets ?? [], input.kind);
  const plan = mediaAttachPeekPlan({
    screenHeight: input.screenHeight,
    thumbSize: input.thumbSize,
    bottomPad: input.bottomPad,
    cachedCount: cached.length,
    secondaryCount: input.secondaryCount,
    primaryCount: input.primaryCount,
  });
  return {
    snaps: [plan.peekSnap, MEDIA_ATTACH_EXPANDED_SNAP],
    thumbs: plan.showPeekRecents ? cached.slice(0, MEDIA_ATTACH_PEEK_THUMBS) : [],
  };
}

type ActionId = 'camera' | 'gallery' | 'document' | 'audio' | 'poll' | 'mention';

type SheetAction = {
  id: ActionId;
  icon: LucideIcon;
  label: string;
  run: () => void;
};

export type MediaPickerSheetProps = {
  visible: boolean;
  onClose: () => void;
  onPickedMedia?: (items: PickedRecentMedia[]) => void;
  onCamera?: () => void;
  /** נשמר לתאימות — הגלריה נפתחת בתוך השיט, לא בבורר מערכת. */
  onGallery?: () => void;
  onVideo?: () => void;
  onDocument?: () => void;
  onAudio?: () => void;
  onPoll?: () => void;
  /** נשמר לתאימות — «שיתוף» הוסר מהשיט. */
  onEntity?: () => void;
  onMention?: () => void;
  kind?: MediaRecentsKind;
  allowsMultiple?: boolean;
  selectionLimit?: number;
  /** מצלמת אפליקציה מלאה (ברירת מחדל) או בורר מערכת — לסטוריז עם עריכה. */
  cameraLaunch?: 'builtin' | 'system';
  showCamera?: boolean;
  /** מצלמה מ-fullscreen מחוץ לשיט (מומלץ בצ'אט — Modal אחרי dismiss). */
  onBuiltinCamera?: () => void;
  /** שליחה מהפריביו של המצלמה, בלי לפתוח פריביו נוסף אחרי חזרה לצ'אט. */
  onCameraCommit?: (result: { uri: string; width?: number; height?: number; mediaType?: 'image' | 'video'; durationMs?: number }, caption: string) => void | Promise<void>;
};

export default function MediaPickerSheet({
  visible,
  onClose,
  onPickedMedia,
  onCamera,
  onDocument,
  onAudio,
  onPoll,
  onMention,
  kind = 'all',
  allowsMultiple = true,
  selectionLimit = 10,
  cameraLaunch,
  showCamera,
  onBuiltinCamera,
  onCameraCommit,
}: MediaPickerSheetProps) {
  const tokens = useDesignTokens();
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const safeBottom = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const sheetBottomPad = useMemo(
    () => sheetContentBottomPadding(safeBottom),
    [safeBottom],
  );

  const cached = peekMediaRecents(kind) ?? peekMediaRecents('all');
  const [assets, setAssets] = useState<MediaRecentAsset[]>(() =>
    filterRecentsByKind(cached?.assets ?? [], kind).slice(0, MEDIA_ATTACH_FIRST_PAGE),
  );
  const [hasNextPage, setHasNextPage] = useState(cached?.hasNextPage ?? false);
  const [cursor, setCursor] = useState<string | null>(cached?.endCursor ?? null);
  const [permission, setPermission] = useState<MediaAttachPermission>(
    cached ? 'granted' : 'unknown',
  );
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [snapIndex, setSnapIndex] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const loadingMoreRef = useRef(false);
  const openLockRef = useRef<AttachOpenLock | null>(null);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const cellSize = useMemo(() => mediaAttachCellSize(screenW), [screenW]);
  const expanded = snapIndex > 0;
  const secondaryCount = useMemo(
    () =>
      countSecondaryAttachActions({
        onDocument: !!onDocument,
        onMention: !!onMention,
        onAudio: !!onAudio,
        onPoll: !!onPoll,
      }),
    [onAudio, onDocument, onMention, onPoll],
  );

  const cameraMode = cameraLaunch ?? (onCamera ? 'system' : 'builtin');
  const showCameraButton =
    showCamera !== false && (onCamera != null || onPickedMedia != null);

  if (visible && openLockRef.current == null) {
    openLockRef.current = lockAttachOpen({
      kind,
      screenHeight: screenH,
      thumbSize: MEDIA_ATTACH_PEEK_THUMB_PX,
      bottomPad: sheetBottomPad,
      secondaryCount,
      primaryCount: showCameraButton ? 2 : 1,
    });
  }
  const openLock = openLockRef.current;
  const peekThumbs = openLock?.thumbs ?? [];
  // אחרי בחירה מהאחרונים (בתצוגה המקוצרת) — השיט מתכווץ לתוכן: אחרונים + כפתור העלאה
  const peekHasSelection = allowsMultiple && selectedIds.length > 0 && snapIndex === 0;
  const selectionPeekSnap = useMemo(
    () =>
      mediaAttachSelectionPeekSnap({
        screenHeight: screenH,
        thumbSize: MEDIA_ATTACH_PEEK_THUMB_PX,
        bottomPad: sheetBottomPad,
        hasThumbs: peekThumbs.length > 0,
      }),
    [screenH, sheetBottomPad, peekThumbs.length],
  );
  const attachSnaps = useMemo(() => {
    const base = openLock?.snaps ?? ATTACH_SNAP_POINTS;
    return peekHasSelection ? [selectionPeekSnap, ...base.slice(1)] : base;
  }, [openLock, peekHasSelection, selectionPeekSnap]);

  const applyPage = useCallback(
    (page: { assets: MediaRecentAsset[]; hasNextPage: boolean; endCursor: string | null }) => {
      setAssets(filterRecentsByKind(page.assets, kind));
      setHasNextPage(page.hasNextPage);
      setCursor(page.endCursor);
      setPermission('granted');
      setLoading(false);
    },
    [kind],
  );

  useEffect(() => {
    if (visible) return;
    setSnapIndex(0);
    setSelectedIds([]);
    const t = setTimeout(() => {
      openLockRef.current = null;
    }, SHEET_CLOSE_MS + 50);
    return () => clearTimeout(t);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const warm = scheduleMediaRecentsPrefetch(kind);
    return () => warm.cancel();
  }, [kind, visible]);

  useEffect(() => {
    if (!visible || !mediaAttachShouldQueryLibrary(expanded)) return;
    const hit = peekMediaRecents(kind) ?? peekMediaRecents('all');
    if (hit) applyPage(hit);
    else setLoading(true);
    let cancelled = false;
    void (async () => {
      const status = await getMediaLibraryReadStatus();
      if (cancelled) return;
      if (!status.readable) {
        setPermission(hit ? 'granted' : 'denied');
        setLoading(false);
        return;
      }
      const page = await prefetchMediaRecents(kind);
      if (cancelled) return;
      if (page) applyPage(page);
      else {
        setPermission('denied');
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyPage, expanded, kind, visible]);

  const loadMore = useCallback(async () => {
    if (!visible || !expanded || !hasNextPage || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await loadMediaRecentsPage(kind, cursor);
      setAssets((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...page.assets.filter((item) => !seen.has(item.id))];
      });
      setHasNextPage(page.hasNextPage);
      setCursor(page.endCursor);
    } catch {
      /* keep current page */
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [cursor, expanded, hasNextPage, kind, visible]);

  const emitPick = useCallback(
    (picked: MediaRecentAsset[]) => {
      if (picked.length === 0) return;
      void HapticFeedback.selection();
      const mapped = picked.map(recentToPicked);
      onClose();
      // פריוויו הוא Modal. פתיחה לפני שהשיט נסגר מקפיאה את המקלדת ב-iOS.
      runAfterSheetDismiss(() => {
        onPickedMedia?.(mapped);
      });
    },
    [onClose, onPickedMedia],
  );

  const onPressAsset = useCallback(
    (asset: MediaRecentAsset) => {
      if (!allowsMultiple) {
        emitPick([asset]);
        return;
      }
      setSelectedIds((prev) => toggleMediaSelection(prev, asset.id, selectionLimit));
    },
    [allowsMultiple, emitPick, selectionLimit],
  );

  const confirmSelection = useCallback(() => {
    const picked = selectedIds
      .map((id) => assets.find((asset) => asset.id === id))
      .filter((asset): asset is MediaRecentAsset => !!asset);
    emitPick(picked);
  }, [assets, emitPick, selectedIds]);

  const launchSystem = useCallback(
    (action?: () => void) => {
      if (!action) return;
      onClose();
      runAfterSheetDismiss(action);
    },
    [onClose],
  );

  const expandGallery = useCallback(() => {
    void HapticFeedback.selection();
    setSnapIndex(1);
  }, []);

  const collapseGallery = useCallback(() => {
    void HapticFeedback.selection();
    setSnapIndex(0);
  }, []);

  const openCamera = useCallback(() => {
    if (cameraMode === 'system' && onCamera) {
      launchSystem(onCamera);
      return;
    }
    void HapticFeedback.selection();
    onClose();
    runAfterSheetDismiss(() => {
      if (onBuiltinCamera) onBuiltinCamera();
      else setCameraOpen(true);
    });
  }, [cameraMode, launchSystem, onBuiltinCamera, onCamera, onClose]);

  const onBuiltinCapture = useCallback(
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
      onPickedMedia?.([picked]);
    },
    [onPickedMedia],
  );

  const requestPermission = useCallback(() => {
    // אנדרואיד: אין הרשאת READ_MEDIA_* (מדיניות Google Play) — עוברים לבוחר של המערכת
    if (Platform.OS === 'android') {
      void (async () => {
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: kind === 'photo' ? ['images'] : kind === 'video' ? ['videos'] : ['images', 'videos'],
          allowsMultipleSelection: allowsMultiple,
          selectionLimit,
          quality: 1,
        }).catch(() => null);
        if (!res || res.canceled || res.assets.length === 0) return;
        const now = Date.now();
        onPickedMedia?.(
          res.assets.map((a, i): PickedRecentMedia => {
            const isVideo = a.type === 'video';
            return {
              id: `picker-${now}-${i}`,
              uri: a.uri,
              thumbnailUri: a.uri,
              type: isVideo ? 'video' : 'image',
              name: a.fileName || (isVideo ? `video_${now}_${i}.mp4` : `photo_${now}_${i}.jpg`),
              width: a.width,
              height: a.height,
              duration: a.duration != null ? a.duration / 1000 : undefined,
            };
          }),
        );
      })();
      return;
    }
    void requestMediaLibraryRead().then((ok) => {
      if (!ok) {
        setPermission('denied');
        return;
      }
      setPermission('granted');
      setLoading(true);
      void prefetchMediaRecents(kind).then((page) => {
        if (page) applyPage(page);
        else setLoading(false);
      });
    });
  }, [allowsMultiple, applyPage, kind, onPickedMedia, selectionLimit]);

  const secondaryActions = useMemo<SheetAction[]>(() => {
    const next: SheetAction[] = [];
    if (onDocument) {
      next.push({ id: 'document', icon: FileText, label: i18n.t('auto.components__chat__MediaPickerSheet.s1'), run: () => launchSystem(onDocument) });
    }
    if (onAudio) {
      next.push({ id: 'audio', icon: Mic, label: i18n.t('auto.components__chat__MediaPickerSheet.s2'), run: () => launchSystem(onAudio) });
    }
    if (onPoll) {
      next.push({ id: 'poll', icon: ChartColumnBig, label: i18n.t('auto.components__chat__MediaPickerSheet.s3'), run: () => launchSystem(onPoll) });
    }
    if (onMention) {
      next.push({ id: 'mention', icon: AtSign, label: i18n.t('auto.components__chat__MediaPickerSheet.s4'), run: () => launchSystem(onMention) });
    }
    return next;
  }, [launchSystem, onAudio, onDocument, onMention, onPoll]);

  const ui = mediaAttachPresentation({
    permission,
    cachedCount: assets.length,
    loading,
    expanded,
  });
  const fabBottom = expanded
    ? sheetBottomPad
    : sheetBottomPad +
      mediaAttachActionsBlockHeightPx(secondaryCount, showCameraButton ? 2 : 1) +
      12;
  // בגלריה המלאה הפאנל של השיט גבוה מהחלק הנראה — מודדים כמה ממנו מתחת לקצה המסך
  const rootRef = useRef<ViewInstance>(null);
  const [hiddenBelow, setHiddenBelow] = useState(0);
  useEffect(() => {
    if (!expanded) {
      setHiddenBelow(0);
      return;
    }
    const t = setTimeout(() => {
      rootRef.current?.measureInWindow((_x, y, _w, h) => {
        setHiddenBelow(Math.max(0, Math.round(y + h - screenH)));
      });
    }, 420);
    return () => clearTimeout(t);
  }, [expanded, screenH]);

  const styles = useMemo(
    () => createStyles(tokens, sheetBottomPad, fabBottom + hiddenBelow),
    [fabBottom, hiddenBelow, sheetBottomPad, tokens],
  );

  const renderThumb = useCallback(
    (item: MediaRecentAsset, size: number, rounded: boolean) => {
      const selected = selectedSet.has(item.id);
      const order = selected ? selectedIds.indexOf(item.id) + 1 : 0;
      const duration = item.mediaType === 'video' ? formatMediaDuration(item.duration) : '';
      return (
        <TouchableOpacity
          onPress={() => onPressAsset(item)}
          activeOpacity={0.85}
          style={[{ width: size, height: size }, rounded && styles.thumbRounded]}
          accessibilityRole="button"
          accessibilityLabel={item.mediaType === 'video' ? i18n.t('auto.components__chat__MediaPickerSheet.s5') : i18n.t('auto.components__chat__MediaPickerSheet.s6')}
          accessibilityState={{ selected }}
        >
          <ExpoImage
            source={{ uri: item.uri }}
            style={styles.thumb}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={item.id}
            transition={0}
          />
          {item.mediaType === 'video' ? (
            <View style={styles.videoBadge} pointerEvents="none">
              <Text style={styles.videoDuration}>{duration || '0:00'}</Text>
            </View>
          ) : null}
          {allowsMultiple ? (
            <View style={[styles.check, selected && styles.checkOn]} pointerEvents="none">
              {selected ? <Text style={styles.checkNum}>{order}</Text> : null}
            </View>
          ) : null}
        </TouchableOpacity>
      );
    },
    [allowsMultiple, onPressAsset, selectedIds, selectedSet, styles],
  );

  const renderItem = useCallback(
    ({ item }: { item: MediaRecentAsset }) => renderThumb(item, cellSize, false),
    [cellSize, renderThumb],
  );

  const primaryActions = useMemo<SheetAction[]>(() => {
    const next: SheetAction[] = [
      { id: 'gallery', icon: Images, label: i18n.t('auto.components__chat__MediaPickerSheet.s7'), run: expandGallery },
    ];
    if (showCameraButton) {
      next.push({ id: 'camera', icon: Camera, label: i18n.t('auto.components__chat__MediaPickerSheet.s8'), run: openCamera });
    }
    return next;
  }, [expandGallery, openCamera, showCameraButton]);

  const actionCols = mediaAttachActionColumns(secondaryActions.length);

  const peekActions = (
    <View style={styles.peekActions}>
      <View style={styles.primaryRow}>
        {primaryActions.map((action) => {
          const Icon = action.icon;
          return (
            <TouchableOpacity
              key={action.id}
              style={styles.primaryPill}
              onPress={action.run}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <GlassBackdrop interactive radius={999} />
              {/* RTL: הטקסט קודם (מימין) והאייקון אחריו */}
              <Text pointerEvents="none" style={styles.primaryPillLabel} numberOfLines={1}>
                {action.label}
              </Text>
              <View pointerEvents="none">
                <Icon size={22} color={tokens.colors.text.primary} strokeWidth={2} />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {secondaryActions.length > 0 ? (
        <View style={styles.actionGrid}>
          {secondaryActions.map((action) => {
            const Icon = action.icon;
            return (
              <TouchableOpacity
                key={action.id}
                style={[styles.actionItem, { width: `${100 / actionCols}%` }]}
                onPress={action.run}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={action.label}
              >
                <View style={styles.actionCircle}>
                  <GlassBackdrop interactive radius={MEDIA_ATTACH_ACTION_BTN_PX / 2} />
                  <View pointerEvents="none">
                    <Icon size={22} color={tokens.colors.text.primary} strokeWidth={2} />
                  </View>
                </View>
                <Text pointerEvents="none" style={styles.actionLabel} numberOfLines={1}>
                  {action.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
    </View>
  );

  const galleryChrome = (
    <View style={styles.galleryChrome}>
      <DayNavBlurButton
        size={DAY_NAV_BUTTON_SIZE}
        glass={false}
        style={{ backgroundColor: headerExitButtonFill(tokens.colors.background.cardSolid) }}
        onPress={collapseGallery}
        accessibilityLabel={i18n.t('auto.components__chat__MediaPickerSheet.s9')}
      >
        <Ionicons name="chevron-down" size={22} color={tokens.colors.text.primary} />
      </DayNavBlurButton>
      <View style={styles.galleryTitleWrap}>
        <Text style={styles.galleryTitle}>{i18n.t('auto.components__chat__MediaPickerSheet.s7')}</Text>
      </View>
      <View style={styles.galleryChromeSpacer} />
    </View>
  );

  return (
    <>
    <ChatBottomSheet
      visible={visible}
      onClose={onClose}
      snapPoints={attachSnaps}
      openSnapIndex={0}
      snapIndex={snapIndex}
      onSnapPointChange={setSnapIndex}
      showBrandBackground={false}
      showBrandWatermark={false}
      contentPaddingBottom={0}
      // לפי הטופו: קנבס ערכת הנושא ופינות xl, הכפתורים במילוי cardSolid
      backgroundColor={tokens.colors.background.primary}
      topCornerRadius={tokens.borderRadius.xl}
    >
      <View ref={rootRef} collapsable={false} style={[styles.root, expanded && styles.rootExpanded]}>
        {expanded ? (
          <View style={styles.gridWrap}>
            {galleryChrome}
            {ui.showPermissionCta ? (
              <View style={styles.permission}>
                <Text style={[styles.permissionTitle, { color: tokens.colors.text.primary }]}>{i18n.t('auto.components__chat__MediaPickerSheet.s10')}</Text>
                <Text style={[styles.permissionBody, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.components__chat__MediaPickerSheet.s11')}</Text>
                <TouchableOpacity
                  onPress={requestPermission}
                  style={styles.permissionBtn}
                  accessibilityRole="button"
                  accessibilityLabel={MEDIA_ATTACH_PERMISSION_CTA}
                >
                  <Text style={styles.permissionBtnLabel}>{MEDIA_ATTACH_PERMISSION_CTA}</Text>
                </TouchableOpacity>
              </View>
            ) : ui.showSkeleton ? (
              <View style={styles.skeletonGrid}>
                {Array.from({ length: MEDIA_ATTACH_SKELETON_CELLS }).map((_, index) => (
                  <View key={`sk-${index}`} style={[styles.skeletonCell, { width: cellSize, height: cellSize }]} />
                ))}
              </View>
            ) : (
              <FlatList
                data={assets}
                keyExtractor={(item) => item.id}
                numColumns={MEDIA_ATTACH_GRID_COLS}
                renderItem={renderItem}
                onEndReached={() => {
                  void loadMore();
                }}
                onEndReachedThreshold={0.55}
                initialNumToRender={MEDIA_ATTACH_SKELETON_CELLS}
                maxToRenderPerBatch={12}
                windowSize={5}
                removeClippedSubviews
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                columnWrapperStyle={styles.gridRow}
                contentContainerStyle={
                  assets.length === 0
                    ? styles.emptyWrap
                    : selectedIds.length > 0
                      ? styles.gridWithFab
                      : undefined
                }
                ListEmptyComponent={
                  <Text style={[styles.empty, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.components__chat__MediaPickerSheet.s12')}</Text>
                }
                ListFooterComponent={
                  loadingMore ? (
                    <ActivityIndicator style={styles.more} color={tokens.colors.text.tertiary} />
                  ) : undefined
                }
              />
            )}
          </View>
        ) : (
          <View style={styles.peek}>
            <View style={styles.peekHeader}>
              <ChatSheetTopoHeader title={i18n.t('auto.components__chat__MediaPickerSheet.s13')} onClose={onClose} />
            </View>
            {peekThumbs.length > 0 ? (
              <View style={styles.peekRecentsBlock}>
                <View style={styles.peekRecentsHeader}>
                  <Text style={styles.peekRecentsTitle}>{i18n.t('auto.components__chat__MediaPickerSheet.s14')}</Text>
                  <TouchableOpacity
                    onPress={expandGallery}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={i18n.t('auto.components__chat__MediaPickerSheet.s15')}
                  >
                    <Text style={styles.peekRecentsLink}>{i18n.t('auto.components__chat__MediaPickerSheet.s16')}</Text>
                  </TouchableOpacity>
                </View>
                {/* RTL: האחרון מימין וגוללים שמאלה — FlatList הפוך (ScrollView אופקי לא הופך את נקודת
                    ההתחלה ב-direction:rtl, והרצועה נפתחה מהקצה הלא נכון) */}
                <FlatList
                  horizontal
                  inverted
                  data={[...peekThumbs, PEEK_MORE_ITEM]}
                  keyExtractor={(item) => item.id}
                  style={styles.peekStripList}
                  contentContainerStyle={styles.peekStrip}
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  renderItem={({ item }) =>
                    item.id === PEEK_MORE_ID ? (
                      <TouchableOpacity
                        style={styles.peekMoreTile}
                        onPress={expandGallery}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={i18n.t('auto.components__chat__MediaPickerSheet.s15')}
                      >
                        <Images size={22} color={tokens.colors.text.primary} strokeWidth={2} />
                        <Text style={styles.peekMoreLabel}>{i18n.t('auto.components__chat__MediaPickerSheet.s16')}</Text>
                      </TouchableOpacity>
                    ) : (
                      renderThumb(item, MEDIA_ATTACH_PEEK_THUMB_PX, true)
                    )
                  }
                />
              </View>
            ) : null}
            {/* אחרי בחירה: כפתור ההעלאה במקום שורת הפעולות, והשיט מתכווץ לגובה החדש */}
            {peekHasSelection ? (
              <View style={styles.peekCtaInline}>
                <UploadCta count={selectedIds.length} onPress={confirmSelection} fullWidth />
              </View>
            ) : (
              peekActions
            )}
          </View>
        )}

        {expanded && allowsMultiple && selectedIds.length > 0 ? (
          // CTA ממורכז כמו «חזרה להיום» ביומן הכלכלי
          <View style={styles.confirmWrap} pointerEvents="box-none">
            <UploadCta count={selectedIds.length} onPress={confirmSelection} />
          </View>
        ) : null}
      </View>
    </ChatBottomSheet>
    <ChatAttachCameraSheet
      visible={cameraOpen}
      onClose={() => setCameraOpen(false)}
      onCapture={onBuiltinCapture}
      onCommit={onCameraCommit}
    />
    </>
  );
}

/**
 * CTA «העלאה» — מראה של UIButton primary, אבל הלחיצה ב-TouchableOpacity:
 * Pressable של UIButton לא מקבל לחיצות בתוך השיט (מחוות הגרירה של השיט בולעת אותן).
 */
function UploadCta({ count, onPress, fullWidth = false }: { count: number; onPress: () => void; fullWidth?: boolean }) {
  return (
    <TouchableOpacity
      onPress={() => {
        void HapticFeedback.selection();
        onPress();
      }}
      activeOpacity={0.85}
      style={fullWidth ? { alignSelf: 'stretch' } : undefined}
      accessibilityRole="button"
      accessibilityLabel={i18n.t('auto.components__chat__MediaPickerSheet.s17', { v0: count })}
    >
      <View pointerEvents="none">
        <UIButton
          title={count > 1 ? i18n.t('auto.components__chat__MediaPickerSheet.s18', { v0: count }) : i18n.t('auto.components__chat__MediaPickerSheet.s19')}
          variant="primary"
          icon="arrow-up"
          iconPosition="right"
          fullWidth={fullWidth}
          haptic={false}
        />
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (
  tokens: ReturnType<typeof useDesignTokens>,
  sheetBottomPad: number,
  fabBottom: number,
) =>
  StyleSheet.create({
    root: {
      direction: UI_DIR,
      backgroundColor: 'transparent',
    },
    rootExpanded: {
      flex: 1,
      minHeight: 0,
    },
    peek: {
      paddingTop: 4,
    },
    peekHeader: {
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      marginBottom: 12,
    },
    peekStripList: {
      direction: ROOT_DIR,
      flexGrow: 0,
    },
    peekStrip: {
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      gap: MEDIA_ATTACH_PEEK_THUMB_GAP,
    },
    thumbRounded: {
      borderRadius: MEDIA_ATTACH_PEEK_THUMB_RADIUS,
      overflow: 'hidden',
    },
    peekMoreTile: {
      width: MEDIA_ATTACH_PEEK_THUMB_PX,
      height: MEDIA_ATTACH_PEEK_THUMB_PX,
      borderRadius: MEDIA_ATTACH_PEEK_THUMB_RADIUS,
      backgroundColor: tokens.colors.background.cardSolid,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    peekMoreLabel: {
      ...APP_TYPE.caption,
      color: tokens.colors.text.primary,
    },
    gridWrap: {
      flex: 1,
      minHeight: 0,
    },
    gridWithFab: {
      paddingBottom: fabBottom + 56 + 12,
    },
    gridRow: {
      ...MEDIA_ATTACH_GRID_ROW,
      gap: MEDIA_ATTACH_GRID_GAP,
      marginBottom: MEDIA_ATTACH_GRID_GAP,
    },
    thumb: {
      width: '100%',
      height: '100%',
      backgroundColor: tokens.colors.background.cardSolid,
    },
    videoBadge: {
      position: 'absolute',
      left: 6,
      bottom: 6,
      backgroundColor: blackAlpha(0.58),
      borderRadius: 6,
      paddingHorizontal: 5,
      paddingVertical: 2,
    },
    videoDuration: {
      color: PURE_WHITE,
      fontSize: 11,
      fontWeight: '700',
    },
    check: {
      position: 'absolute',
      top: 6,
      left: 6,
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: whiteAlpha(0.92),
      backgroundColor: blackAlpha(0.18),
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkOn: {
      backgroundColor: tokens.colors.primary.main,
      borderColor: tokens.colors.primary.main,
    },
    checkNum: {
      color: NEAR_BLACK,
      fontSize: 11,
      fontWeight: '700',
    },
    skeletonGrid: {
      ...MEDIA_ATTACH_GRID_ROW,
      flexWrap: 'wrap',
      gap: MEDIA_ATTACH_GRID_GAP,
    },
    skeletonCell: {
      backgroundColor: tokens.colors.background.cardSolid,
    },
    emptyWrap: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingVertical: 32,
    },
    empty: {
      ...appPhysicalRightText,
      fontSize: APP_TYPE.body.fontSize,
      textAlign: 'center',
      width: '100%',
    },
    more: {
      marginVertical: 16,
    },
    permission: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: tokens.spacing.lg,
      gap: 10,
    },
    permissionTitle: {
      ...appPhysicalRightText,
      fontSize: APP_TYPE.sectionTitle.fontSize,
      fontWeight: '700',
      textAlign: 'center',
    },
    permissionBody: {
      ...appPhysicalRightText,
      fontSize: APP_TYPE.body.fontSize,
      textAlign: 'center',
    },
    permissionBtn: {
      marginTop: 8,
      borderRadius: 18,
      paddingHorizontal: 18,
      paddingVertical: 10,
      backgroundColor: tokens.colors.background.cardSolid,
      borderWidth: 0,
    },
    permissionBtnLabel: {
      color: tokens.colors.text.primary,
      fontSize: APP_TYPE.body.fontSize,
      fontWeight: '700',
    },
    peekActions: {
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 4,
      paddingBottom: sheetBottomPad,
    },
    peekRecentsBlock: {
      marginBottom: MEDIA_ATTACH_PEEK_STRIP_GAP,
    },
    peekRecentsHeader: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      marginBottom: 8,
    },
    peekRecentsTitle: {
      ...appPhysicalRightText,
      ...APP_TYPE.groupLabel,
      color: tokens.colors.text.secondary,
    },
    peekRecentsLink: {
      ...appPhysicalRightText,
      ...APP_TYPE.groupLabel,
      fontWeight: APP_TYPE.cardTitle.fontWeight,
      color: tokens.colors.text.primary,
    },
    primaryRow: {
      ...MEDIA_ATTACH_GRID_ROW,
      gap: 12,
    },
    primaryPill: {
      flex: 1,
      height: MEDIA_ATTACH_PRIMARY_ROW_PX,
      borderRadius: MEDIA_ATTACH_PRIMARY_ROW_PX / 2,
      backgroundColor: glassBg(tokens.colors.background.cardSolid),
      overflow: 'hidden',
      flexDirection: 'row',
      direction: UI_DIR,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    primaryPillLabel: {
      ...APP_TYPE.cardTitle,
      color: tokens.colors.text.primary,
    },
    actionGrid: {
      ...MEDIA_ATTACH_GRID_ROW,
      flexWrap: 'wrap',
      rowGap: MEDIA_ATTACH_ACTION_ROW_GAP,
      marginTop: MEDIA_ATTACH_ACTION_ROW_GAP,
    },
    galleryChrome: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingBottom: 10,
    },
    galleryTitleWrap: {
      flex: 1,
      alignItems: 'center',
    },
    // כמו ChatSheetTopoHeader: כותרת ממורכזת בגודל sectionTitle
    galleryTitle: {
      fontSize: APP_TYPE.sectionTitle.fontSize,
      lineHeight: APP_TYPE.sectionTitle.lineHeight,
      fontWeight: APP_TYPE.sectionTitle.fontWeight,
      color: tokens.colors.text.primary,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
    },
    galleryChromeSpacer: {
      width: DAY_NAV_BUTTON_SIZE,
      height: DAY_NAV_BUTTON_SIZE,
    },
    actionItem: {
      alignItems: 'center',
      gap: 6,
    },
    actionCircle: {
      width: MEDIA_ATTACH_ACTION_BTN_PX,
      height: MEDIA_ATTACH_ACTION_BTN_PX,
      borderRadius: MEDIA_ATTACH_ACTION_BTN_PX / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: glassBg(tokens.colors.background.cardSolid),
      borderWidth: 0,
      overflow: 'hidden',
    },
    actionLabel: {
      ...appPhysicalRightText,
      ...APP_TYPE.caption,
      color: tokens.colors.text.primary,
      textAlign: 'center',
      width: '100%',
    },
    peekCtaInline: {
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: 12,
      paddingBottom: sheetBottomPad,
    },
    confirmWrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: fabBottom,
      alignItems: 'center',
      zIndex: 6,
    },
  });
