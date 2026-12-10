import { ROOT_DIR, dirIcon } from '../../lib/i18n/direction';
import { GlassBackdrop, mediaGlassBg, useGlassOverMedia } from '../ui/GlassBackdrop';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React from 'react';
import { View, Text, Pressable, StyleSheet, TouchableOpacity } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  type AnimatedStyle,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useAnimatedKeyboard } from 'react-native-keyboard-controller';
import type { ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useDesignTokens } from '../ui/DesignTokens';
import { HapticFeedback } from '../../utils/hapticFeedback';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { blackAlpha } from '../../components/ui/designTokensStatic';

/** כרום מעל מדיה — טוקנים קבועים (פריט 44) */
const M = StaticDesignTokens.colors.onMedia;
const ICON = M.text;
/** תמונה בהירה בולעת אייקונים לבנים — הדעיכה והעיגול נותנים ניגוד בלי פס אטום. */
const SCRIM_TOP = [StaticDesignTokens.colors.onMedia.scrimMedium, blackAlpha(0)] as const;
const SCRIM_BOTTOM = [blackAlpha(0), StaticDesignTokens.colors.overlay] as const;
const TEXT_SHADOW = {
  textShadowColor: StaticDesignTokens.colors.overlay,
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 4,
} as const;

type Props = {
  paddingTop: number;
  paddingBottom: number;
  title?: string;
  timeLabel?: string;
  caption?: string;
  counter?: string;
  onClose: () => void;
  onShare?: () => void;
  onForward?: () => void;
  /** סוגר את הצופה ומפעיל תגובה בצ'אט, בלי תיבת טקסט כאן. */
  onReply?: () => void;
  videoSlot?: React.ReactNode;
  chromeStyle?: AnimatedStyle<ViewStyle>;
  pointerEvents?: 'box-none' | 'none';
};

/** כמו הכפתורים בפריוויו לפני שליחה ובשאר האפליקציה: עיגול 44 בצבע כרטיס, אייקון text.primary */
function IconButton({
  name,
  label,
  onPress,
  size = 22,
}: {
  name: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  size?: number;
}) {
  const tokens = useDesignTokens();
  const mediaGlass = useGlassOverMedia();
  return (
    // סגנון רגיל (לא פונקציה) — style כפונקציה ב-Pressable נבלע כאן והעיגול לא צויר
    <TouchableOpacity
      onPress={() => {
        void HapticFeedback.impactLight();
        onPress();
      }}
      hitSlop={8}
      activeOpacity={0.7}
      style={[styles.iconBtn, { backgroundColor: mediaGlassBg(tokens.colors.background.cardSolid) }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <GlassBackdrop interactive radius={22} tint={mediaGlass} />
      <Ionicons pointerEvents="none" name={name} size={size} color={tokens.colors.text.primary} />
    </TouchableOpacity>
  );
}

/** רקע: אותה תמונה במסך מלא, מטושטשת וחשוכה מאוד. */
export function MediaBlurBackdrop({
  uri,
  style,
}: {
  uri?: string | null;
  style?: AnimatedStyle<ViewStyle>;
}) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <View style={[StyleSheet.absoluteFill, styles.blurFallback]} />
      {uri ? (
        <ExpoImage
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          blurRadius={80}
          transition={0}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, styles.blurDim]} />
    </Animated.View>
  );
}

/** החשכה על התמונה כשהמקלדת פתוחה. התמונה עצמה לא זזה. */
export function MediaKeyboardDim() {
  const keyboard = useAnimatedKeyboard();
  const opacity = useSharedValue(0);

  useAnimatedReaction(
    () => keyboard.height.value > 12,
    (open, prev) => {
      if (open === prev) return;
      opacity.value = withTiming(open ? 1 : 0, {
        duration: open ? 460 : 320,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
    }
  );

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.keyboardDim, style]} />
  );
}

/** כרום פתיחת מדיה: כפתורים צפים. «השב» מפעיל תגובה בצ'אט. */
export function MediaViewerChrome({
  paddingTop,
  paddingBottom,
  title,
  timeLabel,
  caption,
  counter,
  onClose,
  onShare,
  onForward,
  onReply,
  videoSlot,
  chromeStyle,
  pointerEvents = 'box-none',
}: Props) {
  const captionText = caption?.trim();
  const tokens = useDesignTokens();
  const mediaGlass = useGlassOverMedia();

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.chromeLayer, chromeStyle]} pointerEvents={pointerEvents}>
      <LinearGradient
        pointerEvents="none"
        colors={SCRIM_TOP}
        style={[styles.scrimTop, { height: paddingTop + 96 }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={SCRIM_BOTTOM}
        style={[styles.scrimBottom, { height: paddingBottom + 160 }]}
      />
      <View style={[styles.topRow, { paddingTop }]} pointerEvents="box-none">
        <View style={styles.actions}>
          {onShare ? <IconButton name="share-outline" label={i18n.t('auto.components__chat__MediaViewerChrome.s1')} onPress={onShare} /> : null}
          {onForward ? <IconButton name="arrow-redo-outline" label={i18n.t('auto.components__chat__MediaViewerChrome.s2')} onPress={onForward} /> : null}
        </View>
        <View style={styles.titleSpacer} />
        <IconButton name={dirIcon('chevron-forward')} label={i18n.t('auto.components__chat__MediaViewerChrome.s3')} onPress={onClose} />
      </View>

      {/* שם השולח + שעה (או x/x באלבום) — בגלולה במרכז, בין הכפתורים */}
      {title || timeLabel || counter ? (
        <View style={[styles.titleCenterLayer, { top: paddingTop }]} pointerEvents="none">
          <View style={[styles.titlePill, { backgroundColor: mediaGlassBg(tokens.colors.background.cardSolid) }]}>
            <GlassBackdrop radius={22} tint={mediaGlass} />
            {title ? (
              <Text style={[styles.title, { color: tokens.colors.text.primary }]} numberOfLines={1}>
                {title}
              </Text>
            ) : null}
            {counter || timeLabel ? (
              <Text style={[styles.time, { color: tokens.colors.text.secondary }]} numberOfLines={1}>
                {counter ? `\u2066${counter.replace(/\s+/g, '')}\u2069` : timeLabel}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={[styles.bottomAnchor, { paddingBottom }]} pointerEvents="box-none">
        {videoSlot}
        {captionText ? (
          <Text style={styles.caption} numberOfLines={6}>
            {captionText}
          </Text>
        ) : null}
        {onReply ? (
          <Pressable
            onPress={() => {
              void HapticFeedback.impactLight();
              onReply();
            }}
            style={[styles.replyBtn, { backgroundColor: mediaGlassBg(tokens.colors.background.cardSolid) }]}
            accessibilityRole="button"
            accessibilityLabel={i18n.t('auto.components__chat__MediaViewerChrome.s4')}
          >
            <GlassBackdrop interactive radius={22} tint={mediaGlass} />
            <Ionicons pointerEvents="none" name="chatbubble-outline" size={18} color={tokens.colors.text.primary} />
            <Text pointerEvents="none" style={[styles.replyBtnText, { color: tokens.colors.text.primary }]}>{i18n.t('auto.components__chat__MediaViewerChrome.s4')}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chromeLayer: {
    zIndex: 20,
    elevation: 20,
  },
  blurFallback: {
    backgroundColor: M.base,
  },
  blurDim: {
    // הטשטוש צריך להיראות — רק החשכה קלה לקריאות הכפתורים
    backgroundColor: blackAlpha(0.35),
  },
  keyboardDim: {
    backgroundColor: StaticDesignTokens.colors.onMedia.scrimMedium,
  },
  scrimTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  scrimBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  topRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    direction: ROOT_DIR,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 8,
    gap: 12,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    overflow: 'hidden',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleSpacer: {
    flex: 1,
  },
  /** שכבה ממורכזת בגובה שורת הכפתורים (44) — הגלולה לא דוחפת את הכפתורים */
  titleCenterLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titlePill: {
    overflow: 'hidden',
    maxWidth: '56%',
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 24,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  time: {
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
    fontVariant: ['tabular-nums'],
  },
  bottomAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    backgroundColor: 'transparent',
    direction: ROOT_DIR,
  },
  caption: {
    color: ICON,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
    marginBottom: 8,
    ...TEXT_SHADOW,
  },
  replyBtn: {
    overflow: 'hidden',
    flexDirection: 'row',
    direction: ROOT_DIR,
    alignSelf: 'flex-end',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
  },
  replyBtnText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  },
});
