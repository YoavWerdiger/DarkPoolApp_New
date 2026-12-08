import React from 'react';
import { SoftUI } from './softUiPalette';
import { useTheme } from '../../context/ThemeContext';
import { GLASS_NEUTRAL_DARK, glassTintFor } from './GlassBackdrop';
import { View, Pressable, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { NavGlassSurface } from './NavGlassSurface';
import type { NavGlassIntensity } from './navGlass';
import { useDesignTokens } from './DesignTokens';
import { LIGHT_CARD } from './designTokensStatic';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { useSheetSurface } from './BottomSheet/sheetSurface';
import { LiquidGlassView } from './liquidGlass';

/** ברירת מחדל — ניווט תאריכים / שיעור (~40pt) */
export const DAY_NAV_BUTTON_SIZE = 40;
/** כפתור תפריט מגירה — קצת גדול יותר */
export const DRAWER_MENU_BUTTON_SIZE = 46;

/**
 * פני כפתור התפריט בלבד.
 * לייט: מילוי כרטיס אטום (`cardSolid`).
 * כהה: `undefined` — נשארת זכוכית הניווט הקיימת.
 */
export function drawerMenuFaceColor(cardSolid: string): string | undefined {
  return cardSolid === LIGHT_CARD ? cardSolid : undefined;
}

/**
 * מילוי כפתור יציאה / חזרה / סגירה.
 * תמיד `cardSolid` של הערכה הפעילה.
 */
export function headerExitButtonFill(cardSolid: string): string {
  return cardSolid;
}

/** כפתור חזרה / פעולה בכותרת מסך פרטים (אחיד לכל ה-stack screens) */
export const HEADER_BACK_BTN_SIZE = 40;

type Props = {
  onPress?: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** רוחב/גובה עגול (ברירת מחדל DAY_NAV_BUTTON_SIZE) */
  size?: number;
  /** עדין יותר בשורת תאריך / תפריט (פחות משקל ויזואלי) — רק כש-`glass` */
  glassIntensity?: NavGlassIntensity;
  /** Over a photo / video: clear Liquid Glass with no surface tint (a grey tint reads as a dark disc there) */
  overMedia?: boolean;
  /**
   * זכוכית ניווט. ברירת מחדל כבוי: מילוי `cardSolid` בשתי הערכות.
   * נשאר דלוק לניווט בתוך כרטיס ולתפריט המגירה בכהה.
   */
  glass?: boolean;
  accessibilityLabel?: string;
};

/**
 * כפתור עגול בכותרת — מילוי כרטיס (`cardSolid`) בשתי ערכות הנושא, בלי BlurView.
 * `glass` משאיר את NavGlassSurface לניווט שיושב על כרטיס.
 */
export function DayNavBlurButton({
  onPress,
  children,
  disabled,
  style,
  size = DAY_NAV_BUTTON_SIZE,
  glassIntensity = 'light',
  overMedia = false,
  glass = false,
  accessibilityLabel,
}: Props) {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const inSheet = useSheetSurface();
  const r = size / 2;
  const flatUser = StyleSheet.flatten(style) as ViewStyle | undefined;
  const userBg = flatUser?.backgroundColor;
  const { backgroundColor: _drop, ...restUser } = flatUser ?? {};
  const hasSolidOverride =
    typeof userBg === 'string' && userBg.length > 0 && userBg !== 'transparent';
  const useGlass = glass && !hasSolidOverride;
  const faceColor = hasSolidOverride
    ? userBg
    : inSheet
      ? tokens.colors.background.primary
      : headerExitButtonFill(tokens.colors.background.cardSolid);

  const dim: ViewStyle = {
    width: size,
    height: size,
    minWidth: size,
    minHeight: size,
    borderRadius: r,
    flexShrink: 0,
    alignSelf: 'center',
    ...restUser,
  };

  // iOS Liquid Glass: every round button is glass (chevrons, search, close, share, check…) — a neutral
  // background (canvas / card / chrome grey) is just the old surface. Only an explicit brand colour
  // (CTA, green, red) keeps the button solid.
  const brandColors = [tokens.colors.primary.lightCta, tokens.colors.primary.main, tokens.colors.danger?.main].map(
    (c) => String(c).toLowerCase(),
  );
  const keepSolid = hasSolidOverride && brandColors.includes(String(userBg).toLowerCase());
  // A brand-coloured button becomes tinted glass in its colour (Apple's prominent glass), not plain glass
  const liquid = !!LiquidGlassView;
  // Translucent tint (≈60%) — reads as coloured glass, not a solid disc; the white icon stays legible
  // Neutral buttons: glass tinted in their own surface colour (card / chrome), not colourless
  // Brand green: the same vivid green in both themes, denser on a light canvas (60% read as pale mint there)
  const isBrandGreen = keepSolid && String(userBg).toLowerCase() === String(tokens.colors.primary.main).toLowerCase();
  const tintBase = isBrandGreen ? SoftUI.brand : String(userBg);
  const glassTint = keepSolid
    ? /^#[0-9a-f]{6}$/i.test(tintBase)
      ? `${tintBase}${isBrandGreen && !isDarkMode ? 'E0' : '99'}`
      : (userBg as string)
    : glassTintFor(faceColor);
  if (!useGlass && !liquid) {
    const face: ViewStyle = {
      ...dim,
      backgroundColor: faceColor,
      borderWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    };
    const handlePress = onPress
      ? () => {
          void HapticFeedback.navigate();
          onPress();
        }
      : undefined;

    if (!handlePress || disabled) {
      return (
        <View
          style={[face, disabled && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          pointerEvents={disabled ? 'none' : 'auto'}
        >
          {children}
        </View>
      );
    }

    return (
      <Pressable
        style={({ pressed }) => [pressed && styles.pressed]}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        <View style={face}>{children}</View>
      </Pressable>
    );
  }

  // iOS 26: Apple's Liquid Glass — the same material as the tab bar (interactive: it reacts to the touch)
  if (liquid && LiquidGlassView) {
    return (
      <Pressable
        onPress={
          disabled || !onPress
            ? undefined
            : () => {
                void HapticFeedback.navigate();
                onPress();
              }
        }
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[
          disabled ? styles.disabled : undefined,
          // dark neutral: the original grey on a plain view UNDER the glass — on a device the glass ignores a
          // background on itself and darkens a dark tint to near-black
          glassTint === GLASS_NEUTRAL_DARK ? { backgroundColor: GLASS_NEUTRAL_DARK, borderRadius: r } : null,
        ]}
      >
        <LiquidGlassView
          // one glass everywhere — over a photo too (the theme's neutral / the green brand tint)
          glassEffectStyle="regular"
          isInteractive
          tintColor={glassTint}
          style={[
            dim,
            styles.innerContent,
            { borderRadius: r },
          ]}
        >
          {children}
        </LiquidGlassView>
      </Pressable>
    );
  }

  return (
    <View style={[dim, styles.clip]} pointerEvents={disabled ? 'none' : 'auto'}>
      <NavGlassSurface
        onPress={disabled ? undefined : onPress}
        disabled={disabled}
        glassIntensity={glassIntensity}
        accessibilityLabel={accessibilityLabel}
        style={[StyleSheet.absoluteFill, { borderRadius: r }]}
        contentContainerStyle={[styles.innerContent, { width: size, height: size }]}
      >
        {children}
      </NavGlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
    position: 'relative',
  },
  innerContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.45,
  },
});
