import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { legacyAlert } from '../../utils/appDialog';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import Reanimated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useSharedValue,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useRegistration } from '../../context/RegistrationContext';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { AuthService } from '../../services/authService';
import { SUBSCRIPTION_PLANS } from '../../services/paymentService';
import CashAppScreen from '../../components/ui/CashAppScreen';
import CashAppButton from '../../components/ui/CashAppButton';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { ONBOARDING_STEPS, ONBOARDING_TOTAL_STEPS } from '../../constants/onboardingFlow';
import {
  buildOnboardingIntroData,
} from '../../constants/onboardingQuestionnaire';
import { Confetti } from '../../components/onboarding/Confetti';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE } from '../../components/ui/appType';

const RING = 168;
const STROKE = 8;
const R = (RING - STROKE) / 2;
const CIRC = 2 * Math.PI * R;
const LOAD_MS = 3400;

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

/** שלבי ה«איסוף» המדומה — כל שלב מסומן ב-✓ כשההתקדמות עוברת את הסף שלו */
const SETUP_STEPS = [
  { at: 22, label: i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s1') },
  { at: 48, label: i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s2') },
  { at: 74, label: i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s3') },
  { at: 98, label: i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s4') },
];

function SetupStep({ label, state }: { label: string; state: 'wait' | 'active' | 'done' }) {
  const tokens = useDesignTokens();
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepIcon}>
        {state === 'done' ? (
          <Reanimated.View key="d" entering={ZoomIn.duration(200)}>
            <Ionicons name="checkmark-circle" size={22} color={tokens.colors.text.primary} />
          </Reanimated.View>
        ) : state === 'active' ? (
          <ActivityIndicator size="small" color={tokens.colors.text.secondary} />
        ) : (
          <Ionicons name="ellipse-outline" size={22} color={tokens.colors.text.tertiary} />
        )}
      </View>
      <Text
        style={[
          styles.stepText,
          { color: state === 'wait' ? tokens.colors.text.tertiary : tokens.colors.text.primary },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}
import { mediaService } from '../../services/mediaService';
import InvestmentDisclaimer from '../../components/legal/InvestmentDisclaimer';
import { track } from '../../lib/analytics';
import { noteError } from '../../utils/silentError';

const RegistrationSummaryScreen = ({ navigation }: { navigation: any }) => {
  const { data, resetData } = useRegistration();
  const { setUser, signOut, user: currentUser } = useAuth();
  const tokens = useDesignTokens();
  const [loading, setLoading] = useState(false);

  const firstName = (data.fullName || '').trim().split(/\s+/)[0] || '';

  // טעינה מדומה: טבעת 0→100% עם שלבים, ואז קונפטי + ברוך הבא
  const progress = useSharedValue(0);
  const [pct, setPct] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    progress.value = withTiming(100, { duration: LOAD_MS, easing: Easing.bezier(0.45, 0.05, 0.35, 1) });
    const t = setTimeout(() => {
      setDone(true);
      void HapticFeedback.success();
    }, LOAD_MS + 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useAnimatedReaction(
    () => Math.round(progress.value),
    (v, prev) => {
      if (v !== prev) runOnJS(setPct)(v);
    },
  );

  // טיק עדין בכל שלב שמסתיים
  const doneSteps = SETUP_STEPS.filter((st) => pct >= st.at).length;
  const prevDone = useRef(0);
  useEffect(() => {
    if (doneSteps > prevDone.current) void HapticFeedback.selection();
    prevDone.current = doneSteps;
  }, [doneSteps]);

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: CIRC * (1 - progress.value / 100),
  }));

  const handleFinish = async () => {
    setLoading(true);
    try {
      const introData = buildOnboardingIntroData({
        age: data.age,
        birthDate: data.birthDate,
        ageRange: data.ageRange,
        experienceLevel: data.experienceLevel,
        tradingFocus: data.tradingFocus,
        tradingStyles: data.tradingStyles,
        markets: data.markets,
        goals: data.goals,
        tradingPlatform: data.tradingPlatform,
        platformOther: data.platformOther,
        portfolioSize: data.portfolioSize,
        referralSource: data.referralSource,
      });

      const planId = data.accountType || 'free';
      const pendingId = data.pendingAuthUserId || data.googleUserId || null;
      let user;
      let signUpError: string | null = null;

      // תמונת הרישום נשמרת מקומית עד לסיכום — מעלים לפני כתיבה ל-users.
      const remoteProfile = await mediaService.ensureRemoteMediaUrl(data.profileImage, 'image');
      if (data.profileImage && remoteProfile.error) {
        setLoading(false);
        legacyAlert(i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s5'), remoteProfile.error || i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s6'));
        return;
      }
      const profilePictureUrl = remoteProfile.url;

      const finalizeExistingUser = async (userId: string) => {
        // account_type לא נכתב מהקליינט — היא עמודת הרשאה. המסלול שנבחר כבר
        // רשום ב-payment_transactions, וה-webhook של Cardcom הוא שמעדכן את
        // המנוי אחרי תשלום מאומת.
        // חשבון auth ישן בלי שורה ב-users — יוצרים אותה לפני העדכון
        await supabase.rpc('ensure_my_user_row');
        const { data: updatedRows, error: updateError } = await supabase
          .from('users')
          .update({
            phone: data.phone || null,
            track_id: data.trackId || '1',
            intro_data: introData,
            display_name: data.fullName || undefined,
            full_name: data.fullName || undefined,
            profile_picture: profilePictureUrl,
            registration_completed: true,
            updated_at: new Date().toISOString(),
          })
          .eq('id', userId)
          .select('id');

        if (updateError) throw new Error(updateError.message);
        if (!updatedRows?.length) throw new Error('לא נמצא חשבון מחובר — התחבר מחדש ונסה שוב');

        if (planId === 'free') {
          await AuthService.ensureFreeSubscriptionRow(userId);
        }

        return AuthService.getUserProfile(userId);
      };

      if (pendingId) {
        try {
          user = await finalizeExistingUser(pendingId);
        } catch (error: any) {
          signUpError = error.message || i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s7');
        }
      } else {
        try {
          await AsyncStorage.removeItem('saved_email');
          await AsyncStorage.removeItem('saved_password');
          await AsyncStorage.removeItem('remember_me');
          await AsyncStorage.setItem('explicit_logout', 'true');
        } catch (e) {
          noteError('RegistrationSummaryScreen', e);
        }

        if (currentUser) await signOut();

        try {
          const result = await AuthService.signUp({
            email: data.email,
            password: data.password,
            display_name: data.fullName,
            full_name: data.fullName,
            profile_picture: profilePictureUrl ?? undefined,
            phone: data.phone,
            track_id: data.trackId || '1',
            account_type: planId,
            intro_data: introData,
            registration_completed: true,
          });
          user = result.user;
          signUpError = result.error;

          if (user && planId === 'free') {
            await AuthService.ensureFreeSubscriptionRow(user.id);
          }
        } catch (authError: any) {
          signUpError = authError.message || 'Unknown error in AuthService';
        }
      }

      if (signUpError) {
        setLoading(false);
        legacyAlert(i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s8'), signUpError);
        return;
      }

      if (user) {
        const selectedPlan = SUBSCRIPTION_PLANS[planId as keyof typeof SUBSCRIPTION_PLANS];
        const planName = selectedPlan ? selectedPlan.name : i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s9');
        const enteredViaGoogle = data.isGoogleSignUp || !!data.googleUserId;
        const emailAlreadyVerified = data.emailVerified === true;
        const staySignedIn =
          enteredViaGoogle || emailAlreadyVerified || (!!pendingId && !!currentUser);

        if (staySignedIn) {
          setLoading(false);
          try {
            await AsyncStorage.removeItem('explicit_logout');
          } catch (e) {
            noteError('RegistrationSummaryScreen', e);
          }
          const fresh = await AuthService.getUserProfile(user.id);
          track('signup_completed', { method: data.isGoogleSignUp ? 'oauth' : 'email' });
          setUser(fresh || { ...user, registration_completed: true });
          if (resetData) resetData();

          legacyAlert(
            i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s10'),
            i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s11', { v0: planName }),
            [{ text: i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s12') }]
          );
        } else {
          setLoading(false);
          try {
            await AsyncStorage.setItem('explicit_logout', 'true');
          } catch (e) {
            noteError('RegistrationSummaryScreen', e);
          }
          await signOut(true);
          if (resetData) resetData();

          legacyAlert(
            i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s13'),
            i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s14', { v0: data.email }),
            [
              {
                text: i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s15'),
                onPress: async () => {
                  const { error } = await AuthService.resendVerificationEmail(data.email || '');
                  if (error) {
                    legacyAlert(i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s5'), error);
                  } else {
                    legacyAlert(i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s16'), i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s17'));
                  }
                },
              },
              {
                text: i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s18'),
                onPress: () => navigation.reset({ index: 0, routes: [{ name: 'Login' }] }),
              },
            ]
          );
        }
      } else {
        setLoading(false);
        legacyAlert(i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s5'), i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s19'));
      }
    } catch {
      setLoading(false);
      legacyAlert(i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s5'), i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s20'));
    }
  };

  return (
    <CashAppScreen
      title=""
      subtitle=""
      currentStep={ONBOARDING_STEPS.summary}
      totalSteps={ONBOARDING_TOTAL_STEPS}
      progressVariant="none"
      showBack={false}
      showClose={false}
      footer={
        <View>
        <InvestmentDisclaimer compact={false} style={{ paddingTop: 0, paddingBottom: 12, paddingHorizontal: 0 }} />
        <CashAppButton
          title={done ? i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s21') : i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s22')}
          variant="primary"
          size="lg"
          onPress={() => {
            void HapticFeedback.success();
            handleFinish();
          }}
          loading={loading}
          disabled={loading || !done}
        />
        </View>
      }
    >
      <View style={styles.centered}>
        <View style={styles.ring}>
          <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
            <Circle
              cx={RING / 2}
              cy={RING / 2}
              r={R}
              stroke={tokens.colors.border.divider}
              strokeWidth={STROKE}
              fill="none"
            />
            <AnimatedCircle
              cx={RING / 2}
              cy={RING / 2}
              r={R}
              stroke={tokens.colors.text.primary}
              strokeWidth={STROKE}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={`${CIRC} ${CIRC}`}
              animatedProps={ringProps}
              transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
            />
          </Svg>
          {done ? (
            <Reanimated.View key="avatar" entering={FadeIn.duration(450)} style={styles.ringInner}>
              {data.profileImage ? (
                <Image source={{ uri: data.profileImage }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: tokens.colors.text.primary }]}>
                  <Ionicons name="checkmark" size={64} color={tokens.colors.text.inverse} />
                </View>
              )}
            </Reanimated.View>
          ) : (
            <Reanimated.View key="pct" exiting={FadeOut.duration(150)} style={styles.ringInner}>
              <Text style={[styles.pct, { color: tokens.colors.text.primary }]}>{pct}%</Text>
            </Reanimated.View>
          )}
        </View>

        {done ? (
          <Reanimated.View key="welcome" entering={FadeInDown.delay(150).duration(380)} style={styles.textBlock}>
            <Text style={[styles.title, { color: tokens.colors.text.primary }]}>
              {firstName ? i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s23', { v0: firstName }) : i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s24')}
            </Text>
            <Text style={[styles.subtitle, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s25')}</Text>
          </Reanimated.View>
        ) : (
          <Reanimated.View key="loading" exiting={FadeOut.duration(180)} style={styles.textBlock}>
            <Text style={[styles.title, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Auth__RegistrationSummaryScreen.s26')}</Text>
            <View style={styles.steps}>
              {SETUP_STEPS.map((st, i) => {
                const prevAt = i === 0 ? 0 : SETUP_STEPS[i - 1].at;
                const state = pct >= st.at ? 'done' : pct >= prevAt ? 'active' : 'wait';
                return (
                  <Reanimated.View key={st.label} entering={FadeIn.delay(120 + i * 90).duration(260)}>
                    <SetupStep label={st.label} state={state} />
                  </Reanimated.View>
                );
              })}
            </View>
          </Reanimated.View>
        )}
      </View>
      <Confetti
        fire={done}
        // eslint-disable-next-line no-restricted-syntax -- צבעי קונפטי (חגיגה)
        colors={[tokens.colors.primary.main, tokens.colors.text.primary, '#FFC531', '#8E8E93', '#00E63D']}
      />
    </CashAppScreen>
  );
};

const AVATAR = RING - STROKE * 2 - 12;

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: RING,
    height: RING,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: APP_LAYOUT.sectionGap,
  },
  ringInner: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pct: {
    fontSize: APP_TYPE.flowTitle.fontSize + 6,
    fontWeight: APP_TYPE.flowTitle.fontWeight,
    fontVariant: ['tabular-nums'],
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: {
    fontSize: APP_TYPE.sectionSubtitle.fontSize,
    lineHeight: APP_TYPE.sectionSubtitle.lineHeight,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  steps: {
    alignSelf: 'stretch',
    gap: APP_LAYOUT.stackGapSmall + 4,
    marginTop: APP_LAYOUT.componentGap,
  },
  stepRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
  },
  stepIcon: {
    width: 24,
    alignItems: 'center',
  },
  stepText: {
    flex: 1,
    fontSize: APP_TYPE.cardBody.fontSize,
    lineHeight: APP_TYPE.cardBody.lineHeight,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
  },
  textBlock: {
    alignItems: 'center',
    gap: APP_LAYOUT.stackGapSmall,
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
  },
  title: {
    fontSize: APP_TYPE.flowTitle.fontSize,
    lineHeight: APP_TYPE.flowTitle.lineHeight,
    fontWeight: APP_TYPE.flowTitle.fontWeight,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
});

export default RegistrationSummaryScreen;
