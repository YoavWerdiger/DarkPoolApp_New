/**
 * תיבת החיפוש האחידה של האפליקציה — אותו עצם בכל מקום (קהילה, חדשות, יומן, אינסיידרים, שיטים):
 * גלולה בגובה 46, רקע cardSolid, זכוכית מגדלת בקצה, X לניקוי לידה כשיש טקסט, והטקסט מיושר לימין.
 */
import React, { forwardRef } from 'react';
import { glassTintFor, GLASS_NEUTRAL_DARK, useIsDarkCanvas } from './GlassBackdrop';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from './DesignTokens';
import { LiquidGlassView } from './liquidGlass';
import { APP_TYPE } from './appType';
import { TEXT_DIR } from '../../lib/i18n/language';
import { ROOT_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';

export const APP_SEARCH_FIELD_HEIGHT = 46;

export type AppSearchFieldProps = Omit<TextInputProps, 'style'> & {
  value: string;
  onChangeText: (text: string) => void;
  /** ניקוי — ברירת מחדל onChangeText('') */
  onClear?: () => void;
  /** מיקום / שוליים של התיבה */
  style?: StyleProp<ViewStyle>;
  /** טעינת תוצאות — ספינר קטן ליד הזכוכית */
  loading?: boolean;
  /** רכיב הקלט — BottomSheetTextInput בתוך שיט של gorhom */
  InputComponent?: React.ComponentType<any>;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const AppSearchField = forwardRef<any, AppSearchFieldProps>(function AppSearchField(
  { value, onChangeText, onClear, style, loading = false, InputComponent = TextInput, placeholder, ...inputProps },
  ref,
) {
  const tokens = useDesignTokens();
  const darkCanvas = useIsDarkCanvas();
  // iOS Liquid Glass, stage 2: the pill is glass (same material as the tab bar); elsewhere the card colour
  const Shell = (LiquidGlassView ?? View) as React.ComponentType<React.ComponentProps<typeof View> & { glassEffectStyle?: 'regular'; isInteractive?: boolean; tintColor?: string }>;
  return (
    <Shell
      {...(LiquidGlassView
        ? { glassEffectStyle: 'regular' as const, isInteractive: true, tintColor: glassTintFor(tokens.colors.background.cardSolid) }
        : {})}
      style={[
        styles.shell,
        {
          // dark: the grey field on a plain view under the glass
          backgroundColor: LiquidGlassView ? (darkCanvas ? GLASS_NEUTRAL_DARK : 'transparent') : tokens.colors.background.cardSolid,
          borderRadius: tokens.borderRadius.search,
        },
        style,
      ]}
    >
      {/* זכוכית בקצה, ה־X לידה, הטקסט ממלא ומיושר לימין — כמו חיפוש הקבוצות */}
      {loading ? (
        <ActivityIndicator size="small" color={tokens.colors.text.tertiary} style={styles.icon} />
      ) : (
        <Ionicons name="search" size={18} color={tokens.colors.text.secondary} style={styles.icon} />
      )}
      {value.length > 0 ? (
        <Pressable
          onPress={onClear ?? (() => onChangeText(''))}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={i18n.t('auto.components__chat__ChatBottomSheet.s3')}
          style={({ pressed }) => pressed && { opacity: 0.6 }}
        >
          <Ionicons name="close-circle" size={18} color={tokens.colors.text.tertiary} />
        </Pressable>
      ) : null}
      <InputComponent
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? i18n.t('auto.components__chat__ChatBottomSheet.s2')}
        // readable on the glass field in both themes (tertiary sank into it)
        placeholderTextColor={tokens.colors.text.secondary}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="never"
        {...inputProps}
        style={[styles.input, { color: tokens.colors.text.primary }]}
      />
    </Shell>
  );
});

const styles = StyleSheet.create({
  shell: {
    direction: ROOT_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: APP_SEARCH_FIELD_HEIGHT,
    paddingHorizontal: 16,
    borderWidth: 0,
  },
  icon: { width: 18 },
  input: {
    flex: 1,
    fontSize: APP_TYPE.body.fontSize,
    fontWeight: APP_TYPE.body.fontWeight,
    // בלי lineHeight — ב-iOS שדה חד-שורתי עם lineHeight «שוקע»
    paddingVertical: 0,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
  },
});
