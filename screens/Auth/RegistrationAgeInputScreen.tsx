import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useLayoutEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { WheelPicker } from '../../components/onboarding/WheelPicker';
import { appCaptionStyle } from '../../components/ui/appType';

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 100 }, (_, i) => THIS_YEAR - 99 + i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const MIN_AGE = 18;
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();
/** Full years between the birth date and today */
function ageOn(y: number, m: number, d: number): number {
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}
const Q = (k: string) => i18n.t(`auto.constants__onboardingQuestionnaire.${k}`);
import { useRegistration } from '../../context/RegistrationContext';
import CashAppScreen from '../../components/ui/CashAppScreen';
import CashAppButton from '../../components/ui/CashAppButton';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { ONBOARDING_STEPS, ONBOARDING_TOTAL_STEPS } from '../../constants/onboardingFlow';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import {
  safeRegistrationBack,
  useRegistrationExitOptional,
} from '../../hooks/useExitRegistration';

type Props = {
  navigation: any;
};

/**
 * מסך הזנת גיל מספרי (במקום בחירה מרשימה).
 * עיצוב: כותרת + input גדול במרכז + Continue למטה.
 */
const RegistrationAgeInputScreen = ({ navigation }: Props) => {
  const { data, setData } = useRegistration();
  const exitRegistration = useRegistrationExitOptional();
  const tokens = useDesignTokens();
  // Birth date — three wheels. Nothing counts as chosen until the user moves one (no preset age slips through).
  const saved = data.birthDate ? data.birthDate.split('-').map((n) => parseInt(n, 10)) : null;
  const [year, setYear] = useState(saved?.[0] ?? THIS_YEAR - 25);
  const [month, setMonth] = useState(saved?.[1] ?? 1);
  const [day, setDay] = useState(saved?.[2] ?? 1);
  const [touched, setTouched] = useState(!!saved);
  const [error, setError] = useState('');
  const dayCount = daysIn(year, month);
  const safeDay = Math.min(day, dayCount);
  const age = ageOn(year, month, safeDay);
  const underAge = touched && age < MIN_AGE;
  const isGoogleFlow = data.isGoogleSignUp || !!data.googleUserId;
  const [stackCanGoBack, setStackCanGoBack] = useState(() => navigation.canGoBack());

  // אחרי OTP / Google ה-App מרכיב מחדש את Onboarding עם Age כ-initial — אין היסטוריה.
  // goBack()/מחווה בלי stack קודם → GO_BACK לא מטופל וקורס.
  useLayoutEffect(() => {
    const syncBackState = () => {
      const can = navigation.canGoBack();
      setStackCanGoBack(can);
      navigation.setOptions({ gestureEnabled: can });
    };
    syncBackState();
    return navigation.addListener('state', syncBackState);
  }, [navigation]);

  const handleNext = () => {
    if (!touched) return;
    if (age < MIN_AGE) {
      setError(Q('dob_under18'));
      return;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    setData({
      ...data,
      age,
      birthDate: `${year}-${pad(month)}-${pad(safeDay)}`,
      accountType: data.accountType || 'free',
    });
    navigation.navigate('RegistrationExperience');
  };

  const pick = (set: (v: number) => void) => (v: number) => {
    set(v);
    setTouched(true);
    if (error) setError('');
  };

  const handleBack = () => {
    void HapticFeedback.impactLight();
    safeRegistrationBack(navigation, {
      exit: exitRegistration,
      fallbackRoute: isGoogleFlow ? undefined : 'RegistrationProfileImage',
    });
  };

  const canContinue = touched && !underAge;
  const showBack = stackCanGoBack || !isGoogleFlow || !!exitRegistration;

  return (
    <CashAppScreen
      title={Q('dob_title')}
      subtitle={Q('dob_sub')}
      currentStep={ONBOARDING_STEPS.age}
      totalSteps={ONBOARDING_TOTAL_STEPS}
      progressVariant="dots"
      showBack={showBack}
      onBack={handleBack}
      footer={
        <View>
          {underAge || error ? (
            <Text style={[appCaptionStyle, styles.errorText, { color: tokens.colors.danger.main }]}>
              {underAge ? Q('dob_under18') : error}
            </Text>
          ) : null}
          <CashAppButton
            title={i18n.t('auto.screens__Auth__RegistrationAgeInputScreen.s5')}
            variant="primary"
            size="lg"
            onPress={handleNext}
            disabled={!canContinue}
          />
        </View>
      }
    >
      {/* day · month · year — laid out physically so the order reads the same in every language */}
      <View style={styles.wheels}>
        <View style={styles.wheel}>
          <Text style={[styles.wheelLabel, { color: tokens.colors.text.secondary }]}>{Q('dob_day')}</Text>
          <WheelPicker key={`d${dayCount}`} values={Array.from({ length: dayCount }, (_, i) => i + 1)} value={safeDay} onChange={pick(setDay)} />
        </View>
        <View style={styles.wheel}>
          <Text style={[styles.wheelLabel, { color: tokens.colors.text.secondary }]}>{Q('dob_month')}</Text>
          <WheelPicker values={MONTHS} value={month} onChange={pick(setMonth)} />
        </View>
        <View style={[styles.wheel, styles.wheelYear]}>
          <Text style={[styles.wheelLabel, { color: tokens.colors.text.secondary }]}>{Q('dob_year')}</Text>
          <WheelPicker values={YEARS} value={year} onChange={pick(setYear)} />
        </View>
      </View>
      <View style={{ flex: 1 }} />
    </CashAppScreen>
  );
};

const styles = StyleSheet.create({
  wheels: {
    direction: 'ltr',
    flexDirection: 'row',
    gap: 8,
    paddingTop: 12,
  },
  wheel: { flex: 1, alignItems: 'stretch' },
  wheelYear: { flex: 1.4 },
  wheelLabel: { textAlign: 'center', fontSize: 13, fontWeight: '600', marginBottom: 6 },
  errorText: {
    textAlign: 'center',
    marginBottom: 12,
    writingDirection: TEXT_DIR,
  },
});

export default RegistrationAgeInputScreen;
