import i18n from '../../lib/i18n';
import React, { useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import UICard from '../../components/ui/UICard';
import { appFlowSubtitleStyle, appFlowTitleCompactStyle } from '../../components/ui/appType';
import { UI_CARD_RADIUS } from '../../components/ui/appLayout';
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

  const badgeScale = useRef(new Animated.Value(0.82)).current;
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
      <View style={styles.centered}>
        <Animated.View
          style={[
            styles.halo,
            {
              backgroundColor: tokens.colors.background.tertiary,
              transform: [{ scale: badgeScale }],
            },
          ]}
        >
          <View style={[styles.ring, { backgroundColor: tokens.colors.background.navChrome }]}>
            <UICard
              variant="soft"
              padding="none"
              style={[styles.badge, { backgroundColor: tokens.colors.background.cardSolid }]}
              contentContainerStyle={styles.badgeContent}
            >
              <Ionicons
                name="checkmark"
                size={52}
                color={tokens.colors.primary.main}
              />
            </UICard>
          </View>
        </Animated.View>

        <Animated.View style={{ opacity: contentOpacity }}>
          <Text style={[styles.title, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Profile__SubscriptionWelcomeScreen.s3', { v0: planName })}</Text>
          <Text style={[styles.subtitle, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.screens__Profile__SubscriptionWelcomeScreen.s4')}</Text>
        </Animated.View>
      </View>
    </OnboardingLayout>
  );
}

const BADGE_SIZE = 96;
const RING_SIZE = 124;
const HALO_SIZE = 156;

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: UI_CARD_RADIUS,
  },
  badgeContent: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...appFlowTitleCompactStyle,
    textAlign: 'center',
    marginBottom: 12,
    paddingHorizontal: 16,
  },
  subtitle: {
    ...appFlowSubtitleStyle,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
});
