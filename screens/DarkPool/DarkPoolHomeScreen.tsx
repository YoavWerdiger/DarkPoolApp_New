import { UI_DIR } from '../../lib/i18n/direction';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { useCollapsingPage } from '../../components/ui/CollapsingTitleBar';
import i18n from '../../lib/i18n';
import { runAfterInteractions } from '../../utils/runAfterInteractions';
/**
 * טאב פיד — עסקאות ממוזגות (קונגרס + Form 4).
 * גילוי לוויתנים בטאב גילוי; מעקב בטאב מעקב.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DarkPoolSectionTabs } from './components/DarkPoolSectionTabs';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { ScreenChrome } from '../../components/ui/ScreenChrome';
import { MainDrawerScreenHeader } from '../../components/ui/MainDrawerScreenHeader';
import { DayNavBlurButton, DRAWER_MENU_BUTTON_SIZE } from '../../components/ui/DayNavBlurButton';
import UICard from '../../components/ui/UICard';
import { DayDividerPill, DayDividerSlidingLayer } from '../../components/ui/DayDividerPill';
import { useSlidingIndicator } from '../../components/ui/SlidingIndicator';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { curatedCeoPortraitUrl } from './utils/executivePortraitUrls';
import {
  dispatchOpenMainDrawer,
  type DrawerParentNavigation,
} from '../../navigation/mainDrawerNav';
import type { DarkPoolTabParamList } from '../../navigation/DarkPoolTabs';
import { HapticFeedback, triggerDrawerMenuHaptic } from '../../utils/hapticFeedback';
import { useDarkPoolTabBarHeight } from '../../hooks/useDarkPoolTabBarHeight';
import { useDarkPoolStackNav } from './hooks/useDarkPoolStackNav';
import { CongressTradeCard } from './components/CongressTradeCard';
import { InsiderTradeCard } from './components/InsiderTradeCard';
import { DarkPoolTradeFeedCardSkeleton } from './components/DarkPoolTradeFeedCard';
import {
  FEED_LIST_CHIPS_TO_CARDS,
  FEED_LIST_GUTTER,
  FEED_LIST_TITLE_TO_CHIPS,
} from './components/darkPoolFeedCardStyles';
import { useCongressFeed } from '../../hooks/useCongressFeed';
import { useDarkPoolInsiderFeed } from '../../hooks/useDarkPoolInsiderFeed';
import { useFeedQuotesCache } from '../../hooks/useFeedQuotesCache';
import type { CongressTradeFeedItem } from './utils/congressFeedCalc';
import type { InsiderTradeFeedItem } from './utils/insiderFeedCalc';
import { DARK_POOL_FEED_LIMIT } from '../../types/darkpool.types';
import { prefetchTickerLogos } from '../../utils/prefetchTickerLogos';
import { prefetchPersonPortfolio } from '../../services/darkpool/prefetchPersonPortfolio';
import {
  DARK_POOL_TYPE,
  darkPoolPhysicalRightText,
  darkPoolRtlContent,
  darkPoolSectionTitleStyle,
  darkPoolTransparentFill,
} from './darkPoolLayout';
import {
  congressTradeDetailParams,
  insiderTradeDetailParams,
} from './utils/tradeDetailParams';
import {
  FEED_RECENT_KIND_CHIPS,
  FEED_RECENT_KIND_DEFAULT,
  matchesFeedRecentKind,
  type FeedRecentKind,
} from './utils/feedRecentKind';
import { useDrawerSwipeGuard } from '../../hooks/useDrawerSwipeGuard';
import { RtlHorizontalScroll } from '../../components/ui/RtlHorizontalScroll';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import { EmptyState } from '../../components/ui/EmptyState';
import InvestmentDisclaimer from '../../components/legal/InvestmentDisclaimer';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';

const FEED_INITIAL_RENDER = 8;
const FEED_MAX_BATCH = 6;
const FEED_WINDOW_SIZE = 7;

type FeedRow =
  | { kind: 'congress'; key: string; sortAt: number; item: CongressTradeFeedItem }
  | { kind: 'insider'; key: string; sortAt: number; item: InsiderTradeFeedItem };

export default function DarkPoolHomeScreen() {
  const refreshRing = useRefreshRing();
  const drawerGuard = useDrawerSwipeGuard();
  const tokens = useDesignTokens();
  const navigation = useDarkPoolStackNav();
  const tabNav = useNavigation<BottomTabNavigationProp<DarkPoolTabParamList>>();
  const bottomPad = useDarkPoolTabBarHeight();

  const [recentKind, setRecentKind] = useState<FeedRecentKind>(FEED_RECENT_KIND_DEFAULT);
  const kindIndicator = useSlidingIndicator<FeedRecentKind>(recentKind);
  const congress = useCongressFeed(DARK_POOL_FEED_LIMIT, true);
  const insiders = useDarkPoolInsiderFeed({
    tab: 'all',
    limit: DARK_POOL_FEED_LIMIT,
    enabled: true,
  });
  // Observer + extraData: ציטוט שנכתב לקאש מחליף «—» בלי קפיצת גובה
  const feedQuotes = useFeedQuotesCache();

  useEffect(() => {
    const tickers = Array.from(
      new Set([
        ...congress.trades.map((t) => t.trade.ticker),
        ...insiders.trades.map((t) => t.trade.ticker),
      ])
    )
      .filter((ticker): ticker is string => typeof ticker === 'string' && ticker.trim().length > 0)
      .slice(0, 60);
    const task = runAfterInteractions(() => {
      prefetchTickerLogos(tickers);
    });
    return () => task.cancel();
  }, [congress.trades, insiders.trades]);

  const loading =
    (congress.loading && congress.trades.length === 0) ||
    (insiders.loading && insiders.trades.length === 0);

  const refreshing = congress.refreshing || insiders.refreshing;

  const openDrawer = useCallback(() => {
    void triggerDrawerMenuHaptic();
    try {
      dispatchOpenMainDrawer(navigation as unknown as DrawerParentNavigation);
    } catch {
      /* noop */
    }
  }, [navigation]);

  const openPolitician = useCallback(
    (politicianId: string, name?: string, image?: string | null) => {
      prefetchPersonPortfolio({
        id: politicianId,
        kind: 'politician',
        nameHint: name,
      });
      navigation.navigate('DarkPoolInvestor', {
        id: politicianId,
        kind: 'politician',
        nameHint: name,
        imageHint: image,
      });
    },
    [navigation]
  );

  const openInsider = useCallback(
    (personId: string, name: string, ticker: string, image?: string | null) => {
      prefetchPersonPortfolio({
        id: personId,
        kind: 'insider',
        ticker,
        nameHint: name,
      });
      navigation.navigate('DarkPoolInvestor', {
        id: personId,
        kind: 'insider',
        ticker,
        nameHint: name,
        imageHint: image,
      });
    },
    [navigation]
  );

  const openCongressTradeDetail = useCallback(
    (trade: CongressTradeFeedItem['trade']) => {
      navigation.navigate('DarkPoolTradeDetail', congressTradeDetailParams(trade));
    },
    [navigation]
  );

  const openInsiderTradeDetail = useCallback(
    (trade: InsiderTradeFeedItem['trade']) => {
      navigation.navigate('DarkPoolTradeDetail', insiderTradeDetailParams(trade));
    },
    [navigation]
  );

  const goExplore = useCallback(() => {
    void HapticFeedback.selection();
    tabNav.navigate('DarkPoolExplore');
  }, [tabNav]);

  const handleRefresh = useCallback(() => {
    void congress.refetch();
    void insiders.refetch();
  }, [congress, insiders]);

  const feedRows = useMemo((): FeedRow[] => {
    const rows: FeedRow[] = [];
    congress.trades.forEach((item, index) => {
      const t = item.trade;
      rows.push({
        kind: 'congress',
        key: `c:${t.id}:${t.filed_at}:${index}`,
        sortAt: Date.parse(t.filed_at || t.transaction_date || '') || 0,
        item,
      });
    });
    insiders.trades.forEach((item) => {
      const t = item.trade;
      rows.push({
        kind: 'insider',
        key: `i:${t.source}-${t.id}`,
        sortAt: Date.parse(t.filed_at || t.transaction_date || '') || 0,
        item,
      });
    });
    rows.sort((a, b) => b.sortAt - a.sortAt);
    return rows;
  }, [congress.trades, insiders.trades]);

  const visibleRows = useMemo(
    () => feedRows.filter((row) => matchesFeedRecentKind(row.kind, recentKind)),
    [feedRows, recentKind]
  );

  const styles = useMemo(() => createStyles(tokens, bottomPad), [tokens, bottomPad]);
  const error = congress.error || insiders.error;

  const renderItem: ListRenderItem<FeedRow> = useCallback(
    ({ item: row }) =>
      row.kind === 'congress' ? (
        <CongressTradeCard
          item={row.item}
          onPersonPress={(pid) => {
            const t = row.item.trade;
            openPolitician(pid, t.politician_name, t.politician_image_url);
          }}
          onDetailPress={() => openCongressTradeDetail(row.item.trade)}
        />
      ) : (
        <InsiderTradeCard
          item={row.item}
          onPersonPress={(personId, name) =>
            openInsider(
              personId,
              name,
              row.item.trade.ticker,
              curatedCeoPortraitUrl(personId)
            )
          }
          onDetailPress={() => openInsiderTradeDetail(row.item.trade)}
        />
      ),
    [openPolitician, openInsider, openCongressTradeDetail, openInsiderTradeDetail]
  );

  const keyExtractor = useCallback((row: FeedRow) => row.key, []);

  const listHeader = useMemo(
    () => (
      <View style={styles.listHeader}>
        <View style={styles.tradesHead}>
          <RtlHorizontalScroll
            horizontal
            {...drawerGuard}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.kindChipRow}
            accessibilityRole="tablist"
          >
            {FEED_RECENT_KIND_CHIPS.map((chip) => {
              const active = recentKind === chip.id;
              return (
                // מחוון מחליק — אותו מושן כמו בורר האינטרוולים
                <View key={chip.id} onLayout={kindIndicator.onItemLayout(chip.id)}>
                  <DayDividerPill
                    selected={kindIndicator.visualSelected === chip.id}
                    instantSelection
                    haptic={!active}
                    onPress={() => setRecentKind(chip.id)}
                    accessibilityLabel={chip.label}
                  >
                    {chip.label}
                  </DayDividerPill>
                </View>
              );
            })}
            <DayDividerSlidingLayer
              indicator={kindIndicator}
              labelOf={(id) => FEED_RECENT_KIND_CHIPS.find((c) => c.id === id)?.label ?? ''}
            />
          </RtlHorizontalScroll>
        </View>

        {error ? (
          <UICard variant="soft" padding="md" style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </UICard>
        ) : null}
      </View>
    ),
    [styles, error, recentKind, kindIndicator]
  );

  const listEmpty = useMemo(() => {
    // בטעינה: כרטיסי שלד במקום הכרטיסים, מתחת לצ'יפים האמיתיים — לא מצב «ריק»
    if (loading) {
      return (
        <View pointerEvents="none">
          {[0, 1, 2, 3, 4].map((i) => (
            <DarkPoolTradeFeedCardSkeleton key={i} variant={i} />
          ))}
        </View>
      );
    }
    return (
      <EmptyState icon="pulse-outline" title={i18n.t('auto.screens__DarkPool__DarkPoolHomeScreen.s1')} subtitle={i18n.t('auto.screens__DarkPool__DarkPoolHomeScreen.s2')} />
    );
  }, [loading, styles]);

  // Collapsing large title (community pattern)
  const collapse = useCollapsingPage(i18n.t('auto.screens__DarkPool__DarkPoolHomeScreen.s3'), {
    actions: (
      <DayNavBlurButton
                    onPress={goExplore}
                    glassIntensity="subtle"
                    size={DRAWER_MENU_BUTTON_SIZE}
                    accessibilityLabel={i18n.t('auto.screens__DarkPool__DarkPoolHomeScreen.s4')}
                  >
                    <Ionicons name="search" size={22} color={tokens.colors.text.primary} />
                  </DayNavBlurButton>
    ),
    listener: refreshRing.onScroll,
  });
  const listHeaderWithTitle = (
    <View>
      <View style={{ marginHorizontal: -APP_LAYOUT.screenPaddingHorizontal, marginTop: -6 }}>{collapse.header}</View>
      <View style={{ marginHorizontal: -APP_LAYOUT.screenPaddingHorizontal, marginTop: APP_LAYOUT.stackGapSmall }}>
        <DarkPoolSectionTabs />
      </View>
      {listHeader}
    </View>
  );

  return (
    <ScreenChrome rtl>
      <SafeAreaView style={[styles.safe, darkPoolTransparentFill]} edges={[]}>

        {/* תמיד אותה רשימה: הכותרת והצ'יפים אמיתיים מהרגע הראשון; בטעינה — כרטיסי שלד במקום הכרטיסים */}
        <FlashList onScroll={collapse.onScroll} onLayout={refreshRing.onLayout} scrollEventThrottle={16}
          data={visibleRows}
          extraData={feedQuotes}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ListHeaderComponent={listHeaderWithTitle}
          ListFooterComponent={<InvestmentDisclaimer />}
          ListEmptyComponent={listEmpty}
          style={darkPoolTransparentFill}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl hideNative
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={tokens.colors.primary.main}
            />
          }
        />
<RefreshRing ring={refreshRing} />
      </SafeAreaView>
      {collapse.bar}
    </ScreenChrome>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>, bottomPad: number) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: 'transparent', ...darkPoolRtlContent },
    scroll: {
      direction: UI_DIR,
      paddingBottom: bottomPad,
      paddingTop: 6,
      paddingHorizontal: tokens.layout?.screenPadding ?? FEED_LIST_GUTTER,
    },
    listHeader: {
      direction: UI_DIR,
      alignSelf: 'stretch',
      width: '100%',
    },
    sectionTitle: {
      ...darkPoolSectionTitleStyle,
      color: tokens.colors.text.primary,
    },
    tradesHead: {
      direction: UI_DIR,
      marginTop: 4,
      marginBottom: FEED_LIST_CHIPS_TO_CARDS,
      alignSelf: 'stretch',
      width: '100%',
    },
    kindChipRow: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'nowrap',
      gap: 6,
      marginTop: FEED_LIST_TITLE_TO_CHIPS,
    },
    errorCard: {
      marginBottom: 12,
    },
    errorText: {
      ...darkPoolPhysicalRightText,
      color: tokens.colors.text.danger,
      fontSize: DARK_POOL_TYPE.footnote.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.footnote.lineHeight,
      fontWeight: DARK_POOL_TYPE.footnote.fontWeight,
    },
    emptyCard: {
      marginTop: 4,
    },
    emptyTitle: {
      ...darkPoolSectionTitleStyle,
      color: tokens.colors.text.primary,
    },
    emptyBody: {
      ...darkPoolPhysicalRightText,
      marginTop: 8,
      fontSize: DARK_POOL_TYPE.body.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.body.lineHeight,
      fontWeight: DARK_POOL_TYPE.body.fontWeight,
      color: tokens.colors.text.secondary,
    },
  });
}
