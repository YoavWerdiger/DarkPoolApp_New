import i18n from '../../lib/i18n';
import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { useRegistration } from '../../context/RegistrationContext';
import CashAppScreen from '../../components/ui/CashAppScreen';
import CashAppButton from '../../components/ui/CashAppButton';
import { SUBSCRIPTION_PLANS } from '../../services/paymentService';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import PlanPicker, { getSelectablePlans } from '../../components/subscription/PlanPicker';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { IAP_ENABLED } from '../../lib/iapProducts';
import { purchasePlan } from '../../services/iapService';
import { useAuth } from '../../context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { legacyAlert } from '../../utils/appDialog';
import { ONBOARDING_STEPS, ONBOARDING_TOTAL_STEPS } from '../../constants/onboardingFlow';
import {
  safeRegistrationBack,
  useRegistrationExitOptional,
} from '../../hooks/useExitRegistration';

const RegistrationTrackScreen = ({ navigation }: { navigation: any }) => {
  const { data, setData } = useRegistration();
  const exitRegistration = useRegistrationExitOptional();
  const plans = getSelectablePlans('registration');
  // נפתח תמיד על פרימיום (המסלול הפופולרי / הראשון), אלא אם כבר נבחר מסלול בתשלום
  const defaultPremium =
    plans.find((p) => p.id !== 'free' && p.popular)?.id ?? plans.find((p) => p.id !== 'free')?.id ?? null;
  const initial =
    data.accountType && data.accountType !== 'free' && plans.some((p) => p.id === data.accountType)
      ? data.accountType
      : defaultPremium;
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(initial);
  const [purchasing, setPurchasing] = useState(false);
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const handleContinue = () => {
    if (!selectedPlanId) return;
    const plan = plans.find((p) => p.id === selectedPlanId);
    if (!plan) return;

    // trackId נשמר ל-DB כשדה legacy; התצוגה משתמשת ב-trackName / accountType
    if (selectedPlanId === 'free') {
      setData({
        ...data,
        trackId: data.trackId || '1',
        trackName: plan.name,
        trackPrice: 0,
        accountType: 'free',
      });
      navigation.navigate('RegistrationSummary');
      return;
    }

    setData({
      ...data,
      trackId: data.trackId || '1',
      trackName: plan.name,
      trackPrice: plan.price,
      accountType: selectedPlanId,
    });
    // Mobile: the Apple / Google sheet opens right here over the plans, when the account already exists
    const accountId = data.pendingAuthUserId || data.googleUserId || user?.id || null;
    if (IAP_ENABLED && accountId) {
      void buyInStore(selectedPlanId, accountId);
      return;
    }
    navigation.navigate('CreditCardCheckout', {
      planId: selectedPlanId,
      trackName: plan.name,
      trackPrice: plan.price,
      fromRegistration: true,
    });
  };

  /** A clear free path (App Store: a paid plan can't be the only way through) */
  const continueFree = () => {
    void HapticFeedback.selection();
    setData({
      ...data,
      trackId: data.trackId || '1',
      trackName: SUBSCRIPTION_PLANS.free.name,
      trackPrice: 0,
      accountType: 'free',
    });
    navigation.navigate('RegistrationSummary');
  };

  const buyInStore = async (planId: string, accountId: string) => {
    if (purchasing) return;
    setPurchasing(true);
    try {
      const outcome = await purchasePlan(planId, accountId);
      if (outcome.kind === 'success') {
        void HapticFeedback.success();
        void queryClient.invalidateQueries({ queryKey: appQueryKeys.userSubscription(accountId) });
        setData((prev) => ({ ...prev, accountType: planId }));
        navigation.navigate('RegistrationSummary');
      } else if (outcome.kind === 'pending') {
        legacyAlert('התשלום ממתין לאישור', 'המנוי ייפתח אוטומטית ברגע שהחנות תאשר את התשלום.');
      } else if (outcome.kind === 'error') {
        void HapticFeedback.error();
        legacyAlert('הרכישה לא הושלמה', outcome.message);
      }
    } finally {
      setPurchasing(false);
    }
  };

  return (
    <CashAppScreen
      title={i18n.t('auto.screens__Auth__RegistrationTrackScreen.s1')}
      subtitle={i18n.t('auto.screens__Auth__RegistrationTrackScreen.s2')}
      currentStep={ONBOARDING_STEPS.track}
      totalSteps={ONBOARDING_TOTAL_STEPS}
      progressVariant="dots"
      showBack
      onBack={() => {
        void HapticFeedback.impactLight();
        safeRegistrationBack(navigation, {
          exit: exitRegistration,
          fallbackRoute: 'RegistrationPortfolio',
        });
      }}
      footer={
        <CashAppButton
          title={i18n.t('auto.screens__Auth__RegistrationTrackScreen.free')}
          variant="ghost"
          size="lg"
          onPress={continueFree}
          disabled={purchasing}
        />
      }
    >
      {/* ה-ScrollView ברוחב המסך המלא (ריפוד בפנים) — כדי שקרוסלת המסלולים תגיע לקצוות ולא תיחתך */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={{ marginHorizontal: -APP_LAYOUT.screenPaddingHorizontal }}
        contentContainerStyle={{ paddingBottom: 20, paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal }}
      >
        <PlanPicker
          mode="registration"
          selectedPlanId={selectedPlanId}
          onSelect={setSelectedPlanId}
          onContinue={handleContinue}
          loading={purchasing}
        />
      </ScrollView>
    </CashAppScreen>
  );
};

export default RegistrationTrackScreen;
