/**
 * Upgrade page plans — every period on one screen as a row (annual · quarterly · monthly), so they can be compared
 * at a glance. The charged amount is the prominent figure (Apple 3.1.2); the monthly equivalent sits under it.
 * Premium gold marks the selection and the savings — the same gold as the Premium badges and locks in the app.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { appLocale } from '../../lib/i18n/locale';
import { useDesignTokens } from '../ui/DesignTokens';
import { PREMIUM_GOLD } from '../ui/designTokensStatic';
import { SoftUI } from '../ui/softUiPalette';
import { APP_TYPE } from '../ui/appType';
import { UI_CARD_RADIUS } from '../ui/appLayout';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { IAP_ENABLED } from '../../lib/iapProducts';
import { useStorePriceState } from '../../hooks/useStorePrices';
import { getSelectablePlans, type DisplayPlan } from './PlanPicker';

const MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
/** Longest commitment first — the best value leads */
const ORDER = ['yearly', 'quarterly', 'monthly'];

const T = (k: string, v?: Record<string, unknown>) => i18n.t(`auto.components__subscription__PlanRows.${k}`, v);
const P = (k: string) => i18n.t(`auto.components__subscription__PlanPicker.${k}`);

const PERIOD_NAME: Record<string, string> = { monthly: P('s14'), quarterly: P('s15'), yearly: P('s16') };
/** «limited» — an amber that still reads on the white card */
const LIMITED_AMBER = '#C98A1E';

/** Feature comparison — free value: true / false / a short word (e.g. «limited») */
const COMPARE: { label: string; free: boolean | string }[] = [
  { label: P('s9'), free: false },
  { label: P('s10'), free: false },
  { label: P('s12'), free: false },
  { label: P('s13'), free: false },
  { label: T('journalFull'), free: true },
  { label: P('s2'), free: true },
  { label: P('s3'), free: true },
  { label: P('s4'), free: true },
  { label: P('s5'), free: true },
  { label: P('s6'), free: true },
  { label: P('s7'), free: true },
];

function money(n: number, currency: string | null): string {
  if (currency && currency !== 'ILS') {
    try {
      return new Intl.NumberFormat(appLocale(), { style: 'currency', currency, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
    } catch {
      /* falls through to ₪ */
    }
  }
  const cents = Math.round(n * 100) % 100 !== 0;
  return `₪${n.toLocaleString(appLocale(), { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
}

export type PricedPlan = DisplayPlan & {
  /** charged amount, formatted (store price when the store answered) */
  billed: string;
  perMonth: string;
  savePct: number;
};

/** Plans with the figures to show — one currency for all of them (the store's when it priced every plan) */
export function usePricedPlans(): PricedPlan[] {
  const { prices: store, ready } = useStorePriceState();
  return useMemo(() => {
    // until the store answers (≤2.5s) show no figures — never one currency then another
    if (!ready) return [];
    const plans = getSelectablePlans('upgrade').filter((p) => MONTHS[p.period]);
    const storeAll = IAP_ENABLED && plans.every((p) => store[p.id]?.price && store[p.id]?.currency);
    const currency = storeAll ? store[plans[0].id]!.currency! : null;
    if (storeAll && plans.some((p) => store[p.id]!.currency !== currency)) return [];
    const amount = (p: DisplayPlan) => (storeAll ? store[p.id]!.price! : p.price);
    const monthly = plans.find((p) => p.period === 'monthly');
    const monthlyAmount = monthly ? amount(monthly) : 0;
    return plans
      .map((p) => {
        const months = MONTHS[p.period] ?? 1;
        const total = amount(p);
        const full = monthlyAmount * months;
        return {
          ...p,
          billed: storeAll && currency !== 'ILS' && store[p.id]?.displayPrice ? store[p.id]!.displayPrice! : money(total, currency),
          perMonth: money(Math.round(total / months), currency),
          savePct: months > 1 && full > total ? Math.round((1 - total / full) * 100) : 0,
        };
      })
      .sort((a, b) => ORDER.indexOf(a.period) - ORDER.indexOf(b.period));
  }, [store, ready]);
}

export function periodUnit(period: string): string {
  return MONTHS[period] ? T(`unit_${period}`) : '';
}

export default function PlanRows({
  plans,
  selectedPlanId,
  currentPlanId,
  onSelect,
}: {
  plans: PricedPlan[];
  selectedPlanId: string | null;
  currentPlanId?: string | null;
  onSelect: (id: string) => void;
}) {
  const tokens = useDesignTokens();
  const ink = tokens.colors.text.primary;
  const ink2 = tokens.colors.text.secondary;
  const hairline = tokens.colors.border.divider;

  return (
    <View>
      <View style={styles.rows} accessibilityRole="radiogroup">
        {/* while the store prices load: quiet placeholders of the same size, so nothing jumps */}
        {plans.length === 0
          ? [0, 1, 2].map((i) => (
              <View key={i} style={[styles.row, styles.rowPlaceholder, { backgroundColor: tokens.colors.background.cardSolid, borderColor: hairline }]} />
            ))
          : null}
        {plans.map((p) => {
          const selected = p.id === selectedPlanId;
          const current = p.id === currentPlanId;
          return (
            <TouchableOpacity
              key={p.id}
              activeOpacity={0.85}
              disabled={current}
              onPress={() => {
                if (!selected) void HapticFeedback.selection();
                onSelect(p.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: current }}
              style={[
                styles.row,
                {
                  backgroundColor: tokens.colors.background.cardSolid,
                  borderColor: selected ? PREMIUM_GOLD : hairline,
                  borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                  // the border grows by 1.5 when selected — keep the content still
                  padding: selected ? 16 : 16 + (2 - StyleSheet.hairlineWidth),
                },
              ]}
            >
              {/* radio */}
              <View style={[styles.radio, { borderColor: selected ? PREMIUM_GOLD : ink2 }]}>
                {selected ? <View style={styles.radioDot} /> : null}
              </View>

              <View style={styles.nameCol}>
                <View style={styles.nameLine}>
                  <Text style={[styles.name, { color: ink }]}>{PERIOD_NAME[p.period] ?? p.name}</Text>
                  {current ? (
                    <Text style={[styles.badgeQuiet, { color: ink2, borderColor: hairline }]}>{P('s27')}</Text>
                  ) : p.savePct > 0 ? (
                    <Text style={styles.badgeGold}>{T('save', { v0: p.savePct })}</Text>
                  ) : null}
                </View>
                <Text style={[styles.perMonth, { color: ink2 }]}>
                  {p.period === 'monthly' ? T('cancelAnytime') : T('perMonth', { v0: p.perMonth })}
                </Text>
              </View>

              <View style={styles.priceCol}>
                <Text style={[styles.billed, { color: ink }]}>{p.billed}</Text>
                <Text style={[styles.unit, { color: ink2 }]}>{periodUnit(p.period)}</Text>

              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* What's included — Free vs Premium, one line per feature */}
      <Text style={[styles.section, { color: ink }]}>{T('included')}</Text>
      <View style={[styles.table, { backgroundColor: tokens.colors.background.cardSolid }]}>
        <View style={[styles.tRow, styles.tHead]}>
          <Text style={[styles.tLabel, { color: ink2 }]} />
          <Text style={[styles.tCol, styles.tHeadText, { color: ink2 }]}>{T('free')}</Text>
          <Text style={[styles.tCol, styles.tHeadText, { color: PREMIUM_GOLD }]}>Premium</Text>
        </View>
        {COMPARE.map((f, i) => (
          <View key={f.label} style={[styles.tRow, { borderTopColor: hairline, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <Text style={[styles.tLabel, { color: ink }]} numberOfLines={1}>
              {f.label}
            </Text>
            {/* included = green ✓ · not included = red ✗ · partial = an amber word */}
            <View style={styles.tCol}>
              {f.free === true ? (
                <Ionicons name="checkmark-circle" size={22} color={SoftUI.brand} />
              ) : typeof f.free === 'string' ? (
                <Text style={[styles.tWord, { color: LIMITED_AMBER }]}>{f.free}</Text>
              ) : (
                <Ionicons name="close-circle" size={22} color={SoftUI.negative} />
              )}
            </View>
            <View style={styles.tCol}>
              <Ionicons name="checkmark-circle" size={22} color={SoftUI.brand} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rowPlaceholder: { minHeight: 76, borderWidth: StyleSheet.hairlineWidth, opacity: 0.6 },
  rows: { gap: 10 },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
    borderRadius: UI_CARD_RADIUS,
    minHeight: 76,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PREMIUM_GOLD },
  nameCol: { flex: 1, alignItems: 'flex-end' },
  nameLine: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { ...APP_TYPE.cardTitle, fontSize: 17, writingDirection: TEXT_DIR },
  badgeGold: {
    overflow: 'hidden',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: '700',
    color: '#1A1918',
    backgroundColor: PREMIUM_GOLD,
    writingDirection: TEXT_DIR,
  },
  badgeQuiet: {
    overflow: 'hidden',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 1,
    fontSize: 12,
    fontWeight: '600',
    writingDirection: TEXT_DIR,
  },
  priceCol: { alignItems: 'center', minWidth: 76 },
  billed: { fontSize: 18, lineHeight: 23, fontWeight: '700', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  unit: { fontSize: 12, lineHeight: 16, writingDirection: TEXT_DIR },
  perMonth: { fontSize: 13, lineHeight: 18, marginTop: 2, fontVariant: ['tabular-nums'], textAlign: 'right', writingDirection: TEXT_DIR },
  section: { fontSize: 17, lineHeight: 22, fontWeight: '700', textAlign: 'right', writingDirection: TEXT_DIR, marginTop: 28, marginBottom: 10 },
  table: { borderRadius: UI_CARD_RADIUS, paddingHorizontal: 16, paddingVertical: 4 },
  tRow: { flexDirection: 'row-reverse', alignItems: 'center', minHeight: 44 },
  tHead: { minHeight: 36 },
  tHeadText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  tLabel: { flex: 1, ...APP_TYPE.cardBody, textAlign: 'right', writingDirection: TEXT_DIR },
  tCol: { width: 72, alignItems: 'center', justifyContent: 'center' },
  tWord: { fontSize: 12, fontWeight: '600', writingDirection: TEXT_DIR },
});
