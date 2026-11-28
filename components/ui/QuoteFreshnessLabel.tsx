import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { getMarketSession } from '../../utils/marketSession';
import { useDesignTokens } from './DesignTokens';

/** מעל זה בזמן מסחר — המחיר לא «חי» */
const STALE_MS = 3 * 60_000;

/**
 * תווית קטנה ליד מחיר (פריט 33): מתי המחיר נלקח, לפי as_of של ה-quote.
 * בזמן מסחר: רק אם המחיר ישן מ-3 דק׳ → «מושהה · 15 דק׳». Pre / After: «Pre · מחיר אחרון 09:12».
 * שוק סגור: «מחיר אחרון · 16:00».
 * מחיר עדכני בזמן מסחר → לא מוצג כלום.
 */
export default function QuoteFreshnessLabel({
  asOf,
  style,
}: {
  asOf: string | null | undefined;
  style?: StyleProp<TextStyle>;
}) {
  const tokens = useDesignTokens();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const at = asOf ? Date.parse(asOf) : NaN;
  if (!Number.isFinite(at)) return null;
  const phase = getMarketSession(now).phase;
  const age = Math.max(0, now - at);

  let label: string | null = null;
  if (phase === 'open') {
    if (age > STALE_MS) {
      const min = Math.round(age / 60_000);
      label =
        min < 60
          ? i18n.t('auto.components__ui__QuoteFreshnessLabel.s1', { v0: min })
          : i18n.t('auto.components__ui__QuoteFreshnessLabel.s2', { v0: timeIl(at) });
    }
  } else {
    // מחוץ לשעות המסחר הרגילות (RTH): מסמנים את הסשן — Pre / After — או מחיר הסגירה האחרון
    const key = phase === 'pre' ? 's4' : phase === 'after' ? 's5' : 's3';
    label = i18n.t(`auto.components__ui__QuoteFreshnessLabel.${key}`, { v0: timeIl(at) });
  }
  if (!label) return null;

  return (
    <Text
      style={[styles.label, { color: tokens.colors.text.secondary }, style]}
      numberOfLines={1}
      accessibilityRole="text"
    >
      {label}
    </Text>
  );
}

function timeIl(ms: number): string {
  return new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(ms);
}

const styles = StyleSheet.create({
  label: { fontSize: 12, lineHeight: 16, marginTop: 4, writingDirection: TEXT_DIR, alignSelf: 'flex-start' },
});
