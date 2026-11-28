import { ROOT_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import { APP_TYPE } from '../ui/appType';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../ui/appLayout';
import type { ShareableAttachment } from '../../types/shareableEntity';
import { PREVIEW_METRIC_LABELS } from '../../types/shareableEntity';
import {
  canOpenShareableEntity,
  openShareableEntity,
} from '../../lib/openShareableEntity';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { brandfetchTickerLogoUri } from '../../utils/brandfetch';
import { TickerLogo } from '../ui/TickerLogo';
import { PortfolioSharePreview } from './PortfolioSharePreview';

import { PURE_WHITE, IMPORTANCE_COLORS } from '../ui/designTokensStatic';
type Props = {
  attachment: ShareableAttachment;
  onPress?: () => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

type MetricItem = { key: string; label: string; value: string };

function iconForType(type: ShareableAttachment['ref']['type']): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case 'person_profile':
      return 'person-circle-outline';
    case 'journal_trade':
      return 'stats-chart-outline';
    case 'news_article':
      return 'newspaper-outline';
    case 'earnings_report':
      return 'bar-chart-outline';
    case 'economic_event':
      return 'calendar-outline';
    default:
      return 'link-outline';
  }
}

function pickMetrics(
  attachment: ShareableAttachment,
  opts: { compact: boolean; expanded: boolean }
): MetricItem[] {
  const metrics = attachment.preview.metrics;
  if (!metrics) return [];

  const hasHoldingsChart =
    attachment.ref.type === 'person_profile' &&
    (attachment.preview.holdingsChart?.length ?? 0) >= 2;

  const preferredByType: Record<string, string[]> = {
    // בלי «אחזקה מובילה» / «שווי אחזקה» — עם דונאט אין מטריקות, בלי דונאט רק שווי התיק
    person_profile: hasHoldingsChart ? [] : ['portfolio_value'],
    journal_trade: [
      'side',
      'pnl',
      'return_pct',
      'size',
      'entry',
      'exit',
      'exit_date',
      'entry_date',
      'strategy',
      'company',
    ],
    news_article: [],
    earnings_report: ['eps', 'revenue', 'report_when'],
    economic_event: ['actual', 'forecast', 'previous'],
  };
  const preferred =
    preferredByType[attachment.ref.type] ?? Object.keys(metrics);

  // טרייד: תמיד מציגים מספיק תוכן; ב־expand — כל המטריקות מה־snapshot
  let limit: number;
  if (attachment.ref.type === 'journal_trade') {
    limit = opts.expanded ? 8 : opts.compact ? 3 : 4;
  } else if (attachment.ref.type === 'earnings_report' || attachment.ref.type === 'economic_event') {
    // דוח: רווח למניה + הכנסות; דיווח: תוצאה / צפי / קודם
    limit = 4;
  } else {
    limit = opts.expanded ? 6 : opts.compact ? 2 : 3;
  }

  const items: MetricItem[] = [];
  for (const key of preferred) {
    if (items.length >= limit) break;
    const raw = metrics[key];
    if (raw == null || raw === '') continue;
    items.push({
      key,
      label: PREVIEW_METRIC_LABELS[key] ?? key,
      value: String(raw),
    });
  }

  // פרופיל: לא משלימים מכל המטריקות (הודעות ישנות עדיין נושאות top_holding)
  if (attachment.ref.type === 'person_profile') return items;

  if (items.length === 0 || (opts.expanded && items.length < Object.keys(metrics).length)) {
    for (const [key, raw] of Object.entries(metrics)) {
      if (items.length >= limit) break;
      if (raw == null || raw === '') continue;
      // שדות עזר לצבע / פס / דגל — לא מטריקות לתצוגה
      if (key === 'importance' || key === 'actual_vs' || key.endsWith('_surprise')) continue;
      if (items.some((i) => i.key === key)) continue;
      items.push({
        key,
        label: PREVIEW_METRIC_LABELS[key] ?? key,
        value: String(raw),
      });
    }
  }

  return items;
}

/** דוח: הפתעה מול הצפי (אחוזים) לערך — null אם אין */
function metricSurprise(attachment: ShareableAttachment, key: string): number | null {
  if (attachment.ref.type !== 'earnings_report') return null;
  const raw = attachment.preview.metrics?.[`${key}_surprise`];
  const n = typeof raw === 'number' ? raw : raw != null ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** דיווח כלכלי: צבע «תוצאה» מול התחזית — כמו ביומן */
function economicActualColor(
  attachment: ShareableAttachment,
  key: string,
  tokens: ReturnType<typeof useDesignTokens>,
): string | null {
  if (attachment.ref.type !== 'economic_event' || key !== 'actual') return null;
  const vs = Number(attachment.preview.metrics?.actual_vs);
  if (vs > 0) return tokens.colors.primary.main;
  if (vs < 0) return tokens.colors.text.danger;
  return null;
}

/** דיווח כלכלי: צבע חשיבות כמו ביומן — אדום (גבוהה) / כתום (בינונית) */
function economicImportanceColor(
  attachment: ShareableAttachment,
  tokens: ReturnType<typeof useDesignTokens>,
): string | null {
  if (attachment.ref.type !== 'economic_event') return null;
  const imp = attachment.preview.metrics?.importance;
  if (imp === 'high') return tokens.colors.danger.main;
  if (imp === 'medium') return IMPORTANCE_COLORS.medium;
  return null;
}

function surpriseColor(pct: number | null, tokens: ReturnType<typeof useDesignTokens>): string | null {
  if (pct == null || Math.abs(pct) < 0.05) return null;
  return pct > 0 ? tokens.colors.primary.main : tokens.colors.text.danger;
}

function metricValueColor(
  key: string,
  value: string,
  tokens: ReturnType<typeof useDesignTokens>
): string {
  if (key === 'pnl' || key === 'return_pct') {
    const trimmed = value.trim();
    if (/^[−\-]/.test(trimmed)) return tokens.colors.text.danger;
    if (trimmed.startsWith('+') || key === 'pnl') {
      return tokens.colors.primary.main;
    }
  }
  if (key === 'side') {
    const lower = value.toLowerCase();
    if (lower.includes('short')) return tokens.colors.text.danger;
    if (lower.includes('long')) return tokens.colors.primary.main;
  }
  return tokens.colors.text.primary;
}

function AvatarOrThumb({
  attachment,
  size,
  round,
  tokens,
}: {
  attachment: ShareableAttachment;
  size: number;
  round: boolean;
  tokens: ReturnType<typeof useDesignTokens>;
}) {
  const [failed, setFailed] = useState(false);
  const previewUri = attachment.preview.imageUrl?.trim() || null;
  const ticker =
    attachment.ref.type === 'journal_trade'
      ? attachment.ref.extras?.ticker || attachment.preview.title
      : null;
  const logoUri =
    !previewUri && ticker ? brandfetchTickerLogoUri(ticker) : null;
  const uri = !failed ? previewUri || logoUri : null;
  const radius = round
    ? size / 2
    : Math.max(tokens.borderRadius.lg, size * 0.28);

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: tokens.colors.background.tertiary,
        }}
        onError={() => setFailed(true)}
      />
    );
  }

  const initial =
    ((attachment.preview.title ?? '').toString().trim()[0] || '?').toUpperCase();

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        // צבעי הטופו (ניטרלי) — לא ירוק המותג
        backgroundColor: tokens.colors.background.tertiary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {attachment.ref.type === 'person_profile' ? (
        <Text
          style={{
            color: tokens.colors.text.primary,
            fontWeight: '700',
            fontSize: size * 0.38,
          }}
        >
          {initial}
        </Text>
      ) : (
        <Ionicons
          name={iconForType(attachment.ref.type)}
          size={size * 0.42}
          color={tokens.colors.text.secondary}
        />
      )}
    </View>
  );
}

/**
 * טרייד משותף — כרטיס בסגנון הטופו: כותרת (לוגו, סימבול, Long/Short) מול תשואה ו-P&L,
 * דיבידר, רשת 2×2 עם אייקונים (כניסה/יציאה/גודל/תאריך), ואסטרטגיה אם יש.
 * רוחב קבוע — בתוך בועה אין רוחב משלה.
 */
const TRADE_CARD_W = 264;

function TradeShareCard({
  attachment,
  onPress,
  style,
}: {
  attachment: ShareableAttachment;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const tokens = useDesignTokens();
  const { preview, ref } = attachment;
  const m = preview.metrics ?? {};
  const ticker = (ref.extras?.ticker || preview.title || '').toString().trim().toUpperCase();
  const isShort = String(preview.badge ?? '').toUpperCase() === 'SHORT';
  const up = tokens.colors.primary.main;
  const down = tokens.colors.text.danger;
  const signColor = (v: unknown) => (/^[−\-]/.test(String(v ?? '').trim()) ? down : up);
  const ret = m.return_pct != null ? String(m.return_pct) : null;
  const pnl = m.pnl != null ? String(m.pnl) : null;
  const resultColor = signColor(ret ?? pnl);

  const cells: Array<{ icon: keyof typeof Ionicons.glyphMap; label: string; value: string }> = [];
  if (m.entry != null) cells.push({ icon: 'enter-outline', label: i18n.t('auto.components__share__EntityEmbedCard.s1'), value: String(m.entry) });
  if (m.exit != null) cells.push({ icon: 'exit-outline', label: i18n.t('auto.components__share__EntityEmbedCard.s2'), value: String(m.exit) });
  if (m.size != null) cells.push({ icon: 'layers-outline', label: i18n.t('auto.components__share__EntityEmbedCard.s3'), value: String(m.size) });
  if (m.exit_date != null) cells.push({ icon: 'calendar-outline', label: i18n.t('auto.components__share__EntityEmbedCard.s4'), value: String(m.exit_date) });
  else if (m.entry_date != null) cells.push({ icon: 'calendar-outline', label: i18n.t('auto.components__share__EntityEmbedCard.s5'), value: String(m.entry_date) });
  const strategy = m.strategy != null && String(m.strategy).trim() ? String(m.strategy) : null;

  const cardStyles = tradeCardStyles;
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={() => {
        void HapticFeedback.selection();
        onPress?.();
      }}
      disabled={!onPress}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={`${ticker}, ${isShort ? 'Short' : 'Long'}${ret ? `, ${ret}` : ''}`}
    >
      <View style={[cardStyles.card, { backgroundColor: `${tokens.colors.text.primary}0F` }]}>
        <View style={cardStyles.header}>
          <View style={cardStyles.logo}>
            <TickerLogo symbol={ticker} size={40} borderRadius={12} />
          </View>
          <View style={cardStyles.headerText}>
            <Text style={[cardStyles.ticker, { color: tokens.colors.text.primary }]} numberOfLines={1}>
              {ticker}
            </Text>
            <View style={[cardStyles.sideChip, { backgroundColor: isShort ? down : up }]}>
              <Ionicons name={isShort ? 'trending-down' : 'trending-up'} size={11} color={PURE_WHITE} />
              <Text style={cardStyles.sideText}>{isShort ? 'Short' : 'Long'}</Text>
            </View>
          </View>
          {ret || pnl ? (
            <View style={cardStyles.result}>
              {ret ? <Text style={[cardStyles.resultMain, { color: resultColor }]}>{ret}</Text> : null}
              {pnl ? (
                <Text style={[ret ? cardStyles.resultSub : cardStyles.resultMain, { color: signColor(pnl) }]}>{pnl}</Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {cells.length ? (
          <>
            <View style={[cardStyles.divider, { backgroundColor: tokens.colors.border.divider }]} />
            <View style={cardStyles.grid}>
              {cells.map((c) => (
                <View key={c.label} style={cardStyles.cell}>
                  <View style={cardStyles.cellLabelRow}>
                    <Ionicons name={c.icon} size={13} color={tokens.colors.text.secondary} />
                    <Text style={[cardStyles.cellLabel, { color: tokens.colors.text.secondary }]}>{c.label}</Text>
                  </View>
                  <Text style={[cardStyles.cellValue, { color: tokens.colors.text.primary }]} numberOfLines={1}>
                    {c.value}
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {strategy ? (
          <>
            <View style={[cardStyles.divider, { backgroundColor: tokens.colors.border.divider }]} />
            <View style={cardStyles.footRow}>
              <Ionicons name="bulb-outline" size={14} color={tokens.colors.text.secondary} />
              <Text style={[cardStyles.footText, { color: tokens.colors.text.secondary }]} numberOfLines={2}>
                {strategy}
              </Text>
            </View>
          </>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const tradeCardStyles = StyleSheet.create({
  card: {
    direction: ROOT_DIR,
    width: TRADE_CARD_W,
    borderRadius: 16,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
  },
  logo: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: PURE_WHITE,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
    gap: 4,
  },
  ticker: {
    ...APP_TYPE.cardTitle,
    writingDirection: 'ltr',
  },
  sideChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sideText: {
    ...APP_TYPE.caption,
    fontWeight: '600',
    color: PURE_WHITE,
  },
  result: {
    alignItems: 'flex-start',
  },
  resultMain: {
    ...APP_TYPE.cardTitle,
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  resultSub: {
    ...APP_TYPE.caption,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  divider: {
    height: 1,
    marginHorizontal: 12,
  },
  grid: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    paddingVertical: 10,
    rowGap: 10,
  },
  cell: {
    width: '50%',
    alignItems: 'flex-end',
    gap: 2,
  },
  cellLabelRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
  },
  cellLabel: {
    ...APP_TYPE.caption,
  },
  cellValue: {
    ...APP_TYPE.cardSubtitle,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  footRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  footText: {
    flex: 1,
    ...APP_TYPE.cardSubtitle,
    textAlign: 'right',
    writingDirection: TEXT_DIR,
  },
});

export default function EntityEmbedCard({ attachment, onPress, compact, style }: Props) {
  if (attachment.ref.type === 'journal_trade') {
    return <TradeShareCard attachment={attachment} onPress={onPress} style={style} />;
  }
  return <EntityEmbedCardGeneric attachment={attachment} onPress={onPress} compact={compact} style={style} />;
}

function EntityEmbedCardGeneric({ attachment, onPress, compact, style }: Props) {
  const tokens = useDesignTokens();
  const isCompact = !!compact;
  const [expanded, setExpanded] = useState(false);
  const styles = useMemo(() => createStyles(tokens, isCompact), [tokens, isCompact]);
  const { preview, ref } = attachment;
  const isNews = ref.type === 'news_article';
  const isPerson = ref.type === 'person_profile';
  const isTrade = ref.type === 'journal_trade';
  const metrics = useMemo(
    () => pickMetrics(attachment, { compact: isCompact, expanded }),
    [attachment, isCompact, expanded]
  );
  const heroUri = isNews ? preview.imageUrl?.trim() || null : null;
  const avatarSize = isCompact ? (isTrade ? 48 : 44) : isTrade ? 60 : isPerson ? 56 : 52;
  const avatarRound = isPerson;
  const tradeTicker =
    (ref.extras?.ticker || preview.title || '').toString().trim().toUpperCase();
  const canNavigate = canOpenShareableEntity(attachment);
  const hasExtraTradeMetrics =
    isTrade &&
    Object.keys(preview.metrics ?? {}).length > (isCompact ? 3 : 4);

  const handlePress = () => {
    void HapticFeedback.selection();
    if (onPress) {
      onPress();
      return;
    }
    // טרייד: רק expand-in-place מה־snapshot — לא ניווט ליומן ישן
    if (isTrade) {
      if (hasExtraTradeMetrics) {
        setExpanded((v) => !v);
      }
      return;
    }
    if (canNavigate) {
      openShareableEntity(attachment);
    }
  };

  const directionBadge = isTrade
    ? String(preview.badge ?? '').toUpperCase()
    : '';
  const isShort = directionBadge === 'SHORT';
  const showDirectionChip = directionBadge === 'LONG' || isShort;
  const sideChipLabel = isShort ? 'Short' : 'Long';
  /** לטרייד — בלי משפט מטא (P&L/תשואה); רק צ׳יפ Long/Short */
  const isEconomic = ref.type === 'economic_event';
  // דיווח כלכלי: בלי «יומן כלכלי» / «ארה״ב» מתחת לשם — רק תאריך ושעה (גם בהודעות ששותפו קודם)
  const subtitleText = isTrade
    ? null
    : (isEconomic
        ? preview.subtitle?.replace(/^ארה["״]ב\s*·\s*/, '')
        : preview.subtitle
      )?.trim() || null;
  // חדשה: בלי «חדשות ·» — רק המקור (מוצג מתחת לתיאור, כמו בכרטיס החדשה)
  const typeLabel =
    !isTrade && !isEconomic && !isNews && preview.badge?.trim() ? preview.badge.trim() : null;
  const metaLine =
    [typeLabel, subtitleText].filter(Boolean).join(' · ') || null;
  const expandHint = isTrade && hasExtraTradeMetrics
    ? expanded
      ? i18n.t('auto.components__share__EntityEmbedCard.s6')
      : i18n.t('auto.components__share__EntityEmbedCard.s7')
    : null;

  const portfolioShareValue =
    isPerson && preview.metrics?.portfolio_value != null
      ? String(preview.metrics.portfolio_value)
      : null;
  const personInitial =
    (preview.title ?? '').trim()[0]?.toUpperCase() || '?';

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={handlePress}
      style={[styles.card, style]}
      accessibilityRole="button"
      accessibilityLabel={
        isTrade
          ? `${preview.title}, ${showDirectionChip ? sideChipLabel : ''}`
          : `${preview.title}${preview.subtitle ? `, ${preview.subtitle}` : ''}`
      }
      accessibilityState={isTrade ? { expanded } : undefined}
    >
      {heroUri ? (
        <View style={styles.heroWrap}>
          <Image
            source={{ uri: heroUri }}
            style={styles.heroImage}
            contentFit="cover"
          />
        </View>
      ) : null}

      {(() => {
        // דוח: פס צבע לפי ההפתעה ברווח למניה (אחרת בהכנסות) — כמו בדף הדיווחים
        const pct = metricSurprise(attachment, 'eps') ?? metricSurprise(attachment, 'revenue');
        // דוח: לפי ההפתעה; דיווח כלכלי: לפי החשיבות (כמו בכרטיסים בדפים)
        const color = surpriseColor(pct, tokens) ?? economicImportanceColor(attachment, tokens);
        return color ? <View pointerEvents="none" style={[styles.surpriseBar, { backgroundColor: color }]} /> : null;
      })()}
      <View style={styles.main}>
        <View style={styles.headerRow}>
          {!heroUri ? (
            isTrade && tradeTicker ? (
              <View style={styles.tradeLogoWrap}>
                <TickerLogo
                  symbol={tradeTicker}
                  size={avatarSize}
                  borderRadius={Math.round(avatarSize * 0.28)}
                />
              </View>
            ) : (
              <AvatarOrThumb
                attachment={attachment}
                size={avatarSize}
                round={avatarRound}
                tokens={tokens}
              />
            )
          ) : null}

          <View style={styles.headerText}>
            <View style={styles.titleRow}>
              <Text
                style={[styles.title, isTrade ? styles.tradeTitle : null]}
                numberOfLines={isNews ? 3 : 2}
              >
                {preview.title}
              </Text>
              {economicImportanceColor(attachment, tokens) ? (
                <Ionicons name="flag" size={15} color={economicImportanceColor(attachment, tokens)!} />
              ) : null}
              {showDirectionChip ? (
                <View
                  style={[
                    styles.sideChip,
                    isShort ? styles.sideChipShort : styles.sideChipLong,
                  ]}
                >
                  <Text
                    style={[
                      styles.sideChipText,
                      isShort ? styles.sideChipTextShort : styles.sideChipTextLong,
                    ]}
                  >
                    {sideChipLabel}
                  </Text>
                </View>
              ) : null}
            </View>
            {/* חדשה: התיאור צמוד לכותרת והמקור מתחתיו — אותם מרווחים כמו בכרטיס החדשה */}
            {isNews && preview.snippet ? (
              <Text style={[styles.snippet, styles.newsSnippet]} numberOfLines={2}>
                {preview.snippet}
              </Text>
            ) : null}
            {metaLine ? (
              <Text style={[styles.subtitle, isNews && styles.newsSource]} numberOfLines={1}>
                {metaLine}
              </Text>
            ) : null}
          </View>
        </View>

        {!isNews && preview.snippet ? (
          <Text style={styles.snippet} numberOfLines={isCompact ? 2 : 3}>
            {preview.snippet}
          </Text>
        ) : null}

        {isPerson ? (
          <PortfolioSharePreview
            compact={isCompact}
            portfolioValueLabel={portfolioShareValue}
            holdingsChart={preview.holdingsChart}
            avatarUrl={preview.imageUrl}
            userInitial={personInitial}
          />
        ) : null}

        {metrics.length > 0 ? (
          expanded && isTrade ? (
            <View style={styles.metricsGrid}>
              {metrics.map((m, i) => {
                const fullWidth =
                  metrics.length % 2 === 1 && i === metrics.length - 1;
                return (
                  <View
                    key={m.key}
                    style={[
                      styles.metricGridCell,
                      fullWidth ? styles.metricGridCellFull : null,
                    ]}
                  >
                    <Text style={styles.metricLabel} numberOfLines={1}>
                      {m.label}
                    </Text>
                    <Text
                      style={[
                        styles.metricValue,
                        styles.metricValueExpanded,
                        { color: metricValueColor(m.key, m.value, tokens) },
                      ]}
                      numberOfLines={2}
                    >
                      {m.value}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={styles.metricsRow}>
              {metrics.map((m, i) => (
                <React.Fragment key={m.key}>
                  {i > 0 ? <View style={styles.metricDivider} /> : null}
                  <View style={styles.metricCell}>
                    <Text style={styles.metricLabel} numberOfLines={1}>
                      {m.label}
                    </Text>
                    {/* כמו בדף הדיווחים: אחוז ההפתעה קטן משמאל לערך, באותה שורה */}
                    <View style={styles.metricValueRow}>
                      {(() => {
                        const pct = metricSurprise(attachment, m.key);
                        if (pct == null) return null;
                        return (
                          <Text
                            style={[
                              styles.metricSurprise,
                              { color: surpriseColor(pct, tokens) ?? tokens.colors.text.secondary },
                            ]}
                            numberOfLines={1}
                          >
                            {pct > 0 ? '+' : ''}
                            {pct.toFixed(1)}%
                          </Text>
                        );
                      })()}
                      <Text
                        style={[
                          styles.metricValue,
                          {
                            color:
                              surpriseColor(metricSurprise(attachment, m.key), tokens) ??
                              economicActualColor(attachment, m.key, tokens) ??
                              metricValueColor(m.key, m.value, tokens),
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {m.value}
                      </Text>
                    </View>
                  </View>
                </React.Fragment>
              ))}
            </View>
          )
        ) : null}

        {expandHint ? (
          <View style={styles.footer}>
            <Text style={styles.expandHint}>{expandHint}</Text>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={tokens.colors.text.secondary}
            />
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

function createStyles(
  tokens: ReturnType<typeof useDesignTokens>,
  compact: boolean
) {
  return StyleSheet.create({
    /**
     * Yoga הגלובלי הוא LTR. row-reverse שם אווטאר/טקסט לימין.
     * direction:'ltr' כאן מבודד מהורה rtl (קומפוז/ציוצים) — בלי היפוך כפול.
     */
    metricValueRow: {
      flexDirection: 'row',
      direction: 'ltr',
      alignItems: 'baseline',
      justifyContent: 'center',
      flexWrap: 'wrap',
    },
    metricSurprise: {
      ...APP_TYPE.caption,
      marginRight: 6,
      fontVariant: ['tabular-nums'],
    },
    surpriseBar: {
      position: 'absolute',
      right: 0,
      top: 12,
      bottom: 12,
      width: 3,
      borderTopLeftRadius: 2,
      borderBottomLeftRadius: 2,
      zIndex: 1,
    },
    card: {
      direction: 'ltr',
      overflow: 'hidden',
      borderRadius: UI_CARD_RADIUS,
      borderWidth: 0,
      backgroundColor: `${tokens.colors.text.primary}0F`,
    },
    heroWrap: {
      width: '100%',
      aspectRatio: 16 / 9,
      maxHeight: compact ? 160 : 200,
      backgroundColor: tokens.colors.background.tertiary,
      overflow: 'hidden',
      borderTopLeftRadius: UI_CARD_RADIUS,
      borderTopRightRadius: UI_CARD_RADIUS,
    },
    heroImage: {
      width: '100%',
      height: '100%',
      borderTopLeftRadius: UI_CARD_RADIUS,
      borderTopRightRadius: UI_CARD_RADIUS,
    },
    main: {
      paddingVertical: compact ? APP_LAYOUT.cardTitleToBodyGap : APP_LAYOUT.cardPadding,
      paddingHorizontal: APP_LAYOUT.cardPadding,
      gap: APP_LAYOUT.cardTitleToBodyGap,
    },
    headerRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 12,
    },
    tradeLogoWrap: {
      borderRadius: Math.round((compact ? 48 : 60) * 0.28),
      overflow: 'hidden',
      borderWidth: 0,
      backgroundColor: PURE_WHITE,
    },
    headerText: {
      flex: 1,
      minWidth: 0,
      gap: 0,
      alignItems: 'flex-end',
    },
    titleRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 8,
      flexWrap: 'wrap',
      width: '100%',
    },
    tradeTitle: {
      writingDirection: 'ltr',
    },
    /** צ׳יפ Long/Short — כמו TradeListCard */
    sideChip: {
      flexShrink: 0,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    sideChipLong: {
      backgroundColor: tokens.colors.primary.dim,
    },
    sideChipShort: {
      backgroundColor: `${tokens.colors.text.danger}2E`,
    },
    sideChipText: {
      ...APP_TYPE.cardMetricLabel,
      textAlign: 'center',
      writingDirection: 'ltr',
    },
    sideChipTextLong: {
      color: tokens.colors.primary.main,
    },
    sideChipTextShort: {
      color: tokens.colors.text.danger,
    },
    title: {
      flexShrink: 1,
      ...APP_TYPE.cardTitle,
      color: tokens.colors.text.primary,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    subtitle: {
      ...APP_TYPE.cardSubtitle,
      color: tokens.colors.text.secondary,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    newsSnippet: {
      width: '100%',
      marginTop: APP_LAYOUT.cardMetricLabelToValueGap,
    },
    newsSource: {
      ...APP_TYPE.caption,
      marginTop: APP_LAYOUT.stackGapSmall,
      color: tokens.colors.text.tertiary,
    },
    snippet: {
      ...APP_TYPE.cardSubtitle,
      color: tokens.colors.text.secondary,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    metricsRow: {
      flexDirection: 'row-reverse',
      alignItems: 'stretch',
      borderTopWidth: 1,
      borderTopColor: tokens.colors.border.divider,
      paddingTop: 4,
    },
    /** גריד 2 עמודות לטרייד מורחב — כמו TradeListCard, בלי דחיסה */
    metricsGrid: {
      flexDirection: 'row-reverse',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 12,
      columnGap: 8,
      width: '100%',
      paddingTop: APP_LAYOUT.cardTitleToBodyGap,
      borderTopWidth: 1,
      borderTopColor: tokens.colors.border.divider,
    },
    metricGridCell: {
      width: '47%',
      flexGrow: 0,
      flexShrink: 0,
      paddingVertical: 4,
      paddingHorizontal: 4,
      gap: 4,
      alignItems: 'center',
    },
    metricGridCellFull: {
      width: '100%',
      paddingTop: 4,
    },
    metricCell: {
      flex: 1,
      paddingVertical: 8,
      paddingHorizontal: 6,
      gap: APP_LAYOUT.cardMetricLabelToValueGap,
      alignItems: 'center',
      minWidth: 0,
    },
    metricDivider: {
      width: 1,
      marginVertical: 8,
      backgroundColor: tokens.colors.border.divider,
    },
    metricLabel: {
      ...APP_TYPE.cardMetricLabel,
      color: tokens.colors.text.secondary,
      writingDirection: TEXT_DIR,
      textAlign: 'center',
    },
    metricValue: {
      ...APP_TYPE.cardBody,
      fontWeight: APP_TYPE.cardTitle.fontWeight,
      writingDirection: 'ltr',
      textAlign: 'center',
    },
    metricValueExpanded: {},
    footer: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: 2,
      width: '100%',
      alignSelf: 'stretch',
    },
    expandHint: {
      ...APP_TYPE.caption,
      color: tokens.colors.text.secondary,
      writingDirection: TEXT_DIR,
      textAlign: 'right',
    },
  });
}
