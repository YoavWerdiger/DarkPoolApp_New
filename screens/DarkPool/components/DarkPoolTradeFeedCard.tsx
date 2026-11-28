import { UI_DIR } from '../../../lib/i18n/direction';
import i18n from '../../../lib/i18n';
import { TEXT_DIR } from '../../../lib/i18n/language';
/**
 * כרטיס עסקה בפיד — קל יותר מגיבור פרטי העסקה:
 *
 *   UICard חיצוני (זכוכית)
 *     דיוקן + שם · פעולה · טיקר, ובשורה מתחת הטווח או הכמות והתאריך.
 *
 * טיקר/מחיר — שורה plain בתוך אותו UICard (בלי כרטיס פנימי).
 * הקשה על הכרטיס = פרטי עסקה. הקשה על דיוקן/שם = פרופיל.
 * לא מניות מומצאות מטווח STOCK Act.
 */

import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { InsiderAvatar } from './InsiderAvatar';
import { TickerLogo } from '../../Portfolios/components/TickerLogo';
import { DarkPoolFeedCard } from './DarkPoolFeedCard';
import {
  createTradeHeroCardStyles,
  FEED_AVATAR_SIZE,
  FEED_CARD_TYPE,
  FEED_RHYTHM,
} from './darkPoolFeedCardStyles';
import { SkeletonBox, SkeletonLine } from '../../../components/ui/SkeletonLoader';
import { formatInsiderDisplayName } from '../utils/investorPlaceholder';
import { resolveFeedPortraitUrl } from '../utils/feedPortrait';
import { isolateData, ltrNameText } from '../utils/bidi';
import { formatDisclosedAmountRange } from '../utils/congressTradeDisplay';
import { formatInsiderShares } from '../utils/insiderTradeDisplay';
import {
  buildCongressTradeDetailSummary,
  buildInsiderTradeDetailSummary,
} from '../utils/tradeDetailSummary';

interface Props {
  ticker: string;
  personName: string;
  transactionType: string;
  /** Form 4 `Shares` מדויק — לא midpoint של STOCK Act. */
  shares?: number | null;
  amountLabel?: string | null;
  /** Form 4 מחיר למניה — 0 בהענקה = אין מחיר, לא "$0". */
  price?: number | null;
  transactionDate?: string | null;
  changeSinceTradePct?: number | null;
  currentPrice?: number | null;
  portraitUrl?: string | null;
  personId?: string | null;
  onPersonPress?: () => void;
  onCardPress?: () => void;
  onTickerPress?: () => void;
  personKind?: 'politician' | 'insider';
  /** לא מוצג בכרטיס — התפקיד נשאר בפירוט העסקה. */
  personHint?: string | null;
}

const CONGRESS_BELL = require('../../../assets/icons/nav/notifications.png');

export function DarkPoolTradeFeedCard({
  ticker,
  personName,
  transactionType,
  shares,
  amountLabel,
  price,
  transactionDate,
  portraitUrl,
  personId,
  onPersonPress,
  onCardPress,
  personKind = 'insider',
}: Props) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => createTradeHeroCardStyles(tokens), [tokens]);
  const line = useMemo(() => createLineStyles(tokens), [tokens]);
  const isCongress = personKind === 'politician';
  const displayName =
    personKind === 'insider' ? formatInsiderDisplayName(personName) : personName;
  const logoUrl = resolveFeedPortraitUrl({
    storedUrl: portraitUrl,
    personKind,
    personId,
    personName: displayName,
  });

  const summary = isCongress
    ? buildCongressTradeDetailSummary({
        transactionType,
        ticker,
        amountLabel,
        transactionDate,
      })
    : buildInsiderTradeDetailSummary({
        transactionType,
        ticker,
        shares,
        price,
        transactionDate,
      });
  const tone = summary.tone;
  const toneColor =
    tone === 'buy'
      ? tokens.colors.primary.main
      : tone === 'sell'
        ? tokens.colors.text.danger
        : tokens.colors.text.primary;

  const detailBits: string[] = [];
  if (isCongress) {
    const range = formatDisclosedAmountRange(amountLabel);
    // «בשווי $1,001–$15,000» — טווח STOCK Act, לא כמות
    if (range) detailBits.push(i18n.t('auto.screens__DarkPool__components__DarkPoolTradeFeedCard.s1', { v0: isolateData(range) }));
  } else {
    const sharesText = formatInsiderShares(shares);
    if (sharesText) detailBits.push(i18n.t('auto.screens__DarkPool__components__DarkPoolTradeFeedCard.s2', { v0: isolateData(sharesText) }));
  }
  if (summary.metaRender) detailBits.push(summary.metaRender);
  const detailLine = detailBits.join(' ');

  const a11y = [displayName, summary.sentence]
    .filter(Boolean)
    .join(', ');

  return (
    <DarkPoolFeedCard
      style={styles.heroCard}
      onPress={onCardPress ?? onPersonPress}
      accessibilityLabel={a11y}
      haptic
    >
      <View style={styles.heroBody}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={onPersonPress}
            disabled={!onPersonPress}
            style={styles.avatarHit}
            accessibilityRole={onPersonPress ? 'button' : undefined}
            accessibilityLabel={onPersonPress ? i18n.t('auto.screens__DarkPool__components__DarkPoolTradeFeedCard.s3', { v0: displayName }) : undefined}
          >
            <InsiderAvatar
              name={displayName}
              logoUrl={logoUrl}
              size={FEED_AVATAR_SIZE}
              fallbackSource={isCongress ? CONGRESS_BELL : undefined}
            />
          </Pressable>
          <View style={styles.textCol}>
            {/* שורה 1: מי (בולט) ומה הנייר — טיקר עם לוגו קטן בקצה */}
            <View style={line.sentence}>
              <Pressable
                onPress={onPersonPress}
                disabled={!onPersonPress}
                style={line.nameHit}
                accessibilityRole={onPersonPress ? 'button' : undefined}
                accessibilityLabel={onPersonPress ? i18n.t('auto.screens__DarkPool__components__DarkPoolTradeFeedCard.s3', { v0: displayName }) : undefined}
              >
                <Text style={line.name} numberOfLines={1} ellipsizeMode="tail">
                  {displayName}
                </Text>
              </Pressable>
              {summary.tickerDisplay ? (
                <View style={line.tickerWrap}>
                  <TickerLogo symbol={String(ticker ?? '').replace(/^\$/, '').toUpperCase()} size={18} />
                  <Text style={line.ticker} numberOfLines={1}>
                    {isolateData(summary.tickerDisplay)}
                  </Text>
                </View>
              ) : null}
            </View>
            {/* שורה 2: הפעולה בגלולה צבועה (כמו בקבלה) והפרטים בשקט */}
            <View style={line.metaRow}>
              <View style={[line.verbPill, { backgroundColor: `${toneColor}1F` }]}>
                <Text style={[line.verb, { color: toneColor }]} numberOfLines={1}>
                  {summary.verb}
                </Text>
              </View>
              {detailLine ? (
                <Text style={[styles.actionMeta, line.metaText]} numberOfLines={2}>
                  {detailLine}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      </View>
    </DarkPoolFeedCard>
  );
}

function createLineStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    sentence: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
      minWidth: 0,
    },
    nameHit: {
      flexShrink: 1,
      minWidth: 0,
    },
    tickerWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
      marginStart: 'auto',
      paddingStart: 8,
    },
    metaRow: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: FEED_RHYTHM.metaAfterAction,
      minWidth: 0,
    },
    verbPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, flexShrink: 0 },
    metaText: { flexShrink: 1, minWidth: 0, marginTop: 0 },
    wordSpace: {
      flexShrink: 0,
      fontSize: FEED_CARD_TYPE.action.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: FEED_CARD_TYPE.action.lineHeight,
    },
    name: {
      ...ltrNameText,
      fontSize: FEED_CARD_TYPE.action.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: FEED_CARD_TYPE.action.lineHeight,
      fontWeight: FEED_CARD_TYPE.name.fontWeight,
      color: tokens.colors.text.primary,
    },
    verb: {
      flexShrink: 0,
      writingDirection: TEXT_DIR,
      fontSize: FEED_CARD_TYPE.action.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: FEED_CARD_TYPE.action.lineHeight,
      fontWeight: FEED_CARD_TYPE.action.fontWeight,
    },
    ticker: {
      flexShrink: 0,
      writingDirection: 'ltr',
      fontSize: FEED_CARD_TYPE.action.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: FEED_CARD_TYPE.action.lineHeight,
      fontWeight: FEED_CARD_TYPE.name.fontWeight,
      color: tokens.colors.text.primary,
    },
  });
}

/**
 * כרטיס פיד בטעינה — אותה מעטפת (DarkPoolFeedCard) ואותן מידות כמו הכרטיס האמיתי:
 * דיוקן 40 · שורת «שם · פעולה · טיקר» בגובה action · שורת פרטים בגובה dates.
 * כשהעסקאות מגיעות כל כרטיס מחליף את השלד במקומו — בלי קפיצה.
 */
export function DarkPoolTradeFeedCardSkeleton({ variant = 0 }: { variant?: number }) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => createTradeHeroCardStyles(tokens), [tokens]);
  // רוחבים משתנים מעט בין כרטיסים — שלא ייראה כמו טבלה
  const sentenceW = ([78, 64, 70, 58] as const)[variant % 4];
  const metaW = ([52, 60, 44, 56] as const)[variant % 4];
  return (
    <View pointerEvents="none">
      <DarkPoolFeedCard style={styles.heroCard} haptic={false}>
        <View style={styles.heroBody}>
          <View style={styles.headerRow}>
            <SkeletonBox width={FEED_AVATAR_SIZE} height={FEED_AVATAR_SIZE} borderRadius={FEED_AVATAR_SIZE / 2} />
            <View style={styles.textCol}>
              <SkeletonLine lineHeight={FEED_CARD_TYPE.action.lineHeight} width={`${sentenceW}%`} box={12} align="flex-end" />
              <SkeletonLine
                lineHeight={FEED_CARD_TYPE.dates.lineHeight}
                width={`${metaW}%`}
                box={10}
                align="flex-end"
                style={{ marginTop: FEED_RHYTHM.metaAfterAction }}
              />
            </View>
          </View>
        </View>
      </DarkPoolFeedCard>
    </View>
  );
}
