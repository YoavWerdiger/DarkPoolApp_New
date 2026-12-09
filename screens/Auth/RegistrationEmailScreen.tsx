import i18n from '../../lib/i18n';
import { FormErrorNote } from '../../components/onboarding/FormErrorNote';
import React, { useState, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useRegistration } from '../../context/RegistrationContext';
import { AuthService } from '../../services/authService';
import CashAppScreen from '../../components/ui/CashAppScreen';
import CashAppInput from '../../components/ui/CashAppInput';
import CashAppButton from '../../components/ui/CashAppButton';
import { EmailDomainChips } from '../../components/onboarding/RegistrationLive';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { ONBOARDING_STEPS, ONBOARDING_TOTAL_STEPS } from '../../constants/onboardingFlow';
import {
  safeRegistrationBack,
  useRegistrationExitOptional,
} from '../../hooks/useExitRegistration';
import { noteError } from '../../utils/silentError';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RegistrationEmailScreen = ({ navigation }: { navigation: any }) => {
  const { data, setData } = useRegistration();
  const exitRegistration = useRegistrationExitOptional();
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
        <FormErrorNote
          message={error}
          {...(error === i18n.t('auto.screens__Auth__RegistrationEmailScreen.s2')
            ? { actionLabel: i18n.t('auto.screens__Auth__RegistrationEmailScreen.s12'), onAction: openPasswordReset }
            : null)}
        />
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
