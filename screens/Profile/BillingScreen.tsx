import { APP_TYPE } from '../../components/ui/appType';
import UIButton from '../../components/ui/UIButton';
import { TEXT_DIR } from '../../lib/i18n/language';
import i18n from '../../lib/i18n';
import { appLocale } from '../../lib/i18n/locale';
import { legacyAlert, showAppConfirm } from '../../utils/appDialog';
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Pressable,
  StyleSheet,
} from 'react-native';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeftRight,
  BadgeCheck,
  Calendar,
  CreditCard,
  ExternalLink,
  Gem,
  Receipt,
  RefreshCw,
  RotateCcw,
  XCircle,
  type LucideIcon,
} from '../../components/ui/icons';
import { PREMIUM_GOLD } from '../../components/ui/designTokensStatic';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft } from '../../lib/i18n/dirIcons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { useAuth } from '../../context/AuthContext';
import { useSubscription } from '../../hooks/useSubscription';
import {
  paymentService,
  isSubscriptionCheckoutEnabled,
  type PaymentHistoryItem,
} from '../../services/paymentService';
import { HapticFeedback } from '../../utils/hapticFeedback';
import {
  SettingsGlassCard,
  SettingsSectionTitle,
} from '../../components/profile/ProfileSettingsUI';
import {
  settingsBodyType,
  settingsHebrewText,
  settingsMetaType,
  settingsRowSubtitleStyle,
  settingsRowType,
} from '../../components/profile/settingsType';
import { cardcomDocumentTypeLabelHe } from '../../utils/cardcomDocumentLabels';
import {
  formatBillingDateHe,
  formatPaymentMethodLabel,
  formatPlanPriceHe,
  isInactiveSubscriptionStatus,
  isPaidSubscriptionActive,
  resolveNextBilling,
  subscriptionStatusLabelHe,
  type NextBillingInfo,
} from '../../utils/billingDisplay';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import { IAP_ENABLED } from '../../lib/iapProducts';
import { openStoreSubscriptionSettings, restorePurchases } from '../../services/iapService';
import { supabase as supabaseClient } from '../../services/supabase';

export default function BillingScreen({ navigation }: any) {
  const refreshRing = useRefreshRing();
  const tokens = useDesignTokens();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const {
    planName,
    planId,
    isPremium,
    isLoading: subLoading,
    status,
    expiresAt,
    autoRenew,
    cardLast4,
    cardBrand,
    hasPaymentToken,
    planPrice,
    planPeriod,
    refetch: refetchSub,
  } = useSubscription();

  const checkoutReady = isSubscriptionCheckoutEnabled();
  const userId = user?.id;

  const historyQuery = useQuery({
    queryKey: appQueryKeys.userPaymentHistory(userId ?? 'anon'),
    queryFn: () => paymentService.getPaymentHistory(userId as string),
    enabled: !!userId,
    staleTime: 60 * 1000,
  });

  const history = historyQuery.data ?? [];

  // Apple / Google subscriptions — billed by the store, so they never appear in the CardCom history
  const storeQuery = useQuery({
    queryKey: ['iapPurchases', userId ?? 'anon'],
    queryFn: async () => {
      const { data } = await supabaseClient
        .from('iap_purchases')
        .select('id, platform, plan_id, status, kind, created_at')
        .eq('kind', 'subscription')
        .order('created_at', { ascending: false });
      return (data ?? []) as Array<{ id: number; platform: 'ios' | 'android'; plan_id: string; status: string; created_at: string }>;
    },
    enabled: !!userId && IAP_ENABLED,
    staleTime: 60 * 1000,
  });
  const storePurchases = storeQuery.data ?? [];
  const activeStore = storePurchases.find((p) => p.status === 'active' || p.status === 'grace') ?? null;
  const storeName = (platform: 'ios' | 'android') => (platform === 'ios' ? 'App Store' : 'Google Play');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const isPaidActive = isPaidSubscriptionActive({ planId, status, isPremium });
  const isInactivePaid =
    Boolean(planId && planId !== 'free') && isInactiveSubscriptionStatus(status);
  const showSubscriptionCard = isPaidActive || isInactivePaid;

  const statusLabel = subscriptionStatusLabelHe(status, isPaidActive);
  const priceLabel = formatPlanPriceHe(planPrice, planPeriod);
  const nextBilling = resolveNextBilling({
    expiresAt,
    autoRenew,
    isPaidActive,
    status,
  });
  const paymentMethodLabel = activeStore
    ? storeName(activeStore.platform)
    : formatPaymentMethodLabel({
        last4: cardLast4,
        brand: cardBrand,
        hasToken: hasPaymentToken,
      });

  const planValue = planTrackLabel(planId, planName, showSubscriptionCard);
  const goToPlans = () => {
    void HapticFeedback.medium();
    navigation.navigate('SubscriptionPlans');
  };
  const planActionLabel = isPaidActive
    ? i18n.t('auto.screens__Profile__BillingScreen.s1')
    : isInactivePaid
      ? i18n.t('auto.screens__Profile__BillingScreen.s2')
      : i18n.t('auto.screens__Profile__BillingScreen.s3');
  const planNote = !showSubscriptionCard
    ? i18n.t('auto.screens__Profile__BillingScreen.s4')
    : isInactivePaid && checkoutReady
      ? i18n.t('auto.screens__Profile__BillingScreen.s5')
      : null;

  const onRefresh = useCallback(async () => {
    if (!userId) return;
    setRefreshing(true);
    try {
      refetchSub();
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: appQueryKeys.userPaymentHistory(userId),
        }),
        queryClient.invalidateQueries({ queryKey: ['iapPurchases', userId] }),
        queryClient.invalidateQueries({
          queryKey: appQueryKeys.userSubscription(userId),
        }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [userId, refetchSub, queryClient]);

  const openInvoice = async (tx: PaymentHistoryItem) => {
    void HapticFeedback.impactLight();
    const existing = (tx.document_url || tx.cardcom_document_url || '').trim();
    const docType = tx.document_type || tx.cardcom_document_type;
    const docNumber = tx.document_number ?? tx.cardcom_document_number;
    const typeLabel = cardcomDocumentTypeLabelHe(docType);

    const goPreview = (url: string) => {
      navigation.navigate('InvoiceDocumentPreview', {
        url,
        documentType: docType,
        documentNumber: docNumber,
        title: typeLabel || i18n.t('auto.screens__Profile__BillingScreen.s6'),
      });
    };

    if (existing.startsWith('http')) {
      goPreview(existing);
      return;
    }

    if (docNumber == null) {
      legacyAlert(
        i18n.t('auto.screens__Profile__BillingScreen.s7'),
        i18n.t('auto.screens__Profile__BillingScreen.s8'),
      );
      return;
    }

    setOpeningId(tx.id);
    try {
      const result = await paymentService.resolveInvoiceDocumentUrl(tx.id);
      if (result.url) {
        queryClient.setQueryData<PaymentHistoryItem[]>(
          appQueryKeys.userPaymentHistory(userId ?? 'anon'),
          (prev) =>
            (prev ?? []).map((row) =>
              row.id === tx.id
                ? {
                    ...row,
                    document_url: result.url,
                    cardcom_document_url: result.url,
                  }
                : row,
            ),
        );
        goPreview(result.url);
        return;
      }
      legacyAlert(
        i18n.t('auto.screens__Profile__BillingScreen.s9'),
        i18n.t('auto.screens__Profile__BillingScreen.s10', { v0: docNumber, v1: typeLabel ? ` (${typeLabel})` : '', v2: result.error ||
          'קישור להורדה אינו זמין כרגע. אם צוין אימייל בתשלום — בדקו את תיבת הדואר, או פנו לתמיכה עם מספר המסמך.' }),
      );
    } finally {
      setOpeningId(null);
    }
  };

  const onCancelSubscription = async () => {
    void HapticFeedback.selection();
    // מנוי שנקנה דרך Apple / Google מבוטל רק בחנות
    if (IAP_ENABLED) {
      const { data: storeSub } = await supabaseClient
        .from('iap_purchases')
        .select('id')
        .eq('kind', 'subscription')
        .in('status', ['active', 'grace'])
        .limit(1);
      if (storeSub && storeSub.length > 0) {
        await openStoreSubscriptionSettings();
        return;
      }
    }
    const ok = await showAppConfirm(
      i18n.t('auto.screens__Profile__BillingScreen.s11'),
      i18n.t('auto.screens__Profile__BillingScreen.s12'),
      {
        confirmText: i18n.t('auto.screens__Profile__BillingScreen.s13'),
        cancelText: i18n.t('auto.screens__Profile__BillingScreen.s14'),
        destructive: true,
      },
    );
    if (!ok) return;

    setCancelling(true);
    try {
      const success = await paymentService.cancelSubscription();
      if (!success) {
        legacyAlert(i18n.t('auto.screens__Profile__BillingScreen.s15'), i18n.t('auto.screens__Profile__BillingScreen.s16'));
        return;
      }
      await onRefresh();
      legacyAlert(i18n.t('auto.screens__Profile__BillingScreen.s17'), i18n.t('auto.screens__Profile__BillingScreen.s18'));
    } finally {
      setCancelling(false);
    }
  };

  const detailRows = buildDetailRows({
    showSubscriptionCard,
    statusLabel,
    priceLabel,
    planId,
    isPaidActive,
    autoRenew,
    nextBilling,
    expiresAt,
    isInactivePaid,
    paymentMethodLabel,
    warningColor: tokens.colors.warning.main,
    dangerColor: tokens.colors.text.danger,
    onCancel: () => void onCancelSubscription(),
    cancelling,
  });

  // One sentence under the plan: when it renews (or ends), and who bills it
  const expiryLabel = formatBillingDateHe(expiresAt);
  const heroLine = isPaidActive && expiryLabel
    ? [
        autoRenew
          ? i18n.t('auto.screens__Profile__BillingScreen.renewsOn', { date: expiryLabel })
          : i18n.t('auto.screens__Profile__BillingScreen.endsOn', { date: expiryLabel }),
        activeStore ? storeName(activeStore.platform) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  const [restoring, setRestoring] = useState(false);
  const onRestore = async () => {
    void HapticFeedback.selection();
    setRestoring(true);
    try {
      const { restored, error } = await restorePurchases();
      await onRefresh();
      legacyAlert(
        i18n.t('auto.screens__Profile__BillingScreen.restore'),
        error ?? (restored > 0 ? i18n.t('auto.screens__Profile__BillingScreen.restoreOk') : i18n.t('auto.screens__Profile__BillingScreen.restoreNone')),
      );
    } finally {
      setRestoring(false);
    }
  };

  const actionRows: DetailRow[] = [
    ...(isPaidActive
      ? [{ key: 'plan', icon: ArrowLeftRight, label: planActionLabel, onPress: goToPlans }]
      : []),
    ...(isPaidActive && activeStore
      ? [{
          key: 'store',
          icon: ExternalLink,
          label: i18n.t('auto.screens__Profile__BillingScreen.manageStore', { store: storeName(activeStore.platform) }),
          onPress: () => void openStoreSubscriptionSettings(),
        }]
      : []),
    ...(IAP_ENABLED
      ? [{ key: 'restore', icon: RotateCcw, label: i18n.t('auto.screens__Profile__BillingScreen.restore'), onPress: () => void onRestore(), busy: restoring }]
      : []),
    ...(isPaidActive && !activeStore
      ? [{
          key: 'cancel',
          icon: XCircle,
          label: i18n.t('auto.screens__Profile__BillingScreen.s11'),
          labelColor: tokens.colors.text.danger,
          onPress: () => void onCancelSubscription(),
          busy: cancelling,
        }]
      : []),
  ];

  if (subLoading || (historyQuery.isLoading && !historyQuery.data)) {
    return (
      <SafeAreaView
        style={[styles.root, { backgroundColor: tokens.colors.background.primary }]}
        edges={['top', 'bottom']}
      >
        <ChatSubScreenHeader
          title={i18n.t('auto.screens__Profile__BillingScreen.s19')}
          onBack={() => {
            void HapticFeedback.impactLight();
            navigation.goBack();
          }}
        />
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={tokens.colors.primary.main} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: tokens.colors.background.primary }]}
      edges={['top', 'bottom']}
    >
      <ChatSubScreenHeader
        title={i18n.t('auto.screens__Profile__BillingScreen.s19')}
        onBack={() => {
          void HapticFeedback.impactLight();
          navigation.goBack();
        }}
      />
      <ScrollView onScroll={refreshRing.onScroll} onLayout={refreshRing.onLayout} scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl hideNative
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={tokens.colors.primary.main}
          />
        }
      >
        {!checkoutReady ? (
          <Text style={[styles.banner, { color: tokens.colors.warning.main }]}>{i18n.t('auto.screens__Profile__BillingScreen.s21')}</Text>
        ) : null}

        {/* 1 — The membership card: the one rich object on the screen. Dark in both themes, like a real card. */}
        <LinearGradient
          colors={showSubscriptionCard ? ['#1D2320', '#0C0E0D'] : ['#22262A', '#121417']}
          start={{ x: 1, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.card, { borderColor: showSubscriptionCard ? `${PREMIUM_GOLD}55` : 'rgba(255,255,255,0.10)' }]}
        >
          <View style={styles.cardTop}>
            <View style={styles.cardStatus}>
              <View
                style={[
                  styles.cardDot,
                  { backgroundColor: isPaidActive ? '#3DDC84' : isInactivePaid ? tokens.colors.warning.main : 'rgba(255,255,255,0.45)' },
                ]}
              />
              <Text style={styles.cardStatusText}>
                {showSubscriptionCard ? statusLabel : i18n.t('auto.screens__Profile__BillingScreen.free')}
              </Text>
            </View>
            <View style={styles.cardBrand}>
              <Text style={styles.cardBrandText}>DarkPool</Text>
              <Gem size={18} color={showSubscriptionCard ? PREMIUM_GOLD : 'rgba(255,255,255,0.6)'} strokeWidth={1.75} />
            </View>
          </View>

          <View style={styles.cardBody}>
            <Text style={[styles.cardTier, { color: showSubscriptionCard ? PREMIUM_GOLD : '#FFFFFF' }]} numberOfLines={1}>
              {showSubscriptionCard ? i18n.t('auto.screens__Profile__BillingScreen.premium') : planValue}
            </Text>
            {showSubscriptionCard ? (
              <Text style={styles.cardPrice} numberOfLines={1}>
                {[planValue, priceLabel].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            {heroLine ? <Text style={styles.cardMeta} numberOfLines={2}>{heroLine}</Text> : null}
          </View>
        </LinearGradient>

        {planNote ? (
          <Text style={[styles.heroNote, { color: tokens.colors.text.secondary }]}>{planNote}</Text>
        ) : null}
        {!isPaidActive ? (
          <UIButton title={planActionLabel} variant="primary" size="lg" fullWidth onPress={goToPlans} style={styles.heroCta} />
        ) : null}

        {/* 2 — The facts, one per row */}
        {showSubscriptionCard && detailRows.some((r) => r.key !== 'status') ? (
          <>
            <SettingsSectionTitle title={i18n.t('auto.screens__Profile__BillingScreen.details')} style={{ color: tokens.colors.text.secondary }} />
            <SettingsGlassCard>
              {detailRows
                .filter((r) => r.key !== 'status')
                .map((row, i, arr) => (
                  <View key={row.key}>
                    <FactLine icon={row.icon} label={row.label} value={row.value ?? ''} valueColor={row.valueColor} />
                    {i < arr.length - 1 ? (
                      <View style={[styles.divider, { backgroundColor: tokens.colors.border.divider }]} />
                    ) : null}
                  </View>
                ))}
            </SettingsGlassCard>
          </>
        ) : null}

        {/* 3 — What you can do with it */}
        {isPaidActive || IAP_ENABLED ? (
          <>
            <SettingsSectionTitle title={i18n.t('auto.screens__Profile__BillingScreen.actions')} style={{ color: tokens.colors.text.secondary }} />
            <SettingsGlassCard>
              {actionRows.map((row, i) => (
                <View key={row.key}>
                  <BillingLine icon={row.icon} label={row.label} labelColor={row.labelColor} onPress={row.onPress} busy={row.busy} />
                  {i < actionRows.length - 1 ? (
                    <View style={[styles.divider, { backgroundColor: tokens.colors.border.divider }]} />
                  ) : null}
                </View>
              ))}
            </SettingsGlassCard>
          </>
        ) : null}

        <SettingsSectionTitle
          title={i18n.t('auto.screens__Profile__BillingScreen.historyTitle')}
          style={{ color: tokens.colors.text.secondary }}
        />
        <SettingsGlassCard>
          {history.length === 0 && storePurchases.length === 0 ? (
            <View style={styles.emptyBlock}>
              <Text style={[styles.fieldLabel, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Profile__BillingScreen.s24')}</Text>
              <Text style={[styles.fieldNote, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.screens__Profile__BillingScreen.s25')}</Text>
            </View>
          ) : (
            <>
            {storePurchases.map((p, index) => (
              <View key={`store-${p.id}`}>
                <BillingLine
                  icon={Receipt}
                  label={new Date(p.created_at).toLocaleDateString(appLocale())}
                  note={[planTrackLabel(p.plan_id, null, true), storeName(p.platform)].join(' · ')}
                />
                {index < storePurchases.length - 1 || history.length > 0 ? (
                  <View style={[styles.divider, { backgroundColor: tokens.colors.border.divider }]} />
                ) : null}
              </View>
            ))}
            {history.map((tx, index) => {
              const docNumber = tx.document_number ?? tx.cardcom_document_number;
              const docUrl = (tx.document_url || tx.cardcom_document_url || '').trim();
              const hasOpenable = Boolean(docUrl) || docNumber != null;

              return (
                <View key={tx.id}>
                  <BillingLine
                    icon={Receipt}
                    label={
                      tx.created_at
                        ? new Date(tx.created_at).toLocaleDateString(appLocale())
                        : '—'
                    }
                    note={[tx.amount != null ? `₪${Number(tx.amount).toLocaleString(appLocale())}` : null, tx.plan_id ? planTrackLabel(tx.plan_id, null, true) : null].filter(Boolean).join(' · ') || undefined}
                    busy={openingId === tx.id}
                    onPress={hasOpenable ? () => void openInvoice(tx) : undefined}
                  />
                  {index < history.length - 1 ? (
                    <View
                      style={[styles.divider, { backgroundColor: tokens.colors.border.divider }]}
                    />
                  ) : null}
                </View>
              );
            })}
            </>
          )}
        </SettingsGlassCard>
      </ScrollView>
<RefreshRing ring={refreshRing} />
    </SafeAreaView>
  );
}

type DetailRow = {
  key: string;
  icon: LucideIcon;
  label: string;
  value?: string;
  note?: string | null;
  valueColor?: string;
  labelColor?: string;
  onPress?: () => void;
  busy?: boolean;
};

function planTrackLabel(
  planId: string | null | undefined,
  planName: string | null | undefined,
  paid: boolean,
): string {
  if (!paid || !planId || planId === 'free') return i18n.t('auto.screens__Profile__BillingScreen.s26');
  if (planId === 'monthly') return i18n.t('auto.screens__Profile__BillingScreen.s27');
  if (planId === 'quarterly') return i18n.t('auto.screens__Profile__BillingScreen.s28');
  if (planId === 'yearly') return i18n.t('auto.screens__Profile__BillingScreen.s29');
  const name = (planName ?? '').trim();
  if (!name) return i18n.t('auto.screens__Profile__BillingScreen.s30');
  return name.startsWith('מסלול') ? name : i18n.t('auto.screens__Profile__BillingScreen.s31', { v0: name });
}

function buildDetailRows(opts: {
  showSubscriptionCard: boolean;
  statusLabel: string;
  priceLabel: string | null;
  planId: string | null;
  isPaidActive: boolean;
  autoRenew: boolean | null;
  nextBilling: NextBillingInfo | null;
  expiresAt: string | null;
  isInactivePaid: boolean;
  paymentMethodLabel: string;
  warningColor: string;
  dangerColor: string;
  onCancel: () => void;
  cancelling: boolean;
}): DetailRow[] {
  if (!opts.showSubscriptionCard) return [];

  const rows: DetailRow[] = [
    { key: 'status', icon: BadgeCheck, label: i18n.t('auto.screens__Profile__BillingScreen.s32'), value: opts.statusLabel },
  ];

  if (opts.isPaidActive && opts.autoRenew != null) {
    rows.push({
      key: 'renew',
      icon: RefreshCw,
      label: i18n.t('auto.screens__Profile__BillingScreen.s33'),
      value: opts.autoRenew ? i18n.t('auto.screens__Profile__BillingScreen.s34') : i18n.t('auto.screens__Profile__BillingScreen.s35'),
    });
  }

  if (opts.nextBilling) {
    const charge = nextChargeRow(opts.nextBilling, opts.expiresAt);
    rows.push({
      key: 'next',
      icon: Calendar,
      label: charge.label,
      value: charge.value,
      note: opts.nextBilling.secondary,
      valueColor:
        !opts.nextBilling.hasDate && opts.isInactivePaid ? opts.warningColor : undefined,
    });
  }

  if (opts.isPaidActive) {
    rows.push({
      key: 'method',
      icon: CreditCard,
      label: i18n.t('auto.screens__Profile__BillingScreen.s36'),
      value: opts.paymentMethodLabel,
    });
  }

  return rows;
}

function nextChargeRow(
  next: NextBillingInfo,
  expiresAt: string | null | undefined,
): { label: string; value: string } {
  const dateLabel = formatBillingDateHe(expiresAt);
  if (dateLabel && next.primary.includes(dateLabel)) {
    return {
      // «בתוקף עד» — בכל שפה (הטקסט מגיע מ-billingDisplay המתורגם)
      label: next.primary.includes('בתוקף') ||
        next.primary.startsWith(i18n.t('auto.utils__billingDisplay.s17', { v0: '' }).trim()) ? i18n.t('auto.screens__Profile__BillingScreen.s37') : i18n.t('auto.screens__Profile__BillingScreen.s38'),
      value: dateLabel,
    };
  }
  if (next.primary === 'אין חיוב הבא' || next.primary === i18n.t('auto.utils__billingDisplay.s9')) {
    return { label: i18n.t('auto.screens__Profile__BillingScreen.s38'), value: i18n.t('auto.screens__Profile__BillingScreen.s39') };
  }
  return { label: i18n.t('auto.screens__Profile__BillingScreen.s38'), value: next.primary };
}

function FactLine({
  icon: Icon,
  label,
  value,
  valueColor,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  valueColor?: string;
}) {
  const tokens = useDesignTokens();
  return (
    <View style={styles.factRow}>
      <Text
        style={[styles.factValue, { color: valueColor ?? tokens.colors.text.primary }]}
        numberOfLines={1}
      >
        {value}
      </Text>
      <View style={styles.factLabelGroup}>
        <Text style={[styles.factLabel, { color: tokens.colors.text.secondary }]} numberOfLines={1}>
          {label}
        </Text>
        <View style={styles.leadingIcon}>
          <Icon size={20} color={tokens.colors.text.primary} strokeWidth={2} />
        </View>
      </View>
    </View>
  );
}

function BillingLine({
  icon: Icon,
  label,
  value,
  note,
  valueColor,
  labelColor,
  onPress,
  busy,
}: Omit<DetailRow, 'key' | 'icon'> & { icon?: LucideIcon }) {
  const tokens = useDesignTokens();
  const detail = [value, note].filter(Boolean).join(' · ');
  const iconColor = labelColor ?? tokens.colors.text.primary;
  const body = (
    <>
      {onPress ? (
        busy ? (
          <ActivityIndicator size="small" color={tokens.colors.text.tertiary} />
        ) : (
          <ChevronLeft size={20} color={tokens.colors.text.tertiary} strokeWidth={2} />
        )
      ) : null}
      <View style={styles.labelCol}>
        <Text
          style={[styles.fieldLabel, { color: labelColor ?? tokens.colors.text.primary }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {detail ? (
          <Text
            style={[
              styles.fieldNote,
              { color: valueColor ?? tokens.colors.text.secondary },
            ]}
            numberOfLines={2}
          >
            {detail}
          </Text>
        ) : null}
      </View>
      {Icon ? (
        <View style={styles.leadingIcon}>
          <Icon size={20} color={iconColor} strokeWidth={2} />
        </View>
      ) : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={() => {
          void HapticFeedback.selection();
          onPress();
        }}
        disabled={busy}
        // Feedback on press-down: a quiet surface step, no flash
        style={({ pressed }) => [styles.line, pressed && { backgroundColor: tokens.colors.background.primary }]}
      >
        {body}
      </Pressable>
    );
  }

  return <View style={styles.line}>{body}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    aspectRatio: 1.7,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardBrandText: { color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: 0.2 },
  cardStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardDot: { width: 7, height: 7, borderRadius: 3.5 },
  cardStatusText: { color: 'rgba(255,255,255,0.78)', fontSize: 13, lineHeight: 18, fontWeight: '500' },
  cardBody: { alignItems: 'flex-end' },
  cardTier: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4, textAlign: 'right' },
  cardPrice: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500',
    marginTop: 2,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
    fontVariant: ['tabular-nums'],
  },
  cardMeta: {
    color: 'rgba(255,255,255,0.56)',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 10,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
    fontVariant: ['tabular-nums'],
  },
  heroNote: { ...APP_TYPE.cardBody, textAlign: 'right', writingDirection: TEXT_DIR, marginTop: 14, paddingHorizontal: 4 },
  heroCta: { marginTop: 18 },
  root: { flex: 1 },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
    paddingTop: APP_LAYOUT.sectionHeaderToContent,
    paddingBottom: 48,
  },
  planCard: {
    paddingHorizontal: APP_LAYOUT.cardPadding,
    paddingVertical: 12,
  },
  banner: {
    ...settingsHebrewText,
    ...settingsBodyType,
    marginBottom: APP_LAYOUT.cardStackGap,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: APP_LAYOUT.cardStackGap,
  },
  planNameGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  planName: {
    ...settingsHebrewText,
    fontSize: settingsRowType.fontSize,
    fontWeight: settingsRowType.fontWeight,
    lineHeight: settingsRowType.lineHeight,
    flexShrink: 1,
  },
  planPrice: {
    ...settingsHebrewText,
    ...settingsBodyType,
    flexShrink: 1,
    textAlign: 'left',
  },
  planPriceSpacer: {
    flex: 1,
  },
  planNote: {
    ...settingsHebrewText,
    ...settingsBodyType,
    marginTop: APP_LAYOUT.groupLabelToContent,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: APP_LAYOUT.cardPadding,
    paddingVertical: 12,
    gap: APP_LAYOUT.cardStackGap,
  },
  factLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  factLabel: {
    ...settingsHebrewText,
    ...settingsMetaType,
    flexShrink: 0,
  },
  factValue: {
    ...settingsHebrewText,
    ...settingsBodyType,
    flexShrink: 1,
    textAlign: 'left',
  },
  fieldLabel: {
    ...settingsHebrewText,
    ...settingsRowType,
  },
  fieldNote: {
    ...settingsHebrewText,
    ...settingsRowSubtitleStyle,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: APP_LAYOUT.cardPadding,
    paddingVertical: 12,
  },
  labelCol: {
    flex: 1,
    minWidth: 0,
  },
  leadingIcon: {
    marginLeft: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    marginHorizontal: APP_LAYOUT.cardPadding,
  },
  emptyBlock: {
    paddingHorizontal: APP_LAYOUT.cardPadding,
    paddingVertical: 12,
  },
});
