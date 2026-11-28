import i18n from '../../lib/i18n';
import { IS_RTL_UI } from '../../lib/i18n/direction';
import { APP_TYPE } from '../../components/ui/appType';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRegistration } from '../../context/RegistrationContext';
import { AuthService } from '../../services/authService';
import CashAppScreen from '../../components/ui/CashAppScreen';
import CashAppInput from '../../components/ui/CashAppInput';
import CashAppButton from '../../components/ui/CashAppButton';
import { EmailDomainChips } from '../../components/onboarding/RegistrationLive';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { ONBOARDING_STEPS, ONBOARDING_TOTAL_STEPS } from '../../constants/onboardingFlow';
import {
  safeRegistrationBack,
  useRegistrationExitOptional,
} from '../../hooks/useExitRegistration';
import { noteError } from '../../utils/silentError';

import { lossRedAlpha } from '../../components/ui/designTokensStatic';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RegistrationEmailScreen = ({ navigation }: { navigation: any }) => {
  const { data, setData } = useRegistration();
  const exitRegistration = useRegistrationExitOptional();
  const tokens = useDesignTokens();
  const [email, setEmail] = useState(data.email || '');
  const [error, setError] = useState('');

  const openPasswordReset = () => {
    void HapticFeedback.selection();
    const params = { email: email.trim().toLowerCase() };
    // ForgotPassword יושב ב-AuthStack (אח של ההרשמה בשורש) — קודם ישיר, אחרת דרך Auth
    try {
      const state = navigation.getState?.();
      if (state?.routeNames?.includes('ForgotPassword')) {
        navigation.navigate('ForgotPassword', params);
        return;
      }
    } catch (e) {
      noteError('RegistrationEmailScreen', e);
    }
    navigation.navigate('Auth', { screen: 'ForgotPassword', params });
  };
  const [loading, setLoading] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  const formatOk = EMAIL_RE.test(email.trim());
  const canContinue =
    !loading && !checkingEmail && formatOk && error.length === 0 && email.trim().length > 0;

  // בדיקת מייל עם debounce
  useEffect(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    if (!formatOk || email.trim().length === 0) {
      setCheckingEmail(false);
      return;
    }

    setCheckingEmail(true);
    debounceTimer.current = setTimeout(async () => {
      try {
        const { exists, error: emailError } = await AuthService.checkEmailExists(email.trim());

        if (emailError) {
          setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s1'));
        } else if (exists === true) {
          const normalized = email.trim().toLowerCase();
          const resumeSame =
            data.email?.toLowerCase() === normalized &&
            (!!data.emailOtpSentAt || !!data.pendingAuthUserId || data.emailVerified);
          if (resumeSame) {
            setError('');
          } else {
            setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s2'));
          }
        } else {
          setError('');
        }
      } catch {
        setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s1'));
      } finally {
        setCheckingEmail(false);
      }
    }, 800);

    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [email, formatOk, data.email, data.emailOtpSentAt, data.pendingAuthUserId, data.emailVerified]);

  const handleNext = async () => {
    if (!canContinue) return;

    setError('');

    if (!formatOk) {
      setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s3'));
      return;
    }

    if (email.trim().length === 0) {
      setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s4'));
      return;
    }

    setLoading(true);
    try {
      const normalized = email.trim().toLowerCase();
      // אם כבר אומת באותה זרימה — לא שולחים OTP מחדש
      if (data.emailVerified && data.email?.toLowerCase() === normalized && data.pendingAuthUserId) {
        setData({ ...data, email: normalized });
        navigation.navigate('RegistrationPassword');
        return;
      }

      const { exists, error: emailError } = await AuthService.checkEmailExists(normalized);

      if (emailError) {
        setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s5'));
        return;
      }
      if (exists === true) {
        // signInWithOtp יוצר auth/users כבר בשליחה — אותו מייל באותה זרימה מותר להמשיך לאימות
        const resumeSame =
          data.email?.toLowerCase() === normalized &&
          (!!data.emailOtpSentAt || !!data.pendingAuthUserId || data.emailVerified);
        if (!resumeSame) {
          setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s2'));
          return;
        }
      }

      // ניווט תמיד למסך OTP — השליחה עצמה קורית שם (עם הצגת שגיאות / Resend)
      const emailChanged = data.email?.toLowerCase() !== normalized;
      setData({
        ...data,
        email: normalized,
        emailVerified: false,
        // אם החליפו מייל — מכריחים שליחה מחדש במסך האימות
        emailOtpSentAt: emailChanged ? null : data.emailOtpSentAt,
      });
      void HapticFeedback.success();
      navigation.navigate('RegistrationEmailVerification');
    } catch (err) {
      console.error('[RegistrationEmailScreen] חריגה ב-handleNext:', err);
      setError(i18n.t('auto.screens__Auth__RegistrationEmailScreen.s5'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <CashAppScreen
      title={i18n.t('auto.screens__Auth__RegistrationEmailScreen.s6')}
      subtitle={i18n.t('auto.screens__Auth__RegistrationEmailScreen.s7')}
      currentStep={ONBOARDING_STEPS.email}
      totalSteps={ONBOARDING_TOTAL_STEPS}
      progressVariant="dots"
      showBack
      onBack={() => {
        void HapticFeedback.impactLight();
        safeRegistrationBack(navigation, {
          exit: exitRegistration,
          fallbackRoute: 'RegistrationPhone',
        });
      }}
      footer={
        <CashAppButton
          title={i18n.t('auto.screens__Auth__RegistrationEmailScreen.s8')}
          variant="primary"
          size="lg"
          onPress={handleNext}
          loading={loading}
          disabled={!canContinue}
        />
      }
    >
      {error ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: lossRedAlpha(0.08),
            borderWidth: 1,
            borderColor: lossRedAlpha(0.35),
            borderRadius: 12,
            padding: 16,
            marginBottom: tokens.spacing.lg,
          }}
        >
          <Ionicons name="alert-circle" size={20} color={tokens.colors.status.danger} style={{ marginLeft: 8 }} />
          <Text
            style={{
              color: tokens.colors.status.danger,
              fontSize: 15,
              fontWeight: '600',
              textAlign: 'right',
              writingDirection: TEXT_DIR,
              flex: 1,
            }}
          >
            {error}
          </Text>
        </View>
      ) : null}

      {/* המייל כבר רשום — איפוס סיסמה בצעד אחד (מסך «שכחתי סיסמה» עם המייל ממולא) */}
      {error && error === i18n.t('auto.screens__Auth__RegistrationEmailScreen.s2') ? (
        <TouchableOpacity
          onPress={openPasswordReset}
          activeOpacity={0.7}
          hitSlop={8}
          // בצד הטקסט (ימין בעברית/ערבית, שמאל באנגלית) — שורש LTR, לכן יישור פיזי
          style={{ alignSelf: IS_RTL_UI ? 'flex-end' : 'flex-start', marginTop: -tokens.spacing.sm, marginBottom: tokens.spacing.lg }}
          accessibilityRole="link"
        >
          {/* אותה טיפוגרפיה כמו «שכחת סיסמה?» במסך הכניסה */}
          <Text
            style={{
              fontSize: APP_TYPE.cardBody.fontSize,
              lineHeight: APP_TYPE.cardBody.lineHeight,
              fontWeight: APP_TYPE.cardTitle.fontWeight,
              color: tokens.colors.text.primary,
              textAlign: IS_RTL_UI ? 'right' : 'left',
              writingDirection: TEXT_DIR,
            }}
          >
            {i18n.t('auto.screens__Auth__RegistrationEmailScreen.s12')}
          </Text>
        </TouchableOpacity>
      ) : null}

      <CashAppInput
        label={i18n.t('auto.screens__Auth__RegistrationEmailScreen.s9')}
        placeholder="you@example.com"
        value={email}
        onChangeText={(t) => {
          setEmail(t);
          if (error) setError('');
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        helperText={
          checkingEmail
            ? i18n.t('auto.screens__Auth__RegistrationEmailScreen.s10')
            : error
            ? undefined
            : i18n.t('auto.screens__Auth__RegistrationEmailScreen.s11')
        }
      />
      <EmailDomainChips
        email={email}
        onPick={(full) => {
          setEmail(full);
          if (error) setError('');
        }}
      />
      <View style={{ flex: 1 }} />
    </CashAppScreen>
  );
};

export default RegistrationEmailScreen;
