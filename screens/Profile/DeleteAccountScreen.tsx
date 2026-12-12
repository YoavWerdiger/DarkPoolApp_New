import i18n from '../../lib/i18n';
import { PASSWORD_KEYBOARD, sanitizePassword } from '../../utils/passwordInput';
import React, { useEffect, useRef, useState } from 'react';
import { Text, ScrollView, TextInput, View, Pressable, Animated, Easing, StyleSheet } from 'react-native';
import { CreditCard, UserX, Users, type LucideIcon } from 'lucide-react-native';
import { Ionicons } from '@expo/vector-icons';
// edge-to-edge (SDK 58): adjustResize לא מקטין את החלון באנדרואיד — KAV של keyboard-controller עובד בשתי הפלטפורמות
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { useAuth } from '../../context/AuthContext';
import { deleteOwnAccount } from '../../services/supportService';
import { supabase } from '../../services/supabase';
import { AuthService } from '../../services/authService';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { legacyAlert } from '../../utils/appDialog';
import { SettingsGlassCard } from '../../components/profile/ProfileSettingsUI';
import { settingsHebrewText, settingsRowType, settingsBodyType } from '../../components/profile/settingsType';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { formFieldInputStyle, formFieldShellStyle } from '../../components/ui/formControl';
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
  // how this account signs in — a password, or Google / Apple (verified by signing in again)
  const [provider, setProvider] = useState<'email' | 'google' | 'apple' | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [reauthed, setReauthed] = useState(false);
  const [reauthing, setReauthing] = useState(false);
  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      const p = String(data.user?.app_metadata?.provider ?? 'email');
      setProvider(p === 'google' || p === 'apple' ? p : 'email');
      setUserId(data.user?.id ?? null);
    });
  }, []);
  const verified = provider === 'email' ? password.length >= 6 : reauthed;

  const reauth = async () => {
    if (reauthing || !provider || provider === 'email') return;
    setReauthing(true);
    try {
      const res = provider === 'google' ? await AuthService.signInWithGoogle() : await AuthService.signInWithApple();
      if (res.user?.id && res.user.id === userId) {
        void HapticFeedback.success();
        setReauthed(true);
      } else if (res.error || (res.user && res.user.id !== userId)) {
        legacyAlert(t('s7'), t('reauthMismatch'));
      }
    } finally {
      setReauthing(false);
    }
  };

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
          {/* the headline: what this does, said once and calmly */}
          <View style={styles.hero}>
            <View style={[styles.heroIcon, { backgroundColor: lossRedAlpha(0.12) }]}>
              <Ionicons name="person-remove-outline" size={26} color={colors.danger.main} />
            </View>
            <Text style={[styles.heroTitle, { color: colors.text.primary }]}>{t('heroTitle')}</Text>
            <Text style={[body, styles.heroSub]}>{t('heroSub')}</Text>
          </View>

          {/* what happens — settings-card rows: icon, one sentence, divider */}
          <SettingsGlassCard>
            <ImpactRow icon={UserX} text={t('impactProfile')} />
            <ImpactRow icon={CreditCard} text={t('impactBilling')} />
            <ImpactRow icon={Users} text={t('impactCommunity')} last />
          </SettingsGlassCard>

          {/* prove it's you — the hold stays locked until then */}
          <SettingsGlassCard style={{ padding: APP_LAYOUT.cardPadding }}>
            <Text style={title}>{t('verifyTitle')}</Text>
            {provider === 'email' ? (
              <>
                <Text style={[body, { fontSize: 13, marginTop: 4, marginBottom: 12 }]}>{t('verifyPw')}</Text>
                <View
                  style={[
                    { flexDirection: 'row', alignItems: 'center', borderRadius: tokens.borderRadius.full, paddingHorizontal: APP_LAYOUT.cardPadding, minHeight: 52 },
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
              </>
            ) : provider ? (
              <>
                <Text style={[body, { fontSize: 13, marginTop: 4, marginBottom: 12 }]}>
                  {t(provider === 'google' ? 'verifyGoogle' : 'verifyApple')}
                </Text>
                <Pressable
                  onPress={() => void reauth()}
                  disabled={reauthed || reauthing}
                  style={[styles.reauthBtn, { backgroundColor: reauthed ? lossRedAlpha(0) : colors.background.cardSolid, borderColor: colors.border.divider }]}
                  accessibilityRole="button"
                >
                  {reauthing ? (
                    <ActivityIndicator size="small" color={colors.text.primary} />
                  ) : (
                    <Ionicons
                      name={reauthed ? 'checkmark-circle' : provider === 'google' ? 'logo-google' : 'logo-apple'}
                      size={20}
                      color={reauthed ? tokens.colors.primary.main : colors.text.primary}
                    />
                  )}
                  <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text.primary }}>
                    {reauthed ? t('verified') : t(provider === 'google' ? 'reauthGoogle' : 'reauthApple')}
                  </Text>
                </Pressable>
              </>
            ) : (
              <ActivityIndicator size="small" color={colors.text.secondary} />
            )}
          </SettingsGlassCard>

          <HoldToDelete label={t('s43')} busyLabel={t('s44')} busy={deleting} disabled={!verified} onComplete={() => void runDelete()} />
          <Text style={[body, { textAlign: 'center', fontSize: 13 }]}>{verified ? t('s45') : t('holdLocked')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ImpactRow({ icon: Icon, text, last = false }: { icon: LucideIcon; text: string; last?: boolean }) {
  const { colors, layout } = useDesignTokens();
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 15, paddingHorizontal: layout.cardPadding }}>
        <Text style={{ ...settingsHebrewText, ...settingsBodyType, flex: 1, minWidth: 0, color: colors.text.primary }}>{text}</Text>
        <View style={{ marginLeft: 12, alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={20} color={colors.text.primary} strokeWidth={2} />
        </View>
      </View>
      {last ? null : <View style={{ height: 1, backgroundColor: colors.border.divider, marginHorizontal: layout.cardPadding }} />}
    </View>
  );
}

/** «החזק כדי למחוק» — לחיצה ממושכת של 2 שניות עם מילוי; שחרור מוקדם מבטל */
function HoldToDelete({
  label,
  busyLabel,
  busy,
  disabled = false,
  onComplete,
}: {
  label: string;
  busyLabel: string;
  busy: boolean;
  disabled?: boolean;
  onComplete: () => void;
}) {
  const { colors } = useDesignTokens();
  const progress = useRef(new Animated.Value(0)).current;
  const anim = useRef<Animated.CompositeAnimation | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => () => anim.current?.stop(), []);

  const start = () => {
    if (busy || disabled) return;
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
      disabled={busy || disabled}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy || disabled }}
      style={[styles.hold, { borderColor: colors.danger.main, opacity: disabled && !busy ? 0.4 : 1 }]}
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
  hero: { alignItems: 'center', paddingTop: 8, paddingBottom: 4, gap: 8 },
  heroIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  heroSub: { textAlign: 'center', paddingHorizontal: 12 },
  reauthBtn: { height: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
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
