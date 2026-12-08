import i18n from '../../lib/i18n';
import { glassTintFor, GLASS_NEUTRAL_DARK, useIsDarkCanvas } from '../ui/GlassBackdrop';
import { SendButton } from '../ui/SendButton';
import React, { useMemo } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
  type TextInputProps, TouchableOpacity } from 'react-native';
import { APP_TYPE } from '../ui/appType';
import { Ionicons } from '@expo/vector-icons';
import { LiquidGlassView } from '../ui/liquidGlass';
import UICard from '../ui/UICard';
import { CHROME_UICARD, chromeSurfaceCardStyle, chromeSurfaceFill } from '../ui/chromeControl';
import { useDesignTokens } from '../ui/DesignTokens';
import type { TextInputInstance } from 'react-native';

import { PURE_WHITE } from '../ui/designTokensStatic';
/**
 * שורת הקלט המשותפת של הצ'אט — גלולת זכוכית עם שדה טקסט RTL רב-שורות
 * וכפתור שליחה עגול צף בצד (סגנון וואטסאפ). משותפת לצ'אט הרגיל ולפריוויו המדיה
 * כדי שהעיצוב וההתנהגות יהיו זהים בשני המקומות.
 */
export interface ChatComposerBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  placeholderTextColor?: string;
  editable?: boolean;
  multiline?: boolean;
  numberOfLines?: number;
  maxLength?: number;
  inputRef?: React.Ref<TextInputInstance>;
  nativeID?: string;
  keyboardAppearance?: TextInputProps['keyboardAppearance'];
  blurOnSubmit?: boolean;
  showSoftInputOnFocus?: boolean;
  /** נקרא בלחיצה על כפתור השליחה המובנה (מתעלמים ממנו כאשר מסופק `trailing`) */
  onSend?: () => void;
  sendDisabled?: boolean;
  /** תוכן בתוך הגלולה לפני שדה הטקסט (למשל כפתור צירוף) */
  leading?: React.ReactNode;
  /** דריסת כפתור הפעולה החיצוני. אם לא סופק — מוצג כפתור שליחה ברירת מחדל */
  trailing?: React.ReactNode;
  /** תוכן נוסף בתוך הגלולה אחרי שדה הטקסט (למשל מונה תווים) */
  overlay?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  /** דריסת מילוי/מסגרת הגלולה — למשל שדה על כרטיס בפריוויו */
  pillStyle?: StyleProp<ViewStyle>;
}

export default function ChatComposerBar({
  value,
  onChangeText,
  onBlur,
  placeholder,
  placeholderTextColor,
  editable = true,
  multiline = true,
  numberOfLines = 2,
  maxLength,
  inputRef,
  nativeID,
  keyboardAppearance = 'dark',
  blurOnSubmit = false,
  showSoftInputOnFocus = true,
  onSend,
  sendDisabled = false,
  leading,
  trailing,
  overlay,
  containerStyle,
  inputStyle,
  pillStyle,
}: ChatComposerBarProps) {
  const tokens = useDesignTokens();
  const darkCanvas = useIsDarkCanvas();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  return (
    <ScrollView
      keyboardShouldPersistTaps="always"
      keyboardDismissMode="none"
      scrollEnabled={false}
      bounces={false}
      nestedScrollEnabled={false}
      showsVerticalScrollIndicator={false}
      style={styles.scrollHost}
      contentContainerStyle={styles.scrollContent}
    >
    <View style={[styles.container, containerStyle]}>
      {/* בלי צל — משטח chrome שטוח כמו שאר הטופו */}
      {/* dark: the grey pill on this plain view under the glass (a device renders the glass tint near-black alone) */}
      <View style={[styles.pillShadow, LiquidGlassView && darkCanvas ? { backgroundColor: GLASS_NEUTRAL_DARK } : null]}>
      {/* iOS Liquid Glass: the message pill is glass (same material as the tab bar); else the chrome card */}
      {LiquidGlassView ? (
        <LiquidGlassView
          glassEffectStyle="regular"
          isInteractive
          tintColor={glassTintFor(chromeSurfaceFill(tokens))}
          style={[styles.pillOuter, pillStyle, { backgroundColor: 'transparent' }]}
        >
          <View style={styles.pillContent}>
        {leading}
        <TextInput
          ref={inputRef}
          nativeID={nativeID}
          style={[styles.textInput, inputStyle]}
          placeholder={placeholder}
          placeholderTextColor={placeholderTextColor ?? tokens.colors.text.secondary}
          value={value}
          onChangeText={onChangeText}
          onBlur={onBlur}
          multiline={multiline}
          numberOfLines={numberOfLines}
          maxLength={maxLength}
          editable={editable}
          blurOnSubmit={blurOnSubmit}
          showSoftInputOnFocus={showSoftInputOnFocus}
          keyboardAppearance={keyboardAppearance}
          importantForAutofill="no"
        />
        {overlay}
          </View>
        </LiquidGlassView>
      ) : (
      <UICard
        {...CHROME_UICARD}
        style={[styles.pillOuter, chromeSurfaceCardStyle(tokens), pillStyle]}
        contentContainerStyle={styles.pillContent}
      >
        {leading}
        <TextInput
          ref={inputRef}
          nativeID={nativeID}
          style={[styles.textInput, inputStyle]}
          placeholder={placeholder}
          placeholderTextColor={placeholderTextColor ?? tokens.colors.text.secondary}
          value={value}
          onChangeText={onChangeText}
          onBlur={onBlur}
          multiline={multiline}
          numberOfLines={numberOfLines}
          maxLength={maxLength}
          editable={editable}
          blurOnSubmit={blurOnSubmit}
          showSoftInputOnFocus={showSoftInputOnFocus}
          keyboardAppearance={keyboardAppearance}
          importantForAutofill="no"
        />
        {overlay}
      </UICard>
      )}
      </View>

      {trailing !== undefined ? (
        trailing
      ) : (
        // סגנון סטטי (לא פונקציה) — css-interop מפיל לפעמים style כפונקציה ב-Pressable,
        // ואז הכפתור נשאר בלי רקע וגודל (רק אייקון דחוס)
        <SendButton
          onPress={() => onSend?.()}
          disabled={sendDisabled}
          iconSize={24}
          style={styles.sendButton}
          accessibilityLabel={i18n.t('auto.components__chat__ChatComposerBar.s1')}
        />
      )}
    </View>
    </ScrollView>
  );
}

const createStyles = (tokens: ReturnType<typeof useDesignTokens>) =>
  StyleSheet.create({
    scrollHost: {
      width: '100%',
      flexGrow: 0,
    },
    scrollContent: {
      flexGrow: 1,
    },
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'transparent',
      paddingTop: 2,
      gap: 0,
    },
    /** עוטף פריסה בלבד — רקע/מסגרת מגיעים מ־UICard (chrome), בלי צל */
    pillShadow: {
      flex: 1,
      borderRadius: 30,
    },
    pillOuter: {
      width: '100%',
      borderRadius: 30,
      overflow: 'hidden',
    },
    pillContent: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: tokens.spacing.sm + 1,
      // 3 + 40 + 3 = 46 — אותו גובה כמו כפתור השליחה
      paddingVertical: 3,
      gap: tokens.spacing.xs,
      minHeight: 46,
    },
    textInput: {
      flex: 1,
      minHeight: 40,
      maxHeight: 88,
      paddingHorizontal: tokens.spacing.md - 2,
      // iOS מתעלם מ-textAlignVertical: שורה אחת חייבת למלא בדיוק את minHeight (9 + 22 + 9 = 40),
      // אחרת הטקסט נצמד למעלה והרווח העודף נאסף למטה
      paddingTop: 9,
      paddingBottom: 9,
      lineHeight: 22,
      includeFontPadding: false,
      // 17 כמו iMessage/וואטסאפ — 16 נראה קטן בגלולה של 46
      fontSize: APP_TYPE.cardTitle.fontSize,
      color: tokens.colors.text.primary,
      textAlignVertical: 'center',
      textAlign: 'right',
    },
    /** כפתור שליחה עגול חיצוני — סגנון וואטסאפ */
    sendButton: {
      width: 46,
      height: 46,
      borderRadius: 23,
      justifyContent: 'center',
      alignItems: 'center',
      flexShrink: 0,
      marginStart: 8,
      alignSelf: 'flex-end',
      marginBottom: 3,
    },
  });
