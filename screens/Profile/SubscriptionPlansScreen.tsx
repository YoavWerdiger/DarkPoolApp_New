import { APP_TYPE } from '../../components/ui/appType';
import { TEXT_DIR } from '../../lib/i18n/language';
import i18n from '../../lib/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { getSelectablePlans } from '../../components/subscription/PlanPicker';
import PlanRows, { periodUnit, usePricedPlans } from '../../components/subscription/PlanRows';
import UIButton from '../../components/ui/UIButton';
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
  // Opens on the annual plan — the lowest monthly price; a subscriber sees their own plan
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    currentPlanId === 'free' ? 'yearly' : currentPlanId,
  );

  useEffect(() => {
    if (subLoading) return;
    setSelectedPlanId(currentPlanId === 'free' ? 'yearly' : currentPlanId);
  }, [subLoading, currentPlanId]);

  const plans = usePricedPlans();
  const selected = plans.find((p) => p.id === selectedPlanId) ?? null;
  const onCurrent = !!selected && selected.id === currentPlanId;
  const R = (k: string, v?: Record<string, unknown>) => i18n.t(`auto.components__subscription__PlanRows.${k}`, v);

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
        <View style={styles.hero}>
          <Text style={[styles.heroTitle, { color: tokens.colors.text.primary }]}>{R('title')}</Text>
          <Text style={[styles.heroSub, { color: tokens.colors.text.secondary }]}>{R('sub')}</Text>
        </View>
        {checkoutReady ? null : (
          <Text style={[styles.banner, { color: tokens.colors.warning.main, backgroundColor: tokens.colors.background.tertiary }]}>
            {i18n.t('auto.screens__Profile__SubscriptionPlansScreen.s7')}
          </Text>
        )}
        <PlanRows
          plans={plans}
          selectedPlanId={selectedPlanId}
          currentPlanId={currentPlanId === 'free' ? undefined : currentPlanId}
          onSelect={setSelectedPlanId}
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

      {/* The decision stays in reach: what you'll be charged, and the button */}
      <View style={[styles.ctaBar, { borderTopColor: tokens.colors.border.divider, backgroundColor: tokens.colors.background.primary }]}>
        {selected ? (
          <Text style={[styles.chargeLine, { color: tokens.colors.text.secondary }]}>
            {onCurrent ? R('current') : R('charge', { v0: selected.billed, v1: periodUnit(selected.period) })}
          </Text>
        ) : null}
        <UIButton
          title={R('join')}
          variant="primary"
          size="lg"
          fullWidth
          disabled={!selected || onCurrent}
          loading={purchasing}
          onPress={handleContinue}
        />
      </View>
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
  footer: { marginTop: 28, gap: 12, alignItems: 'center' },
  hero: { alignItems: 'center', marginBottom: 22, gap: 6 },
  heroTitle: { fontSize: 26, lineHeight: 32, fontWeight: '800', textAlign: 'center', writingDirection: TEXT_DIR },
  heroSub: { ...APP_TYPE.cardBody, textAlign: 'center', writingDirection: TEXT_DIR, maxWidth: 320 },
  banner: { ...APP_TYPE.footnote, fontWeight: '700', borderRadius: 12, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, textAlign: 'center' },
  ctaBar: { paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal, paddingTop: 12, paddingBottom: 8, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  chargeLine: { ...APP_TYPE.footnote, textAlign: 'center', writingDirection: TEXT_DIR, fontVariant: ['tabular-nums'] },
  terms: { ...APP_TYPE.footnote, textAlign: 'center', writingDirection: TEXT_DIR },
  links: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  linkText: { ...APP_TYPE.cardBody, fontWeight: '500', textDecorationLine: 'underline', paddingVertical: 4 },
  small: { ...APP_TYPE.footnote },
  sep: { ...APP_TYPE.cardBody },
});