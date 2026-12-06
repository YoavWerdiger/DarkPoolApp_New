import i18n from '../../lib/i18n';
import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Animated, Easing, BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { EmptyState } from '../../components/ui/EmptyState';
import OnboardingLayout from '../../components/onboarding/OnboardingLayout';
import OnboardingButton from '../../components/onboarding/OnboardingButton';
import { SUBSCRIPTION_PLANS } from '../../services/paymentService';
import { useAuth } from '../../context/AuthContext';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { rootNavigationRef } from '../../navigation/rootNavigationRef';

type PlanKey = keyof typeof SUBSCRIPTION_PLANS;

interface SubscriptionWelcomeScreenProps {
  navigation: any;
  route: {
    params?: {
      planId?: string;
      planName?: string;
    };
  };
}

function resolvePlanName(planId?: string, planName?: string): string {
  if (planName?.trim()) return planName.trim();
  if (planId && planId in SUBSCRIPTION_PLANS) {
    return SUBSCRIPTION_PLANS[planId as PlanKey].name;
  }
  return i18n.t('auto.screens__Profile__SubscriptionWelcomeScreen.s1');
}

/**
 * מסך חגיגי אחרי תשלום/שדרוג מוצלח — בסגנון "הכל מוכן!" מההרשמה.
 * CTA יחיד → לאפליקציה (הקהילה), בלי חזרה ל-PlanPicker / תשלום. פרטי המנוי נשארים בפרופיל.
 */
export default function SubscriptionWelcomeScreen({
  navigation,
  route,
}: SubscriptionWelcomeScreenProps) {
  const queryClient = useQueryClient();
  const tokens = useDesignTokens();
  const { user } = useAuth();
  const planId = route.params?.planId;
  const planName = resolvePlanName(planId, route.params?.planName);

  const badgeScale = useRef(new Animated.Value(0.94)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    void HapticFeedback.success();
    if (user?.id) {
      void queryClient.invalidateQueries({
        queryKey: appQueryKeys.userSubscription(user.id),
      });
    }
  }, [queryClient, user?.id]);

  useEffect(() => {
    Animated.parallel([
      Animated.spring(badgeScale, {
        toValue: 1,
        damping: 10,
        stiffness: 150,
        mass: 0.5,
        useNativeDriver: true,
      }),
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [badgeScale, contentOpacity]);

  const goToApp = useCallback(() => {
    void HapticFeedback.medium();
    if (rootNavigationRef.isReady()) {
      (rootNavigationRef.navigate as (n: string, p?: object) => void)('Main', { screen: 'Chat' });
      return;
    }
    navigation.reset({ index: 0, routes: [{ name: 'ProfileMain' }] });
  }, [navigation]);

  // חסימת back ל-Plans/Checkout — רק דרך ה-CTA
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goToApp();
        return true;
      });
      return () => sub.remove();
    }, [goToApp])
  );

  return (
    <OnboardingLayout
      currentStep={1}
      totalSteps={1}
      showProgress={false}
      showClose={false}
      showBack={false}
      footer={
        <OnboardingButton title={i18n.t('auto.screens__Profile__SubscriptionWelcomeScreen.s2')} onPress={goToApp} />
      }
    >
      {/* אותו מבנה כמו מצבי הריק באפליקציה (EmptyState): עיגול 96 עם אייקון, כותרת והסבר ממורכזים */}
      <Animated.View style={[styles.centered, { opacity: contentOpacity, transform: [{ scale: badgeScale }] }]}>
        <EmptyState
          icon="checkmark"
          iconColor={tokens.colors.primary.main}
          title={i18n.t('auto.screens__Profile__SubscriptionWelcomeScreen.s3')}
          subtitle={i18n.t('auto.screens__Profile__SubscriptionWelcomeScreen.s4', { v0: planName })}
        />
      </Animated.View>
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
