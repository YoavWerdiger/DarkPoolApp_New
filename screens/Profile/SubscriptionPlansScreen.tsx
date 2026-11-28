import { APP_TYPE } from '../../components/ui/appType';
import { TEXT_DIR } from '../../lib/i18n/language';
import i18n from '../../lib/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import PlanPicker, { getSelectablePlans, monthlyEquivalent } from '../../components/subscription/PlanPicker';
import MembershipCard from '../../components/subscription/MembershipCard';
import { useStorePrices } from '../../hooks/useStorePrices';
import { appLocale } from '../../lib/i18n/locale';
import { isSubscriptionCheckoutEnabled } from '../../services/paymentService';
import { useSubscription } from '../../hooks/useSubscription';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { legacyAlert } from '../../utils/appDialog';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { IAP_ENABLED } from '../../lib/iapProducts';
import { purchasePlan, restorePurchases } from '../../services/iapService';
import { useAuth } from '../../context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { recordPositiveMoment } from '../../utils/storeReview';

function resolveCurrentPlanId(
  planId: string | null,
  planName: string | null,
  isPremium: boolean,
): string {
  const paidIds = getSelectablePlans('upgrade').map((p) => p.id);
  if (planId && (planId === 'free' || paidIds.includes(planId))) return planId;
  if (planName) {
    const all = getSelectablePlans('registration');
    const byName = all.find(
      (p) => p.name === planName || planName.includes(p.name) || p.name.includes(planName),
    );
    if (byName) return byName.id;
  }
  return isPremium ? 'monthly' : 'free';
}

export default function SubscriptionPlansScreen({ navigation }: any) {
  const tokens = useDesignTokens();
  const { planId, planName, isPremium, isLoading: subLoading } = useSubscription();
  const checkoutReady = isSubscriptionCheckoutEnabled();

  const currentPlanId = useMemo(
    () => resolveCurrentPlanId(planId, planName, isPremium),
    [planId, planName, isPremium],
  );

  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [purchasing, setPurchasing] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    currentPlanId === 'free' ? null : currentPlanId,
  );

  useEffect(() => {
    if (subLoading) return;
    setSelectedPlanId(currentPlanId === 'free' ? null : currentPlanId);
  }, [subLoading, currentPlanId]);

  const handleContinue = () => {
    if (!selectedPlanId || selectedPlanId === 'free') return;
    if (selectedPlanId === currentPlanId) return;
    if (!checkoutReady) {
      legacyAlert(
        i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s1'),
        i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s2'),
        [{ text: i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s3') }],
      );
      return;
    }
    // Mobile: the Apple / Google sheet opens right here, over the plans — no checkout page in between
    if (IAP_ENABLED) {
      void buyInStore(selectedPlanId);
      return;
    }
    navigation.navigate('CreditCardCheckout', {
      planId: selectedPlanId,
      fromRegistration: false,
    });
  };

  const buyInStore = async (id: string) => {
    if (purchasing || !user?.id) return;
    setPurchasing(true);
    try {
      const outcome = await purchasePlan(id, user.id);
      if (outcome.kind === 'success') {
        void HapticFeedback.success();
        void queryClient.invalidateQueries({ queryKey: appQueryKeys.userSubscription(user.id) });
        void recordPositiveMoment();
        const plan = getSelectablePlans('upgrade').find((p) => p.id === id);
        navigation.replace('SubscriptionWelcome', { planId: id, planName: plan?.name });
      } else if (outcome.kind === 'pending') {
        legacyAlert('התשלום ממתין לאישור', 'המנוי ייפתח אוטומטית ברגע שהחנות תאשר את התשלום.');
      } else if (outcome.kind === 'error') {
        void HapticFeedback.error();
        legacyAlert('הרכישה לא הושלמה', outcome.message);
      }
      // cancelled: the user closed the store sheet — stay on the plans
    } finally {
      setPurchasing(false);
    }
  };

  const storePrices = useStorePrices();
  const plans = useMemo(() => getSelectablePlans('upgrade'), []);
  const previewPlan =
    plans.find((p) => p.id === selectedPlanId) ?? plans.find((p) => p.popular) ?? plans[0] ?? null;
  const previewMeta = (() => {
    if (!previewPlan) return null;
    if (previewPlan.period === 'monthly') return i18n.t('auto.screens__Profile__SubscriptionPlansScreen.monthlyMeta');
    const save = previewPlan.description.match(/(\d+)%/)?.[1];
    return [
      i18n.t('auto.screens__Profile__SubscriptionPlansScreen.perMonth', {
        v0: monthlyEquivalent(previewPlan.price, previewPlan.period).toLocaleString(appLocale()),
      }),
      save ? i18n.t('auto.screens__Profile__SubscriptionPlansScreen.save', { v0: save }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  })();

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: tokens.colors.background.primary }]}
      edges={['top', 'bottom']}
    >
      <ChatSubScreenHeader
        title={i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s4')}
        onBack={() => {
          void HapticFeedback.impactLight();
          navigation.goBack();
        }}
      />

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* The card you'll carry — updates as you switch period */}
        {previewPlan ? (
          <View style={styles.preview}>
            <MembershipCard
              premium
              tier="Premium"
              line={`${previewPlan.name} · ${storePrices[previewPlan.id]?.displayPrice ?? `₪${previewPlan.price.toLocaleString(appLocale())}`}`}
              meta={previewMeta}
              status={previewPlan.id === currentPlanId ? { label: i18n.t('auto.screens__Profile__SubscriptionPlansScreen.yours'), color: '#3DDC84' } : null}
              contentKey={previewPlan.id}
            />
          </View>
        ) : null}
        <PlanPicker
          showPrice={false}
          mode="upgrade"
          selectedPlanId={selectedPlanId}
          currentPlanId={currentPlanId === 'free' ? undefined : currentPlanId}
          onSelect={setSelectedPlanId}
          onContinue={handleContinue}
          loading={purchasing}
          // Through the store there's no payment form — the button subscribes
          continueLabel={IAP_ENABLED && selectedPlanId && selectedPlanId !== 'free' && selectedPlanId !== currentPlanId ? 'הצטרפות ל-Premium' : undefined}
          intro={
            planName
              ? i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s5', { v0: planName })
              : i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s6')
          }
          banner={
            checkoutReady
              ? null
              : i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s7')
          }
        />
        {/* Fine print and secondary actions — small, centred, one block under the button */}
        <View style={styles.footer}>
          {IAP_ENABLED ? (
            <Text style={[styles.terms, { color: tokens.colors.text.tertiary }]}>
              מתחדש אוטומטית באותו מחיר עד שמבטלים, לפחות 24 שעות לפני החידוש. החיוב והביטול דרך{' '}
              {Platform.OS === 'ios' ? 'Apple ID' : 'Google Play'}.
            </Text>
          ) : null}
          <View style={styles.links}>
            {IAP_ENABLED ? (
              <>
                <Text
                  style={[styles.linkText, { color: tokens.colors.text.secondary }]}
                  onPress={() => {
                    void HapticFeedback.impactLight();
                    void restorePurchases().then(({ restored, error }) => {
                      if (error) legacyAlert('שחזור רכישות', error);
                      else if (restored > 0) legacyAlert('שחזור רכישות', 'הרכישות שוחזרו והמנוי פעיל.');
                      else legacyAlert('שחזור רכישות', 'לא נמצאו רכישות פעילות בחשבון החנות.');
                    });
                  }}
                >
                  שחזור רכישות
                </Text>
                <Text style={[styles.sep, { color: tokens.colors.text.tertiary }]}>·</Text>
              </>
            ) : null}
            <Text
              style={[styles.linkText, { color: tokens.colors.text.secondary }]}
              onPress={() => {
                void HapticFeedback.impactLight();
                navigation.navigate('Billing');
              }}
            >
              {i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s8')}
            </Text>
          </View>
          {IAP_ENABLED ? (
            <View style={styles.links}>
              <Text style={[styles.linkText, styles.small, { color: tokens.colors.text.tertiary }]} onPress={() => void Linking.openURL('https://darkpool.site/terms')}>
                תנאי שימוש
              </Text>
              <Text style={[styles.sep, { color: tokens.colors.text.tertiary }]}>·</Text>
              <Text style={[styles.linkText, styles.small, { color: tokens.colors.text.tertiary }]} onPress={() => void Linking.openURL('https://darkpool.site/privacy')}>
                מדיניות פרטיות
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1 },
  bodyContent: {
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
    paddingTop: APP_LAYOUT.sectionHeaderToContent,
    paddingBottom: 28,
    flexGrow: 1,
  },
  preview: { marginBottom: APP_LAYOUT.componentGap + 4 },
  footer: { marginTop: 16, gap: 12, alignItems: 'center' },
  terms: { ...APP_TYPE.footnote, textAlign: 'center', writingDirection: TEXT_DIR },
  links: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  linkText: { ...APP_TYPE.cardBody, fontWeight: '500', textDecorationLine: 'underline', paddingVertical: 4 },
  small: { ...APP_TYPE.footnote },
  sep: { ...APP_TYPE.cardBody },
});