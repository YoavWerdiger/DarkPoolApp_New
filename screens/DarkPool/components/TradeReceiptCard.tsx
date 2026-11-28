import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { UI_DIR } from '../../../lib/i18n/direction';
import { TEXT_DIR } from '../../../lib/i18n/language';
import UICard from '../../../components/ui/UICard';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../../components/ui/appLayout';
import { DARK_POOL_TYPE } from '../darkPoolLayout';
import { TickerLogo } from '../../Portfolios/components/TickerLogo';
import { toDataIsland } from '../utils/bidi';
import { DARK_POOL_UNAVAILABLE, orUnavailable } from '../utils/congressTradeDisplay';

export type ReceiptRow = {
  label: string;
  value: string | null | undefined;
  ltr?: boolean;
  /** צבע הערך (רווח / הפסד) — בלי: צבע טקסט ראשי */
  color?: string;
};
export type ReceiptSection = { title?: string; rows: ReceiptRow[] };

type Props = {
  /** הכותרת הקטנה בראש הקבלה — «קבלת עסקה» / «פירוט אחזקה» */
  kicker?: string | null;
  source?: string | null;
  tone: 'buy' | 'sell' | 'neutral';
  verb: string;
  /** הסכום הגדול במרכז (שווי / טווח מדווח). בלי סכום — הטיקר במקומו */
  amount: string | null;
  amountLabel?: string | null;
  ticker: string;
  /** כל חלק מופרד בקו ניקוב */
  sections: ReceiptSection[];
  /** שורה קטנה בתחתית (למשל «זמן עד הדיווח: 3 ימים») */
  footnote?: string | null;
  receiptId?: string | null;
};


/**
 * פרטי עסקה / אחזקה כ«קבלה»: פעולה וסכום גדולים למעלה, ואחריהם חלקים מופרדים בקו ניקוב.
 * אותם נתונים כמו קודם — רק סדר קריאה ברור: מה קרה → כמה → הפרטים → מתי נודע.
 */
export function TradeReceiptCard(p: Props) {
  const tokens = useDesignTokens();
  const reduceMotion = useReducedMotion();
  const c = tokens.colors;
  const s = useMemo(() => createStyles(tokens), [tokens]);
  const toneColor = p.tone === 'buy' ? c.primary.main : p.tone === 'sell' ? c.text.danger : c.text.secondary;
  const enter = (i: number) => (reduceMotion ? undefined : FadeInDown.delay(60 + i * 40).duration(280));
  const sections = p.sections
    .map((sec) => ({ ...sec, rows: sec.rows.filter((r) => r.value != null && String(r.value).trim() !== '') }))
    .filter((sec) => sec.rows.length > 0);
  let rowIndex = 0;

  return (
    <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(220)}>
      <UICard variant="soft" padding="none" style={s.card}>
        {/* ראש הקבלה */}
        <View style={s.head}>
          {p.kicker || p.source ? (
            <View style={[s.headTop, { direction: UI_DIR }]}>
              {p.kicker ? <Text style={s.kicker}>{p.kicker}</Text> : <View />}
              {p.source ? (
                <View style={[s.sourcePill, { borderColor: c.border.divider }]}>
                  <Text style={s.sourceText}>{p.source}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {/* למעלה הטיקר (על מה הקבלה), למטה הפעולה בצבע שלה */}
          {/* הטיקר בלי רקע, עם לוגו קטן של החברה מימין (בתחילת השורה בכיוון הממשק) */}
          <View style={[s.tickerRow, { direction: UI_DIR }]}>
            <TickerLogo symbol={p.ticker.replace(/^\$/, '')} size={22} />
            <Text style={[s.verbText, s.tickerText, { color: c.text.primary }]}>{toDataIsland(p.ticker)}</Text>
          </View>
          {p.amount ? (
            <Text style={s.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {toDataIsland(p.amount)}
            </Text>
          ) : null}
          {/* הפעולה בגלולה ברקע של הצבע שלה (ירוק לקנייה, אדום למכירה) — בלי תווית סכום */}
          <View style={[s.actionPill, { backgroundColor: `${toneColor}1F`, direction: UI_DIR }]}>
            <View style={[s.verbDot, { backgroundColor: toneColor }]} />
            <Text style={[s.amountSub, { color: toneColor }]} numberOfLines={1}>
              {p.verb}
            </Text>
          </View>
        </View>

        {sections.map((sec, si) => (
          <React.Fragment key={sec.title ?? `section-${si}`}>
            <Perforation />
            <View style={s.rows}>
              {sec.title ? <Text style={s.sectionTitle}>{sec.title}</Text> : null}
              {sec.rows.map((r) => {
                const text = orUnavailable(r.value);
                const missing = text === DARK_POOL_UNAVAILABLE;
                const idx = rowIndex++;
                return (
                  <Animated.View key={r.label} entering={enter(idx)} style={[s.row, { direction: UI_DIR }]}>
                    <Text style={s.rowLabel} numberOfLines={1}>
                      {r.label}
                    </Text>
                    <View style={[s.leader, { borderColor: c.border.divider }]} />
                    <Text
                      style={[s.rowValue, r.color && !missing ? { color: r.color } : null, r.ltr && !missing ? s.ltr : null]}
                      numberOfLines={1}
                    >
                      {r.ltr && !missing ? toDataIsland(text) : text}
                    </Text>
                  </Animated.View>
                );
              })}
            </View>
          </React.Fragment>
        ))}

        {p.footnote || p.receiptId ? (
          <View style={s.foot}>
            {p.footnote ? <Text style={s.delay}>{p.footnote}</Text> : null}
            {p.receiptId ? (
              <Text style={s.receiptNo}>
                {toDataIsland(`#${p.receiptId.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`)}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={{ height: 8 }} />
        )}
      </UICard>
    </Animated.View>
  );
}

/** קו ניקוב: שני חצאי עיגול בצבע הרקע בקצוות ומקפים באמצע — כמו קבלה שנתלשה */
function Perforation() {
  const tokens = useDesignTokens();
  const canvas = tokens.colors.background.primary;
  return (
    <View style={perf.wrap} pointerEvents="none">
      <View style={[perf.notch, perf.notchStart, { backgroundColor: canvas }]} />
      <View style={perf.dashes}>
        {Array.from({ length: 28 }).map((_, i) => (
          <View key={i} style={[perf.dash, { backgroundColor: tokens.colors.border.divider }]} />
        ))}
      </View>
      <View style={[perf.notch, perf.notchEnd, { backgroundColor: canvas }]} />
    </View>
  );
}

const NOTCH = 18;
const perf = StyleSheet.create({
  wrap: { height: NOTCH, justifyContent: 'center' },
  notch: { position: 'absolute', width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, top: 0 },
  notchStart: { left: -NOTCH / 2 },
  notchEnd: { right: -NOTCH / 2 },
  dashes: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    overflow: 'hidden',
    marginHorizontal: NOTCH / 2 + 6,
  },
  dash: { width: 6, height: StyleSheet.hairlineWidth * 2, borderRadius: 1 },
});

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  const c = tokens.colors;
  return StyleSheet.create({
    card: { overflow: 'visible', marginBottom: APP_LAYOUT.sectionGap },
    head: { alignItems: 'center', paddingHorizontal: APP_LAYOUT.cardPadding, paddingTop: 20, paddingBottom: 20, gap: 10 },
    headTop: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    kicker: {
      fontSize: DARK_POOL_TYPE.caption.fontSize,
      lineHeight: DARK_POOL_TYPE.caption.lineHeight,
      fontWeight: '600',
      color: c.text.secondary,
      writingDirection: TEXT_DIR,
    },
    sourcePill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
    sourceText: {
      fontSize: DARK_POOL_TYPE.caption.fontSize,
      lineHeight: DARK_POOL_TYPE.caption.lineHeight,
      color: c.text.secondary,
      writingDirection: 'ltr',
    },
    // The action (buy / sell) and the ticker are what the receipt is about — they get the room
    verbPill: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6, marginTop: 4 },
    verbDot: { width: 8, height: 8, borderRadius: 4 },
    tickerText: { writingDirection: 'ltr', letterSpacing: 0.4 },
    tickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
    actionPill: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6 },
    verbText: { fontSize: 17, lineHeight: 22, fontWeight: '700', writingDirection: TEXT_DIR },
    amount: {
      fontSize: 34,
      lineHeight: 40,
      fontWeight: '800',
      color: c.text.primary,
      fontVariant: ['tabular-nums'],
      writingDirection: 'ltr',
      textAlign: 'center',
      alignSelf: 'stretch',
    },
    amountSub: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '600',
      color: c.text.primary,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
    },
    rows: { paddingHorizontal: APP_LAYOUT.cardPadding, paddingVertical: 8, gap: 2 },
    sectionTitle: {
      fontSize: DARK_POOL_TYPE.caption.fontSize,
      lineHeight: DARK_POOL_TYPE.caption.lineHeight,
      fontWeight: '600',
      color: c.text.secondary,
      writingDirection: TEXT_DIR,
      marginBottom: 2,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
    rowLabel: {
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      lineHeight: DARK_POOL_TYPE.cardBody.lineHeight,
      color: c.text.secondary,
      writingDirection: TEXT_DIR,
      flexShrink: 0,
    },
    // נקודות מוליכות בין התווית לערך — כמו בקבלה
    leader: { flex: 1, minWidth: 12, borderBottomWidth: 1, borderStyle: 'dotted', marginTop: 8 },
    rowValue: {
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      lineHeight: DARK_POOL_TYPE.cardBody.lineHeight,
      fontWeight: '600',
      color: c.text.primary,
      fontVariant: ['tabular-nums'],
      flexShrink: 1,
    },
    ltr: { writingDirection: 'ltr' },
    foot: { paddingHorizontal: APP_LAYOUT.cardPadding, paddingTop: 2, paddingBottom: 14, alignItems: 'stretch' },
    delay: {
      fontSize: DARK_POOL_TYPE.caption.fontSize,
      lineHeight: DARK_POOL_TYPE.caption.lineHeight,
      color: c.text.secondary,
      writingDirection: TEXT_DIR,
      textAlign: 'center',
      marginTop: 4,
    },
    receiptNo: {
      fontSize: 11,
      lineHeight: 14,
      color: c.text.tertiary,
      textAlign: 'center',
      letterSpacing: 2,
      marginTop: 10,
      fontVariant: ['tabular-nums'],
    },
  });
}
