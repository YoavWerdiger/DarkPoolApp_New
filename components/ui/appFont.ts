import React from 'react';
import { Platform, StyleSheet, type StyleProp, type TextStyle } from 'react-native';

/** Heebo — ניטרלי לעברית. כל משקל הוא קובץ נפרד. */
export const APP_FONT = {
  regular: 'Heebo_400Regular',
  medium: 'Heebo_500Medium',
  semiBold: 'Heebo_600SemiBold',
  bold: 'Heebo_700Bold',
  /** כפתורי CTA — Assistant SemiBold */
  cta: 'Assistant_600SemiBold',
} as const;

/**
 * תווית כפתור CTA. fontWeight 400 — המשקל כבר בקובץ; אחרת המערכת מעבה שוב.
 * fontFamily שאינו Heebo לא נדרס ב-installAppFont.
 */
export const APP_CTA_LABEL_FONT: TextStyle = {
  fontFamily: APP_FONT.cta,
  fontWeight: '400',
};

/** 800 ומעלה נשארים Bold — בלי ExtraBlack. */
export function resolveAppFontFamily(
  fontWeight: TextStyle['fontWeight'] = '400',
): string {
  if (fontWeight === 'bold') return APP_FONT.bold;
  if (fontWeight === 'normal') return APP_FONT.regular;
  const n =
    typeof fontWeight === 'number'
      ? fontWeight
      : parseInt(String(fontWeight), 10);
  if (!Number.isFinite(n) || n < 500) return APP_FONT.regular;
  if (n < 600) return APP_FONT.medium;
  if (n < 700) return APP_FONT.semiBold;
  return APP_FONT.bold;
}

/**
 * כל Text מקבל את קובץ Heebo לפי fontWeight.
 * אחרי הבחירה המשקל חוזר ל-400 כדי שהמערכת לא תעבה שוב קובץ שכבר בולד.
 */
/** הגדלת טקסט מקסימלית מהגדרות הנגישות של המערכת */
export const MAX_FONT_SCALE = 1.3;
/** גופן מינימלי באפליקציה (היו 11 מקומות עם 8–10) */
export const MIN_FONT_SIZE = 11;

/** Style a Text/TextInput gets on Android: min size, Heebo file by weight (weight then back to 400) */
function androidTextStyle(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const flat = StyleSheet.flatten(style) ?? {};
  const tooSmall = typeof flat.fontSize === 'number' && flat.fontSize < MIN_FONT_SIZE;
  const sized = tooSmall ? [style, { fontSize: MIN_FONT_SIZE }] : style;
  const existing = typeof flat.fontFamily === 'string' ? flat.fontFamily : '';
  // An explicit non-Heebo family (CTA Assistant, mono) stays as chosen
  if (existing && !existing.startsWith('Heebo')) return sized;
  return [sized, { fontFamily: resolveAppFontFamily(flat.fontWeight), fontWeight: '400' }];
}

/**
 * iOS keeps the system font (SF — what the app looks like on iPhone). Android's system Hebrew
 * (Noto) reads wider and coarser, so there every Text and TextInput gets Heebo, the closest look.
 *
 * RN 0.88's Text is a plain function (no `.render` to wrap any more — the old patch silently did
 * nothing), so we swap the `Text` / `TextInput` getters on the react-native module itself.
 * `import { Text } from 'react-native'` compiles to a live property read, so every screen picks it up.
 */
export function installAppFont(): void {
  if (Platform.OS !== 'android') return;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const RN = require('react-native') as Record<string, unknown> & { __appFont?: boolean };
  if (RN.__appFont) return;
  const OrigText = RN.Text as React.ComponentType<any>;
  const OrigInput = RN.TextInput as React.ComponentType<any>;

  const AppText = (props: any) =>
    React.createElement(OrigText, {
      ...props,
      maxFontSizeMultiplier: props?.maxFontSizeMultiplier ?? MAX_FONT_SCALE,
      style: androidTextStyle(props?.style),
    });
  AppText.displayName = 'Text';

  const AppTextInput = (props: any) =>
    React.createElement(OrigInput, {
      ...props,
      maxFontSizeMultiplier: props?.maxFontSizeMultiplier ?? MAX_FONT_SCALE,
      style: androidTextStyle(props?.style),
    });
  AppTextInput.displayName = 'TextInput';
  // Statics some code relies on (TextInput.State for focus handling)
  Object.assign(AppTextInput, OrigInput);

  try {
    Object.defineProperty(RN, 'Text', { configurable: true, enumerable: true, get: () => AppText });
    Object.defineProperty(RN, 'TextInput', { configurable: true, enumerable: true, get: () => AppTextInput });
    RN.__appFont = true;
  } catch {
    // Module shape changed — fall back to the system font rather than crash
  }
}
