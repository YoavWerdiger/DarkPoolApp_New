import { TEXT_DIR } from '../../lib/i18n/language';
import { GLASS_TINT_ALPHA, withAlpha } from './GlassBackdrop';
import React, { useEffect, useMemo } from 'react';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Text,
  StyleSheet,
  Pressable,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useDesignTokens } from './DesignTokens';
import { chromeSurfaceFill } from './chromeControl';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { LiquidGlassView } from './liquidGlass';
import { SlidingIndicatorLayer, useSlidingIndicator, type SlidingIndicator } from './SlidingIndicator';
import { ScrollView } from 'react-native';

export const DAY_DIVIDER_CARD = {
  glassIntensity: 'light' as const,
  enableBlur: true as const,
};

export const DAY_DIVIDER_SELECTED_INTENSITY = 'medium' as const;

export const DAY_DIVIDER_PILL_PAD_H = 12;
export const DAY_DIVIDER_PILL_PAD_V = 5;
export const DAY_DIVIDER_PILL_MIN_HEIGHT = 30;
export const DAY_DIVIDER_PILL_FONT_SIZE = 11;
export const DAY_DIVIDER_PILL_LINE_HEIGHT = 14;

export type DayDividerPillProps = {
  children: React.ReactNode;
  onPress?: () => void;
  selected?: boolean;
  disabled?: boolean;
  haptic?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** בלי מעבר צבע (שורות עם מחוון מחליק — העותק המחליק כבר מנפיש את הבחירה) */
  instantSelection?: boolean;
};

/** צ'יפ / כפתור משני — אותו מילוי כמו כפתורי כרום. */
export function DayDividerPill({
  children,
  onPress,
  selected = false,
  disabled = false,
  haptic = false,
  accessibilityLabel,
  style,
  contentContainerStyle,
  instantSelection = false,
}: DayDividerPillProps) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const label = typeof children === 'string' ? children : undefined;
  const flatStyle = StyleSheet.flatten(style) as ViewStyle | undefined;
  const radius =
    (flatStyle?.borderRadius as number | undefined) ?? tokens.borderRadius.lg;
  // iOS Liquid Glass, stage 3: an unselected chip is glass (a layer behind it); the selected one stays solid
  const baseFill = LiquidGlassView ? 'rgba(0,0,0,0)' : chromeSurfaceFill(tokens);

  // מושן: מעבר צבע לבחירה (מילוי + טקסט) ולחיצה שמתכווצת קלות — בכל הצ'יפים באפליקציה
  const reduceMotion = useReducedMotion();
  const ctaFill = tokens.colors.primary.lightCta;
  // iOS Liquid Glass: the selected chip is glass tinted in the CTA colour (drawn by the glass layer)
  const selectedFill = LiquidGlassView ? 'rgba(0,0,0,0)' : ctaFill;
  const textColor = tokens.colors.text.primary;
  const textSelectedColor = tokens.colors.text.inverse;
  const sel = useSharedValue(selected ? 1 : 0);
  const press = useSharedValue(1);
  useEffect(() => {
    const target = selected ? 1 : 0;
    sel.value =
      instantSelection || reduceMotion
        ? target
        : withTiming(target, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [selected, instantSelection, reduceMotion, sel]);

  const faceAnim = useAnimatedStyle(
    () => ({
      backgroundColor: interpolateColor(sel.value, [0, 1], [baseFill, selectedFill]),
      transform: [{ scale: press.value }],
    }),
    [baseFill, selectedFill]
  );
  const pressAnim = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));
  const textAnim = useAnimatedStyle(
    () => ({ color: interpolateColor(sel.value, [0, 1], [textColor, textSelectedColor]) }),
    [textColor, textSelectedColor]
  );

  const faceStyle: ViewStyle = {
    borderRadius: radius,
    borderWidth: 0,
    alignSelf: 'flex-start',
    flexShrink: 0,
  };

  // instantSelection (שורות עם מחוון מחליק): צבע ישירות ברינדור — ערך מונפש מתעדכן ב-useEffect
  // אחרי הציור, כך שכשהעותק המחליק נוחת ונעלם היה פריים בלי צ'יפ נבחר → הבהוב
  const staticFace = instantSelection ? { backgroundColor: selected ? selectedFill : baseFill } : null;
  const inner = (
    <Animated.View
      style={[
        faceStyle,
        flatStyle,
        styles.frame,
        contentContainerStyle,
        styles.dividerInner,
        instantSelection ? pressAnim : faceAnim,
        staticFace,
      ]}
    >
      {LiquidGlassView ? (
        <LiquidGlassView
          pointerEvents="none"
          glassEffectStyle="regular"
          // the chip's own colours, as glass: CTA when selected, the chrome surface otherwise
          tintColor={selected ? ctaFill : (withAlpha(chromeSurfaceFill(tokens), GLASS_TINT_ALPHA) as string)}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      ) : null}
      {typeof children === 'string' ? (
        <Animated.Text
          style={[styles.text, selected && styles.textSelected, instantSelection ? null : textAnim]}
        >
          {children}
        </Animated.Text>
      ) : (
        children
      )}
    </Animated.View>
  );

  if (onPress && !disabled) {
    return (
      <Pressable
        onPress={() => {
          if (haptic) void HapticFeedback.navigate();
          onPress();
        }}
        onPressIn={() => {
          if (!reduceMotion) press.value = withTiming(0.95, { duration: 90 });
        }}
        onPressOut={() => {
          press.value = withSpring(1, { damping: 14, stiffness: 260 });
        }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ selected }}
      >
        {inner}
      </Pressable>
    );
  }

  return (
    <View
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      pointerEvents={disabled ? 'none' : 'auto'}
      // לא זמין נראה לא זמין — אחרת נראה ככפתור «שלא מגיב»
      style={disabled ? { opacity: 0.35 } : undefined}
    >
      {inner}
    </View>
  );
}

/**
 * מחוון מחליק לשורת DayDividerPill — עותק של הצ'יפ הנבחר (אותו מילוי, רדיוס וטקסט).
 * ילד אחרון של המיכל שבו כל צ'יפ עטוף ב־View עם indicator.onItemLayout(id).
 */
export function DayDividerSlidingLayer<K extends string>({
  indicator,
  labelOf,
}: {
  indicator: SlidingIndicator<K>;
  labelOf: (key: K) => string;
}) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  return (
    <SlidingIndicatorLayer
      indicator={indicator}
      renderFace={(content) =>
        LiquidGlassView ? (
          // iOS: the sliding selection is CTA-tinted glass, like a selected chip
          <LiquidGlassView
            glassEffectStyle="regular"
            tintColor={tokens.colors.primary.lightCta}
            style={{ flex: 1, borderRadius: tokens.borderRadius.lg }}
          >
            {content}
          </LiquidGlassView>
        ) : (
          <View
            style={{
              flex: 1,
              borderRadius: tokens.borderRadius.lg,
              backgroundColor: tokens.colors.primary.lightCta,
            }}
          >
            {content}
          </View>
        )
      }
      renderLabel={(key) => (
        <Text numberOfLines={1} style={[styles.text, styles.textSelected]}>
          {labelOf(key)}
        </Text>
      )}
    />
  );
}

/**
 * שורת צ'יפים עם המחוון המחליק — אותו מושן כמו בורר האינטרוולים בגרף התיק.
 * לכל שורת בחירה (טאבים / פילטרים / טווחים) במקום DayDividerPill ידני.
 */
export function SlidingPillGroup<K extends string>({
  options,
  value,
  onChange,
  scroll = false,
  style,
  contentContainerStyle,
  pillStyle,
  haptic = true,
  accessibilityLabelFor,
}: {
  options: readonly { id: K; label: string }[];
  value: K;
  onChange: (id: K) => void;
  /** ScrollView אופקי (שורה ארוכה) במקום View */
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  pillStyle?: StyleProp<ViewStyle>;
  haptic?: boolean;
  accessibilityLabelFor?: (opt: { id: K; label: string }) => string;
}) {
  const indicator = useSlidingIndicator<K>(value);
  const items = options.map((opt) => (
    <View key={opt.id} onLayout={indicator.onItemLayout(opt.id)}>
      <DayDividerPill
        selected={indicator.visualSelected === opt.id}
        instantSelection
        style={pillStyle}
        accessibilityLabel={accessibilityLabelFor ? accessibilityLabelFor(opt) : opt.label}
        onPress={() => {
          if (opt.id === value) return;
          if (haptic) void HapticFeedback.navigate();
          onChange(opt.id);
        }}
      >
        {opt.label}
      </DayDividerPill>
    </View>
  ));
  const layer = (
    <DayDividerSlidingLayer
      indicator={indicator}
      labelOf={(id) => options.find((o) => o.id === id)?.label ?? ''}
    />
  );
  if (scroll) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={style}
        contentContainerStyle={contentContainerStyle}
      >
        {items}
        {layer}
      </ScrollView>
    );
  }
  return (
    <View style={[style, contentContainerStyle]} accessibilityRole="tablist">
      {items}
      {layer}
    </View>
  );
}

const createStyles = (tokens: ReturnType<typeof useDesignTokens>) =>
  StyleSheet.create({
    frame: {},
    dividerInner: {
      minHeight: DAY_DIVIDER_PILL_MIN_HEIGHT,
      paddingHorizontal: DAY_DIVIDER_PILL_PAD_H,
      paddingVertical: DAY_DIVIDER_PILL_PAD_V,
      alignItems: 'center',
      justifyContent: 'center',
    },
    text: {
      fontSize: DAY_DIVIDER_PILL_FONT_SIZE,
      lineHeight: DAY_DIVIDER_PILL_LINE_HEIGHT,
      fontWeight: tokens.typography.fontWeight.medium,
      color: tokens.colors.text.primary,
      writingDirection: TEXT_DIR,
      textAlign: 'center',
    },
    textSelected: {
      color: tokens.colors.text.inverse,
      fontWeight: tokens.typography.fontWeight.semibold,
    },
  });
