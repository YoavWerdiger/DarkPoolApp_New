import i18n from '../../../lib/i18n';
import { LOGO_SIZE } from './WatchlistRow';
import { quoteRow } from '../watchlistTheme';
import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../../components/ui/appLayout';
import {
  appCardSubtitleStyle,
  appCardTitleStyle,
  appGroupLabelStyle,
  APP_TYPE,
} from '../../../components/ui/appType';
import UIButton from '../../../components/ui/UIButton';
import { EMPTY_STATE_CIRCLE, EMPTY_STATE_ICON } from '../../../components/ui/EmptyState';
import { TickerLogo } from '../../Portfolios/components/TickerLogo';
import { SUGGESTED_WATCHLIST_SYMBOLS } from '../../../services/watchlist/watchlistTypes';

import { PURE_BLACK } from '../../../components/ui/designTokensStatic';
type Props = {
  onAddPress: () => void;
  /** סימבולים שסומנו בהוספה המהירה — האישור בכפתור צף במסך */
  picked: string[];
  onTogglePick: (symbol: string) => void;
};

export function WatchlistEmpty({ onAddPress, picked, onTogglePick }: Props) {
  const tokens = useDesignTokens();
  const toggle = onTogglePick;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: { paddingBottom: APP_LAYOUT.stackGapSmall },
        hero: {
          alignItems: 'center',
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          paddingTop: APP_LAYOUT.sectionGap - APP_LAYOUT.stackGapSmall,
          paddingBottom: APP_LAYOUT.componentGap + APP_LAYOUT.stackGapSmall,
          borderBottomWidth: 1,
          borderBottomColor: tokens.colors.border.divider,
        },
        iconWrap: {
          // אותו עיגול ואייקון כמו EmptyState בכל האפליקציה
          width: EMPTY_STATE_CIRCLE,
          height: EMPTY_STATE_CIRCLE,
          borderRadius: EMPTY_STATE_CIRCLE / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.colors.background.cardSolid,
          marginBottom: APP_LAYOUT.componentGap,
        },
        title: {
          ...APP_TYPE.sectionTitle,
          color: tokens.colors.text.primary,
          textAlign: 'center',
        },
        subtitle: {
          ...APP_TYPE.body,
          marginTop: APP_LAYOUT.cardTitleToBodyGap,
          color: tokens.colors.text.secondary,
          textAlign: 'center',
        },
        cta: {
          marginTop: APP_LAYOUT.componentGap,
          alignSelf: 'center',
        },
        suggestHeader: {
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          paddingTop: APP_LAYOUT.componentGap,
        },
        suggestLabel: {
          ...appGroupLabelStyle,
          color: tokens.colors.text.secondary,
        },
        // אותן מידות כמו שורה ברשימה (WatchlistRow): ריפוד, גובה, לוגו וטקסט
        suggestRow: {
          ...quoteRow,
          paddingVertical: APP_LAYOUT.cardTitleToBodyGap,
          minHeight: 52,
        },
        suggestDivider: {
          borderBottomWidth: 1,
          borderBottomColor: tokens.colors.border.divider,
        },
        suggestLogo: {
          marginLeft: 12,
        },
        suggestText: {
          flex: 1,
          alignItems: 'flex-end',
          minWidth: 0,
        },
        suggestSymbol: {
          ...APP_TYPE.cardSubtitle,
          fontWeight: APP_TYPE.cardTitle.fontWeight,
          textAlign: 'right',
          writingDirection: 'ltr',
          color: tokens.colors.text.primary,
        },
        suggestName: {
          ...APP_TYPE.caption2,
          textAlign: 'right',
          color: tokens.colors.text.secondary,
        },
        finishWrap: {
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          paddingTop: APP_LAYOUT.componentGap,
        },
        addChip: {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: 4,
          height: 28,
          paddingHorizontal: 12,
          borderRadius: 14,
          backgroundColor: tokens.colors.background.cardSolid,
        },
        addHint: {
          ...APP_TYPE.cardMetricLabel,
          color: tokens.colors.text.primary,
        },
      }),
    [tokens]
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.hero}>
        <View style={styles.iconWrap}>
          <Ionicons name="eye-outline" size={EMPTY_STATE_ICON} color={tokens.colors.text.secondary} />
        </View>
        <Text style={styles.title}>{i18n.t('auto.screens__Watchlist__components__WatchlistEmpty.s1')}</Text>
        <Text style={styles.subtitle}>{i18n.t('auto.screens__Watchlist__components__WatchlistEmpty.s2')}</Text>
        <UIButton
          title={i18n.t('auto.screens__Watchlist__components__WatchlistEmpty.s3')}
          variant="primary"
          icon="add"
          iconPosition="right"
          style={styles.cta}
          onPress={onAddPress}
        />
      </View>

      <View style={styles.suggestHeader}>
        <Text style={styles.suggestLabel}>{i18n.t('auto.screens__Watchlist__components__WatchlistEmpty.s4')}</Text>
      </View>
      {SUGGESTED_WATCHLIST_SYMBOLS.slice(0, 6).map((s, index, list) => {
        const on = picked.includes(s.symbol);
        return (
        <TouchableOpacity
          key={s.symbol}
          style={[styles.suggestRow, index < list.length - 1 && styles.suggestDivider]}
          onPress={() => toggle(s.symbol)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: on }}
        >
          <View style={styles.suggestLogo}>
            <TickerLogo symbol={s.symbol} size={LOGO_SIZE} />
          </View>
          <View style={styles.suggestText}>
            <Text style={styles.suggestSymbol}>{s.symbol}</Text>
            <Text style={styles.suggestName}>{s.name}</Text>
          </View>
          <View style={[styles.addChip, on && { backgroundColor: tokens.colors.primary.main }]}>
            <Ionicons name={on ? 'checkmark' : 'add'} size={14} color={on ? PURE_BLACK : tokens.colors.text.primary} />
            <Text style={[styles.addHint, on && { color: PURE_BLACK }]}>{on ? i18n.t('auto.screens__Watchlist__components__WatchlistEmpty.s5') : i18n.t('auto.screens__Watchlist__components__WatchlistEmpty.s6')}</Text>
          </View>
        </TouchableOpacity>
        );
      })}
    </View>
  );
}
