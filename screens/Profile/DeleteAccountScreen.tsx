import i18n from '../../lib/i18n';
import { PASSWORD_KEYBOARD, sanitizePassword } from '../../utils/passwordInput';
import React, { useEffect, useRef, useState } from 'react';
import { Text, ScrollView, TextInput, View, Pressable, Animated, Easing, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
// edge-to-edge (SDK 58): adjustResize לא מקטין את החלון באנדרואיד — KAV של keyboard-controller עובד בשתי הפלטפורמות
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { useAuth } from '../../context/AuthContext';
import { deleteOwnAccount } from '../../services/supportService';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { legacyAlert } from '../../utils/appDialog';
import { SettingsGlassCard } from '../../components/profile/ProfileSettingsUI';
import { settingsHebrewText, settingsRowType, settingsBodyType } from '../../components/profile/settingsType';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { formFieldInputStyle, formFieldLabelStyle, formFieldShellStyle } from '../../components/ui/formControl';
import { PasswordVisibilityToggle } from '../../components/ui/PasswordVisibilityToggle';
import { ActivityIndicator } from '../../components/ui/AppSpinner';

import { PURE_WHITE, lossRedAlpha } from '../../components/ui/designTokensStatic';
/**
 * מחיקת חשבון — שלושה שלבים (כמו Spotify / Instagram / Discord):
 *  1. «לפני שנפרדים» — שיחה עם ברוך בוואטסאפ (שימור), קישור משני להמשך
 *  2. «מה יקרה» — מה נמחק ומה נשאר, לפי מה ש-delete-account עושה בפועל
 *  3. אישור סופי — סיסמה (לחשבונות עם סיסמה) + «החזק כדי למחוק» (2 שניות)
 * המחיקה עצמה נשארת זמינה מתוך האפליקציה — חובה ב-App Store 5.1.1(v) ו-Google Play.
 */

const HOLD_MS = 2000;
const t = (k: string) => i18n.t(`auto.screens__Profile__DeleteAccountScreen.${k}`);


export default function DeleteAccountScreen({ navigation }: any) {
  const tokens = useDesignTokens();
  const { colors } = tokens;
  const { signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const runDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      // השרת (delete-account) מצפה ל«מחק» — האישור כאן הוא הלחיצה הממושכת
      await deleteOwnAccount({ confirm: 'מחק', password: password || undefined });
      void HapticFeedback.warning();
      await signOut();
    } catch (e) {
      setDeleting(false);
      legacyAlert(t('s7'), e instanceof Error ? e.message : t('s7'));
    }
  };

  const goBack = () => navigation.goBack();

  const body = { ...settingsHebrewText, ...settingsBodyType, color: colors.text.secondary } as const;
  const title = { ...settingsHebrewText, ...settingsRowType, color: colors.text.primary } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background.primary }} edges={['top', 'bottom']}>
      <ChatSubScreenHeader title={t('s3')} onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
            paddingTop: APP_LAYOUT.sectionHeaderToContent,
            paddingBottom: 48,
            gap: APP_LAYOUT.cardStackGap,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {/* one simple screen: what goes, the password, hold to delete (no retention detour) */}
          <SettingsGlassCard style={{ padding: APP_LAYOUT.cardPadding }}>
            <Text style={title}>{t('s24')}</Text>
            <View style={{ marginTop: APP_LAYOUT.cardStackGap, gap: 14 }}>
              <ImpactRow icon="person-remove-outline" title={t('s26')} text={t('s27')} />
              <ImpactRow icon="card-outline" title={t('s28')} text={t('s29')} />
              <ImpactRow icon="chatbubbles-outline" title={t('s30')} text={t('s31')} />
            </View>
          </SettingsGlassCard>

          <View style={[styles.warn, { backgroundColor: lossRedAlpha(0.08), borderColor: lossRedAlpha(0.25) }]}>
            <Ionicons name="alert-circle-outline" size={18} color={colors.danger.main} />
            <Text style={[body, { flex: 1, color: colors.danger.main }]}>{t('s36')}</Text>
          </View>

          <SettingsGlassCard style={{ padding: APP_LAYOUT.cardPadding }}>
            <Text style={formFieldLabelStyle({ tokens, focused })}>{t('s41')}</Text>
            <View
              style={[
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderRadius: tokens.borderRadius.full,
                  paddingHorizontal: APP_LAYOUT.cardPadding,
                  minHeight: 52,
                  marginBottom: 8,
                },
                formFieldShellStyle({ tokens, focused, error: false }),
              ]}
            >
              <PasswordVisibilityToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />
              <TextInput
                value={password}
                onChangeText={(v) => setPassword(sanitizePassword(v))}
                keyboardType={PASSWORD_KEYBOARD}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={[formFieldInputStyle(), { color: colors.text.primary }]}
                placeholder={t('s42')}
                placeholderTextColor={colors.text.tertiary}
              />
            </View>
            <Text style={[body, { fontSize: 13, marginBottom: APP_LAYOUT.cardStackGap }]}>{t('pwHint')}</Text>

            <HoldToDelete label={t('s43')} busyLabel={t('s44')} busy={deleting} onComplete={() => void runDelete()} />
            <Text style={[body, { textAlign: 'center', marginTop: 10, fontSize: 13 }]}>{t('s45')}</Text>
          </SettingsGlassCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ImpactRow({ icon, title, text }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }) {
  const { colors } = useDesignTokens();
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 12, alignItems: 'flex-start' }}>
      <View style={[styles.iconWrap, { backgroundColor: colors.background.tertiary }]}>
        <Ionicons name={icon} size={18} color={colors.text.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ ...settingsHebrewText, ...settingsRowType, fontSize: 15, color: colors.text.primary }}>{title}</Text>
        <Text style={{ ...settingsHebrewText, ...settingsBodyType, fontSize: 13, color: colors.text.secondary }}>{text}</Text>
      </View>
    </View>
  );
}

/** «החזק כדי למחוק» — לחיצה ממושכת של 2 שניות עם מילוי; שחרור מוקדם מבטל */
function HoldToDelete({
  label,
  busyLabel,
  busy,
  onComplete,
}: {
  label: string;
  busyLabel: string;
  busy: boolean;
  onComplete: () => void;
}) {
  const { colors } = useDesignTokens();
  const progress = useRef(new Animated.Value(0)).current;
  const anim = useRef<Animated.CompositeAnimation | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => () => anim.current?.stop(), []);

  const start = () => {
    if (busy) return;
    void HapticFeedback.impactLight();
    anim.current?.stop();
    anim.current = Animated.timing(progress, {
      toValue: 1,
      duration: HOLD_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.current.start(({ finished }) => {
      if (finished) {
        void HapticFeedback.warning();
        onComplete();
      }
    });
  };

  const cancel = () => {
    if (busy) return;
    anim.current?.stop();
    Animated.timing(progress, { toValue: 0, duration: 200, useNativeDriver: false }).start();
  };

  const fillWidth = progress.interpolate({ inputRange: [0, 1], outputRange: [0, width] });

  return (
    <Pressable
      onPressIn={start}
      onPressOut={cancel}
      disabled={busy}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.hold, { borderColor: colors.danger.main }]}
    >
      <Animated.View style={[styles.holdFill, { width: busy ? '100%' : fillWidth, backgroundColor: colors.danger.main }]} />
      <View style={styles.holdContent}>
        {busy ? <ActivityIndicator size="small" color={PURE_WHITE} /> : <Ionicons name="trash-outline" size={18} color={colors.danger.main} />}
        <Text style={{ fontSize: 16, fontWeight: '600', color: busy ? PURE_WHITE : colors.danger.main }}>
          {busy ? busyLabel : label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  iconWrap: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  warn: {
    flexDirection: 'row-reverse',
    gap: 10,
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  hold: {
    height: 56,
    borderRadius: 9999,
    borderWidth: 1.5,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  holdFill: { position: 'absolute', top: 0, bottom: 0, right: 0 },
  holdContent: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
