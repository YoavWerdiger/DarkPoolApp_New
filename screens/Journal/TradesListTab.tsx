import i18n from '../../lib/i18n';
import { legacyAlert } from '../../utils/appDialog';
import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { SlidingPillGroup, DAY_DIVIDER_PILL_MIN_HEIGHT } from '../../components/ui/DayDividerPill';
import { SkeletonBox, SkeletonLine } from '../../components/ui/SkeletonLoader';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabase';
import ExportTradeImage from '../../components/Journal/ExportTradeImage';
import { HapticFeedback } from '../../utils/hapticFeedback';
import type { Trade } from './tradeTypes';
import { TradeListCard, TradeListCardSkeleton, createTradeCardStyles } from './TradeListCard';
import type { JournalStackParamList } from '../../navigation/JournalStack';
import UICard from '../../components/ui/UICard';
import { DayDividerPill } from '../../components/ui/DayDividerPill';
import { queryClient } from '../../lib/queryClient';
import { appQueryKeys } from '../../lib/appQueryKeys';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  JOURNAL_LAYOUT,
  JOURNAL_TYPE,
  journalBodyTextStyle,
  journalCardMetricLabelStyle,
  journalCardMetricValueSecondaryStyle,
  journalPhysicalRightText,
  journalRow,
  journalRtlContent,
  journalSectionTitleStyle,
} from './journalLayout';
import { FlashList } from '@shopify/flash-list';
import { whiteAlpha } from '../../components/ui/designTokensStatic';

import { formatDate } from '../../utils/format/date';
export type { Trade } from './tradeTypes';

type Nav = NativeStackNavigationProp<JournalStackParamList, 'JournalMain'>;
type FilterId = 'all' | 'long' | 'short' | 'win' | 'loss' | string;
const BASE_FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all', label: i18n.t('auto.screens__Journal__TradesListTab.s1') },
  { id: 'long', label: 'Long' },
  { id: 'short', label: 'Short' },
  { id: 'win', label: 'Win ✓' },
  { id: 'loss', label: 'Loss ✗' },
];

export default function TradesListTab() {
  const DesignTokens = useDesignTokens();
  const { user } = useAuth();
  const navigation = useNavigation<Nav>();
  // TradingScreen חותך את התוכן מעל ה-safe area — כאן רק מרווח קטן (+ מקום לכפתור «הוסף טרייד»)
  const mainTabsHeight = 12;
  // זריעה אופטימית מה-cache (נטען מהדיסק בהפעלה קרה) — רינדור מיידי
  const [trades, setTrades] = useState<Trade[]>(
    () => queryClient.getQueryData<Trade[]>(appQueryKeys.trades(user?.id ?? 'anon')) ?? []
  );
  const [loading, setLoading] = useState(
    () => !queryClient.getQueryData<Trade[]>(appQueryKeys.trades(user?.id ?? 'anon'))
  );
  const [shareTrade, setShareTrade] = useState<Trade | null>(null);
  const [showExportImage, setShowExportImage] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterId>('all');
  const styles = useMemo(() => createStyles(DesignTokens, mainTabsHeight), [DesignTokens, mainTabsHeight]);
  const tradeCardStyles = useMemo(() => createTradeCardStyles(DesignTokens), [DesignTokens]);

  const loadTrades = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('trades')
        .select('*')
        .eq('user_id', user.id)
        .order('exit_date', { ascending: false });

      if (error) throw error;
      setTrades(data || []);
      queryClient.setQueryData(appQueryKeys.trades(user.id), data || []);
    } catch (error: any) {
      legacyAlert(i18n.t('auto.screens__Journal__TradesListTab.s2'), i18n.t('auto.screens__Journal__TradesListTab.s3'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void loadTrades();
    }, [loadTrades])
  );

  const handleDeleteTrade = useCallback(
    (tradeId: string) => {
      legacyAlert(
        i18n.t('auto.screens__Journal__TradesListTab.s4'),
        i18n.t('auto.screens__Journal__TradesListTab.s5'),
        [
          { text: i18n.t('auto.screens__Journal__TradesListTab.s6'), style: 'cancel' },
          {
            text: i18n.t('auto.screens__Journal__TradesListTab.s7'),
            style: 'destructive',
            onPress: async () => {
              try {
                const { error } = await supabase
                  .from('trades')
                  .delete()
                  .eq('id', tradeId)
                  .eq('user_id', user?.id);

                if (error) throw error;
                void HapticFeedback.impactLight();
                void loadTrades();
              } catch {
                legacyAlert(i18n.t('auto.screens__Journal__TradesListTab.s2'), i18n.t('auto.screens__Journal__TradesListTab.s8'));
              }
            },
          },
        ]
      );
    },
    [user?.id, loadTrades]
  );


  const formatCurrencyWithColor = (value: number) => {
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
    return formatted;
  };

  const openShareForTrade = useCallback((item: Trade) => {
    // שיתוף טרייד לצ׳אט / לציוצים הוסר — רק שיתוף כתמונה
    setShareTrade(item);
    setShowExportImage(true);
  }, []);

  const renderTrade = useCallback(
    ({ item }: { item: Trade }) => (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => {
          void HapticFeedback.impactLight();
          navigation.navigate('TradeDetail', { tradeId: item.id });
        }}
      >
        <TradeListCard
          item={item}
          styles={tradeCardStyles}
          onShare={openShareForTrade}
          onDelete={handleDeleteTrade}
          formatDate={formatDate}
          formatUsd={formatCurrencyWithColor}
        />
      </TouchableOpacity>
    ),
    [tradeCardStyles, handleDeleteTrade, openShareForTrade, navigation]
  );

  const q = searchQuery.trim().toLowerCase();
  const filteredTrades = useMemo(() => {
    let result = trades;
    if (q) result = result.filter((t) => t.symbol.toLowerCase().includes(q));
    switch (activeFilter) {
      case 'long': result = result.filter((t) => t.direction === 'long'); break;
      case 'short': result = result.filter((t) => t.direction === 'short'); break;
      case 'win': result = result.filter((t) => t.pnl >= 0); break;
      case 'loss': result = result.filter((t) => t.pnl < 0); break;
      default:
        if (activeFilter !== 'all') {
          result = result.filter((t) => t.strategy_name === activeFilter);
        }
        break;
    }
    return result;
  }, [trades, q, activeFilter]);

  // Unique strategy names
  const strategyFilters = useMemo(() => {
    const names = Array.from(
      new Set(trades.map((t) => t.strategy_name).filter((n): n is string => !!n))
    );
    return names.map((n) => ({ id: n, label: `⚡ ${n}` }));
  }, [trades]);

  const allFilters = useMemo(
    () => [...BASE_FILTERS, ...strategyFilters],
    [strategyFilters]
  );

  // Summary KPIs — computed on filteredTrades so KPIs match what's visible
  const summary = useMemo(() => {
    if (filteredTrades.length === 0) return null;
    const wins = filteredTrades.filter((t) => t.pnl >= 0);
    const totalPnl = filteredTrades.reduce((s, t) => s + t.pnl, 0);
    const winRate = (wins.length / filteredTrades.length) * 100;
    const avgWin =
      wins.length > 0 ? wins.reduce((s, t) => s + t.pnl, 0) / wins.length : 0;
    const losses = filteredTrades.filter((t) => t.pnl < 0);
    const avgLoss =
      losses.length > 0 ? Math.abs(losses.reduce((s, t) => s + t.pnl, 0) / losses.length) : 0;
    const profitFactor = avgLoss > 0 ? avgWin / avgLoss : null;
    return { totalPnl, winRate, totalTrades: filteredTrades.length, wins: wins.length, profitFactor };
  }, [filteredTrades]);


  const placeholderColor = whiteAlpha(0.4);
  const pnlColor =
    summary && summary.totalPnl >= 0
      ? DesignTokens.colors.primary.main
      : DesignTokens.colors.text.danger;

  const listHeader = (
    <View>
      {/* Summary */}
      {summary ? (
        <UICard
          variant="soft"
          padding="md"
          style={{ marginBottom: JOURNAL_LAYOUT.cardStackGap }}
        >
          <View
            style={{
              ...journalRow,
              alignItems: 'flex-start',
              gap: JOURNAL_LAYOUT.cardStackGap,
            }}
          >
            {(
              [
                { label: 'P&L כולל', value: `${summary.totalPnl >= 0 ? '+' : '-'}$${Math.abs(summary.totalPnl).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`, color: pnlColor },
                { label: 'Win Rate', value: `${summary.winRate.toFixed(0)}%`, color: summary.winRate >= 50 ? DesignTokens.colors.primary.main : DesignTokens.colors.text.danger },
                { label: 'טריידים', value: String(summary.totalTrades), color: DesignTokens.colors.text.primary },
                ...(summary.profitFactor != null
                  ? [{
                      label: 'Profit F.',
                      value: summary.profitFactor.toFixed(1),
                      color: summary.profitFactor >= 1 ? DesignTokens.colors.primary.main : DesignTokens.colors.text.danger,
                    }]
                  : []),
              ] as const
            ).map((cell) => (
              <View
                key={cell.label}
                style={{
                  flex: 1,
                  minWidth: 0,
                  alignItems: 'center',
                  gap: JOURNAL_LAYOUT.cardMetricLabelToValueGap,
                }}
              >
                <Text
                  style={{
                    ...journalCardMetricLabelStyle,
                    color: DesignTokens.colors.text.secondary,
                    textAlign: 'center',
                    includeFontPadding: false,
                  }}
                  numberOfLines={1}
                >
                  {cell.label}
                </Text>
                <Text
                  style={{
                    ...journalCardMetricValueSecondaryStyle,
                    color: cell.color,
                    textAlign: 'center',
                    writingDirection: 'ltr',
                    includeFontPadding: false,
                  }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {cell.value}
                </Text>
              </View>
            ))}
          </View>
        </UICard>
      ) : null}

      {/* Filter chips */}
      {/* מחוון מחליק — כמו בורר האינטרוולים */}
      <SlidingPillGroup
        scroll
        options={allFilters}
        value={activeFilter}
        onChange={setActiveFilter}
        contentContainerStyle={{ ...journalRow, gap: 8, paddingBottom: 10 }}
      />
    </View>
  );

  return (
    <View style={[styles.container, styles.rtlRoot]}>
      <View style={styles.searchSection}>
        <View accessibilityRole="search">
        <DayDividerPill
          style={[styles.searchPill, { backgroundColor: DesignTokens.colors.background.cardSolid }]}
          contentContainerStyle={styles.searchPillContent}
          accessibilityLabel={i18n.t('auto.screens__Journal__TradesListTab.s9')}
        >
          <View style={styles.searchLeadingIcon} pointerEvents="none" accessibilityElementsHidden>
            <Ionicons
              name="search"
              size={20}
              color={DesignTokens.colors.text.tertiary}
            />
          </View>
          <TextInput
            style={styles.searchInput}
            placeholder={i18n.t('auto.screens__Journal__TradesListTab.s10')}
            placeholderTextColor={placeholderColor}
            value={searchQuery}
            onChangeText={setSearchQuery}
            textAlign="right"
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="characters"
            clearButtonMode="never"
            accessibilityLabel={i18n.t('auto.screens__Journal__TradesListTab.s9')}
          />
          {q.length > 0 ? (
            <TouchableOpacity
              onPress={() => {
                void HapticFeedback.selection();
                setSearchQuery('');
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.clearSearchBtn}
              accessibilityRole="button"
              accessibilityLabel={i18n.t('auto.screens__Journal__TradesListTab.s11')}
            >
              <Ionicons
                name="close-circle"
                size={22}
                color={DesignTokens.colors.text.secondary}
              />
            </TouchableOpacity>
          ) : null}
        </DayDividerPill>
        </View>
      </View>

      {loading && trades.length === 0 ? (
        // שלד באותו מקום ובאותה גאומטריה כמו הרשימה: מתחת לחיפוש (שנשאר קבוע), כרטיס סיכום,
        // שורת מסננים וכרטיסי טרייד מאותם סגנונות — התוכן נכנס לתוך הצורות ולא קופץ ממרכז המסך
        <View style={styles.listWrap} pointerEvents="none">
          <View style={styles.listContent}>
            <UICard variant="soft" padding="md" style={{ marginBottom: JOURNAL_LAYOUT.cardStackGap }}>
              <View style={{ ...journalRow, alignItems: 'flex-start', gap: JOURNAL_LAYOUT.cardStackGap }}>
                {[0, 1, 2, 3].map((i) => (
                  <View key={i} style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: JOURNAL_LAYOUT.cardMetricLabelToValueGap }}>
                    <SkeletonLine lineHeight={journalCardMetricLabelStyle.lineHeight as number} width={40} align="center" />
                    <SkeletonLine lineHeight={journalCardMetricValueSecondaryStyle.lineHeight as number} width={52} align="center" />
                  </View>
                ))}
              </View>
            </UICard>
            <View style={{ ...journalRow, gap: 8, paddingBottom: 10 }}>
              {[56, 64, 52, 60].map((w, i) => (
                <SkeletonBox key={i} width={w} height={DAY_DIVIDER_PILL_MIN_HEIGHT} borderRadius={999} />
              ))}
            </View>
            {[0, 1, 2].map((i) => (
              <TradeListCardSkeleton key={i} styles={tradeCardStyles} />
            ))}
          </View>
        </View>
      ) : filteredTrades.length === 0 ? (
        <EmptyState
          icon="document-outline"
          title={trades.length === 0 ? i18n.t('auto.screens__Journal__TradesListTab.s12') : i18n.t('auto.screens__Journal__TradesListTab.s14')}
          subtitle={trades.length === 0 ? i18n.t('auto.screens__Journal__TradesListTab.s13') : i18n.t('auto.screens__Journal__TradesListTab.s15')}
        />
      ) : (
        <Animated.View entering={FadeIn.duration(180)} style={styles.listWrap}>
          <FlashList
            data={filteredTrades}
            ListHeaderComponent={listHeader}

            renderItem={renderTrade}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[styles.listContent, { paddingBottom: mainTabsHeight + 100 }]}
            showsVerticalScrollIndicator={true}
          />
        </Animated.View>
      )}


      <ExportTradeImage
        trade={shareTrade}
        visible={showExportImage && !!shareTrade}
        onClose={() => {
          setShowExportImage(false);
          setShareTrade(null);
        }}
      />

    </View>
  );
}

const createStyles = (tokens: ReturnType<typeof useDesignTokens>, mainTabsHeight: number) => StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
  rtlRoot: {
    ...journalRtlContent,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    ...journalBodyTextStyle,
    color: tokens.colors.text.secondary,
    textAlign: 'center',
  },
  searchSection: {
    marginHorizontal: tokens.layout?.screenPadding ?? 20,
    marginTop: tokens.spacing.xs,
    marginBottom: tokens.spacing.md,
  },
  searchPill: {
    width: '100%',
    minHeight: 50,
    borderRadius: tokens.borderRadius['3xl'],
  },
  searchPillContent: {
    ...journalRow,
    alignItems: 'center',
    minHeight: 50,
    paddingVertical: 4,
    paddingHorizontal: 4,
    paddingLeft: 10,
    gap: 4,
  },
  searchLeadingIcon: {
    paddingHorizontal: 6,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    ...journalPhysicalRightText,
    fontSize: JOURNAL_TYPE.body.fontSize,
    fontWeight: JOURNAL_TYPE.body.fontWeight,
    lineHeight: JOURNAL_TYPE.body.lineHeight,
    color: tokens.colors.text.primary,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  clearSearchBtn: {
    padding: 4,
    flexShrink: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listWrap: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    paddingHorizontal: tokens.layout?.screenPadding ?? 20,
    paddingTop: 0,
  },
  emptyContainer: {
    flex: 1,
    minHeight: 200,
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingHorizontal: tokens.spacing.xl,
    paddingTop: tokens.spacing['3xl'],
    paddingBottom: mainTabsHeight + 100,
    gap: tokens.spacing.md,
  },
  emptyText: {
    ...journalSectionTitleStyle,
    color: tokens.colors.text.primary,
    textAlign: 'center',
  },
  emptySubtext: {
    ...journalBodyTextStyle,
    color: tokens.colors.text.secondary,
    textAlign: 'center',
  },
});

