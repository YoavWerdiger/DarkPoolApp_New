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
import { SkeletonBox } from '../../components/ui/SkeletonLoader';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  ArrowLeftRight,
  CreditCard,
  ExternalLink,
  RotateCcw,
  XCircle,
  type LucideIcon,
} from '../../components/ui/icons';
import { PREMIUM_GOLD } from '../../components/ui/designTokensStatic';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';

const WORDMARK = require('../../assets/branding/darkpool-wordmark-green.png');
const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');
/** The wordmark's own green — the mark is tinted to match so the logo reads as one colour */
const WORDMARK_GREEN = '#00E654';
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
  subscriptionStatusLabelHe,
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


  // One sentence under the plan: when it renews (or ends), and who bills it
  const expiryLabel = formatBillingDateHe(expiresAt);
  const heroLine = isPaidActive && expiryLabel
    ? [
        autoRenew
          ? i18n.t('auto.screens__Profile__BillingScreen.renewsOn', { date: expiryLabel })
          : i18n.t('auto.screens__Profile__BillingScreen.endsOn', { date: expiryLabel }),
        paymentMethodLabel && paymentMethodLabel !== i18n.t('auto.utils__billingDisplay.s8') ? paymentMethodLabel : null,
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

  // One timeline for every payment, newest first — store purchases and card charges read the same way
  const longDate = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(appLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
  const transactions: Transaction[] = [
    ...storePurchases.map((p) => ({
      key: `store-${p.id}`,
      at: p.created_at,
      title: planTrackLabel(p.plan_id, null, true),
      subtitle: `${longDate(p.created_at)} · ${storeName(p.platform)}`,
      amount: p.plan_id === planId && planPrice != null ? formatShekel(planPrice) : null,
      source: p.platform,
    })),
    ...history.map((tx) => {
      const docNumber = tx.document_number ?? tx.cardcom_document_number;
      const docUrl = (tx.document_url || tx.cardcom_document_url || '').trim();
      const hasReceipt = Boolean(docUrl) || docNumber != null;
      return {
        key: tx.id,
        at: tx.created_at ?? '',
        title: tx.plan_id ? planTrackLabel(tx.plan_id, null, true) : i18n.t('auto.screens__Profile__BillingScreen.s6'),
        subtitle: `${longDate(tx.created_at)} · ${i18n.t('auto.screens__Profile__BillingScreen.cardSource')}`,
        amount: tx.amount != null ? formatShekel(Number(tx.amount)) : null,
        source: 'card' as const,
        onPress: hasReceipt ? () => void openInvoice(tx) : undefined,
        busy: openingId === tx.id,
      };
    }),
  ].sort((a, b) => (b.at || '').localeCompare(a.at || ''));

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
        {/* Same shapes as the loaded screen — card, a section label, three rows — so nothing jumps */}
        <View style={styles.scroll}>
          <View style={styles.skeletonCard}>
            <SkeletonBox width="100%" borderRadius={22} style={{ flex: 1 }} />
          </View>
          <SkeletonBox width={56} height={12} borderRadius={6} style={styles.skeletonLabel} />
          <SettingsGlassCard>
            {[0, 1, 2].map((i) => (
              <View key={i} style={styles.line}>
                <SkeletonBox width={120} height={14} borderRadius={7} style={{ marginLeft: 'auto' }} />
                <SkeletonBox width={20} height={20} borderRadius={10} style={{ marginLeft: 12 }} />
              </View>
            ))}
          </SettingsGlassCard>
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
            <View style={styles.cardBrand} accessibilityLabel="DarkPool">
              <Image source={WORDMARK} style={styles.cardWordmark} contentFit="contain" />
              <Image source={MARK} style={styles.cardMark} contentFit="contain" tintColor={WORDMARK_GREEN} />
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

        {/* 3 — What you can do with it */}
        {isPaidActive || IAP_ENABLED ? (
          <>
            <SettingsSectionTitle title={i18n.t('auto.screens__Profile__BillingScreen.actions')} style={styles.sectionTitle} />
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
          style={styles.sectionTitle}
        />
        <SettingsGlassCard>
          {transactions.length === 0 ? (
            <View style={styles.emptyBlock}>
              <Text style={[styles.fieldLabel, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Profile__BillingScreen.s24')}</Text>
              <Text style={[styles.fieldNote, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.screens__Profile__BillingScreen.s25')}</Text>
            </View>
          ) : (
            transactions.map((tx, index) => (
              <View key={tx.key}>
                <TransactionRow tx={tx} />
                {index < transactions.length - 1 ? (
                  <View style={[styles.txDivider, { backgroundColor: tokens.colors.border.divider }]} />
                ) : null}
              </View>
            ))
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

type Transaction = {
  key: string;
  at: string;
  title: string;
  subtitle: string;
  amount: string | null;
  source: 'ios' | 'android' | 'card';
  onPress?: () => void;
  busy?: boolean;
};

const formatShekel = (n: number) =>
  `₪${n.toLocaleString(appLocale(), { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** A payment, like a wallet transaction: where it came from, what it was, how much — receipt one tap away */
function TransactionRow({ tx }: { tx: Transaction }) {
  const tokens = useDesignTokens();
  const [pressed, setPressed] = useState(false);
  const { colors } = tokens;
  const glyph =
    tx.source === 'ios' ? (
      <Ionicons name="logo-apple" size={20} color={colors.text.primary} />
    ) : tx.source === 'android' ? (
      <Ionicons name="logo-google-playstore" size={17} color={colors.text.primary} />
    ) : (
      <CreditCard size={18} color={colors.text.primary} strokeWidth={1.75} />
    );
  const body = (
    <View style={[styles.tx, pressed && { backgroundColor: colors.background.primary }]}>
      <View style={styles.txAmountCol}>
        {tx.amount ? (
          <Text style={[styles.txAmount, { color: colors.text.primary }]} numberOfLines={1}>
            {tx.amount}
          </Text>
        ) : null}
        {tx.onPress ? (
          tx.busy ? (
            <ActivityIndicator size="small" color={colors.text.tertiary} />
          ) : (
            <View style={styles.txReceipt}>
              <ChevronLeft size={14} color={colors.text.secondary} strokeWidth={2} />
              <Text style={[styles.txReceiptText, { color: colors.text.secondary }]}>
                {i18n.t('auto.screens__Profile__BillingScreen.receipt')}
              </Text>
            </View>
          )
        ) : null}
      </View>
      <View style={styles.txText}>
        <Text style={[styles.txTitle, { color: colors.text.primary }]} numberOfLines={1}>
          {tx.title}
        </Text>
        <Text style={[styles.txSub, { color: colors.text.secondary }]} numberOfLines={1}>
          {tx.subtitle}
        </Text>
      </View>
      <View style={[styles.txGlyph, { backgroundColor: colors.background.primary }]}>{glyph}</View>
    </View>
  );
  if (!tx.onPress) return body;
  return (
    <Pressable
      onPress={() => {
        void HapticFeedback.selection();
        tx.onPress?.();
      }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={tx.busy}
    >
      {body}
    </Pressable>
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
  const [pressed, setPressed] = useState(false);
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
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        disabled={busy}
      >
        {/* Layout lives on a plain View; the press only adds a quiet surface step, no flash */}
        <View style={[styles.line, pressed && { backgroundColor: tokens.colors.background.primary }]}>{body}</View>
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
    alignSelf: 'stretch',
    width: '100%',
    aspectRatio: 1.7,
    justifyContent: 'space-between',
    overflow: 'hidden',
    marginBottom: APP_LAYOUT.cardStackGap,
  },
  // Section label: clear space above (new group), close to its own card
  sectionTitle: { marginTop: 20 },
  tx: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: APP_LAYOUT.cardPadding, paddingVertical: 14 },
  txGlyph: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  txText: { flex: 1, minWidth: 0 },
  txTitle: { ...APP_TYPE.cardTitle, textAlign: 'right', writingDirection: TEXT_DIR },
  txSub: { ...APP_TYPE.cardSubtitle, textAlign: 'right', writingDirection: TEXT_DIR, marginTop: 2, fontVariant: ['tabular-nums'] },
  txAmountCol: { alignItems: 'flex-start', gap: 4 },
  txAmount: { ...APP_TYPE.cardTitle, fontVariant: ['tabular-nums'] },
  txReceipt: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  txReceiptText: { ...APP_TYPE.caption },
  // Divider starts after the glyph, like iOS lists
  txDivider: { height: StyleSheet.hairlineWidth, marginRight: APP_LAYOUT.cardPadding + 52, marginLeft: APP_LAYOUT.cardPadding },
  skeletonCard: { aspectRatio: 1.7, marginBottom: APP_LAYOUT.cardStackGap },
  skeletonLabel: { alignSelf: 'flex-end', marginTop: 20, marginBottom: APP_LAYOUT.groupLabelToContent, marginRight: APP_LAYOUT.cardPadding },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  // Wordmark keeps its own 637×64 proportions
  cardWordmark: { height: 14, width: 14 * (637 / 64) },
  // Bull & bear mark to the right of the wordmark (215×158)
  cardBrand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardMark: { height: 28, width: 28 * (215 / 158) },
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
