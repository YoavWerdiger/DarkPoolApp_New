import { UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
/**
 * רשימת בכירים/פוליטיקאים במעקב + קיצור לגילוי.
 */

import React, { useCallback, useMemo } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { ScreenChrome } from '../../components/ui/ScreenChrome';
import { DarkPoolSectionTabs } from './components/DarkPoolSectionTabs';
import { MainDrawerScreenHeader } from '../../components/ui/MainDrawerScreenHeader';
import UIButton from '../../components/ui/UIButton';
import UICard from '../../components/ui/UICard';
import { CHROME_UICARD } from '../../components/ui/chromeControl';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { SkeletonBox, SkeletonLine } from '../../components/ui/SkeletonLoader';
import { useDarkPoolTabBarHeight } from '../../hooks/useDarkPoolTabBarHeight';
import { prefetchPersonPortfolio } from '../../services/darkpool/prefetchPersonPortfolio';
import {
  dispatchOpenMainDrawer,
  type DrawerParentNavigation,
} from '../../navigation/mainDrawerNav';
import { HapticFeedback, triggerDrawerMenuHaptic } from '../../utils/hapticFeedback';
import { useFollowedInvestors } from '../../hooks/useFollowedInvestors';
import { darkPoolRtlContent, darkPoolPhysicalRightText, darkPoolSectionTitleStyle, darkPoolTransparentFill, DARK_POOL_TYPE } from './darkPoolLayout';
import { type FollowedInvestor } from '../../services/darkpool/darkPoolFollowService';
import { useDarkPoolStackNav } from './hooks/useDarkPoolStackNav';
import type { DarkPoolTabParamList } from '../../navigation/DarkPoolTabs';
import { useDarkPoolFollowingFeed } from '../../hooks/useDarkPoolFollowingFeed';
import { InvestorPortrait } from './components/InvestorPortrait';
import { ltrNameText } from './utils/bidi';
import { ActivityFeedCard, ActivityFeedCardSkeleton } from './components/ActivityFeedCard';
import {
  followingActivityToTradeDetail,
  hasTradeDetailPayload,
} from './utils/tradeDetailParams';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import InvestmentDisclaimer from '../../components/legal/InvestmentDisclaimer';

export default function DarkPoolFollowingScreen() {
  const refreshRing = useRefreshRing();
  const tokens = useDesignTokens();
  const drawerNav = useNavigation();
  const tabNav = useNavigation<BottomTabNavigationProp<DarkPoolTabParamList>>();
  const stackNav = useDarkPoolStackNav();
  const bottomPad = useDarkPoolTabBarHeight();
  const { list, loading, refetch } = useFollowedInvestors();
  const activityFeed = useDarkPoolFollowingFeed();

  const openDrawer = useCallback(() => {
    void triggerDrawerMenuHaptic();
    try {
      dispatchOpenMainDrawer(drawerNav as unknown as DrawerParentNavigation);
    } catch {
      /* noop */
    }
  }, [drawerNav]);

  const openProfile = useCallback(
    (person: FollowedInvestor) => {
      void HapticFeedback.selection();
      prefetchPersonPortfolio({
        id: person.id,
        kind: person.kind,
        ticker: person.ticker,
        nameHint: person.name,
      });
      stackNav.navigate('DarkPoolInvestor', {
        id: person.id,
        kind: person.kind,
        ticker: person.ticker,
        nameHint: person.name,
        imageHint: person.image_url,
      });
    },
    [stackNav]
  );

  const goExplore = useCallback(() => {
    tabNav.navigate('DarkPoolExplore');
  }, [tabNav]);

  const openActivityPerson = useCallback(
    (item: { person_id: string; person_kind: 'politician' | 'insider'; person_name: string; person_image_url: string | null; ticker: string }) => {
      prefetchPersonPortfolio({
        id: item.person_id,
        kind: item.person_kind,
        nameHint: item.person_name,
        ticker: item.person_kind === 'insider' ? item.ticker : undefined,
      });
      stackNav.navigate('DarkPoolInvestor', {
        id: item.person_id,
        kind: item.person_kind,
        nameHint: item.person_name,
        imageHint: item.person_image_url,
        ticker: item.person_kind === 'insider' ? item.ticker : undefined,
      });
    },
    [stackNav]
  );

  const openActivityDetail = useCallback(
    (item: Parameters<typeof followingActivityToTradeDetail>[0]) => {
      const params = followingActivityToTradeDetail(item);
      if (!hasTradeDetailPayload(params)) return;
      void HapticFeedback.selection();
      stackNav.navigate('DarkPoolTradeDetail', params);
    },
    [stackNav]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        scroll: {
          direction: UI_DIR,
          paddingBottom: bottomPad,
          paddingHorizontal: tokens.layout?.screenPadding ?? 20,
        },
        empty: {
          alignItems: 'center',
          paddingVertical: 48,
          gap: 12,
        },
        emptyText: {
          ...darkPoolPhysicalRightText,
          fontSize: DARK_POOL_TYPE.body.fontSize,
          fontVariant: ['tabular-nums'],
          lineHeight: DARK_POOL_TYPE.body.lineHeight,
          color: tokens.colors.text.secondary,
          textAlign: 'center',
        },
        followCard: {
          marginBottom: APP_LAYOUT.sectionGap,
          borderRadius: UI_CARD_RADIUS,
          overflow: 'hidden',
          backgroundColor: tokens.colors.background.cardSolid,
          borderWidth: 0,
          ...tokens.shadows.none,
        },
        divider: {
          height: 1,
          backgroundColor: tokens.colors.border.divider,
          marginHorizontal: APP_LAYOUT.cardPadding,
          alignSelf: 'stretch',
        },
        row: {
          direction: UI_DIR,
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: APP_LAYOUT.cardTitleToBodyGap,
          paddingHorizontal: APP_LAYOUT.cardPadding,
        },
        avatar: {
          overflow: 'hidden',
          backgroundColor: tokens.colors.background.cardSolid,
          borderWidth: 0,
        },
        iconTextGap: {
          width: APP_LAYOUT.cardTitleToBodyGap,
          flexShrink: 0,
        },
        textCol: { flex: 1, minWidth: 0, alignItems: 'stretch' },
        name: {
          ...ltrNameText,
          width: '100%',
          fontSize: DARK_POOL_TYPE.cardBody.fontSize,
          fontVariant: ['tabular-nums'],
          lineHeight: 20,
          fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
          color: tokens.colors.text.primary,
        },
        sub: {
          ...darkPoolPhysicalRightText,
          width: '100%',
          marginTop: 0,
          fontSize: DARK_POOL_TYPE.cardSubtitle.fontSize,
          fontVariant: ['tabular-nums'],
          lineHeight: DARK_POOL_TYPE.cardSubtitle.lineHeight,
          fontWeight: DARK_POOL_TYPE.cardSubtitle.fontWeight,
          color: tokens.colors.text.secondary,
        },
        actions: {
          marginTop: tokens.spacing.md,
          marginBottom: tokens.spacing.lg,
        },
        activityTitle: {
          ...darkPoolSectionTitleStyle,
          color: tokens.colors.text.primary,
          marginBottom: APP_LAYOUT.sectionHeaderToContent,
        },
      }),
    [tokens, bottomPad]
  );

  // טעינה ראשונה בלי רשימה מה-cache: אותו מסך בדיוק — כותרת, כרטיס «עוקב» וכותרת «פעילות אחרונה» אמיתיים,
  // ושורות/כרטיסי שלד במקום הנתונים (במקום מסך שלד נפרד בלי כותרת משנה וכותרת הסקשן)
  const initialLoading = loading && list.length === 0;

  const activitySkeleton = (
    <View>
      {[0, 1, 2].map((i) => (
        <ActivityFeedCardSkeleton key={i} variant={i} />
      ))}
    </View>
  );

  return (
    <ScreenChrome rtl>
      <SafeAreaView style={[darkPoolTransparentFill, darkPoolRtlContent]} edges={['top']}>
        <MainDrawerScreenHeader
          inRtlTree
          title={i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s1')}
          subtitle={
            initialLoading
              ? undefined
              : list.length
                ? i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s2', { v0: list.length })
                : i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s3')
          }
          subtitleLoading={initialLoading}
          onMenuPress={openDrawer}
        />
        <DarkPoolSectionTabs />
        <ScrollView onScroll={refreshRing.onScroll} onLayout={refreshRing.onLayout} scrollEventThrottle={16}
          style={darkPoolTransparentFill}
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl hideNative
              // בטעינה הראשונה השלד במקום — בלי ספינר נוסף
              refreshing={(!initialLoading && loading) || activityFeed.refreshing}
              onRefresh={() => {
                void refetch();
                void activityFeed.refetch();
              }}
              tintColor={tokens.colors.primary.main}
            />
          }
        >
          {initialLoading ? (
            <>
              <UICard {...CHROME_UICARD} style={styles.followCard}>
                {[0, 1, 2].map((i) => (
                  <View key={i} pointerEvents="none">
                    <FollowedRowSkeleton styles={styles} variant={i} />
                    {i < 2 ? <View style={styles.divider} /> : null}
                  </View>
                ))}
              </UICard>
              <Text style={styles.activityTitle}>{i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s4')}</Text>
              {activitySkeleton}
            </>
          ) : list.length > 0 ? (
            <>
              <UICard {...CHROME_UICARD} style={styles.followCard}>
                {list.map((person, index) => (
                  <View key={`${person.kind}:${person.id}`}>
                    <FollowedRow
                      person={person}
                      styles={styles}
                      onPress={() => openProfile(person)}
                    />
                    {index < list.length - 1 ? <View style={styles.divider} /> : null}
                  </View>
                ))}
              </UICard>

              <Text style={styles.activityTitle}>{i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s4')}</Text>
              {activityFeed.loading ? (
                activitySkeleton
              ) : activityFeed.items.length === 0 ? (
                <Text style={styles.emptyText}>{i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s5')}</Text>
              ) : (
                <View>
                  {activityFeed.items.map((item) => (
                    <ActivityFeedCard
                      key={item.id}
                      item={item}
                      onPersonPress={() => openActivityPerson(item)}
                      onDetailPress={() => openActivityDetail(item)}
                    />
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="people-outline" size={40} color={tokens.colors.text.secondary} />
              <Text style={styles.emptyText}>{i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s6', { v0: '\n' })}</Text>
              <UIButton title={i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s7')} variant="primary" onPress={goExplore} />
            </View>
          )}
          <InvestmentDisclaimer />
        </ScrollView>
<RefreshRing ring={refreshRing} />
      </SafeAreaView>
    </ScreenChrome>
  );
}

function FollowedRow({
  person,
  styles,
  onPress,
}: {
  person: FollowedInvestor;
  styles: {
    row: object;
    avatar: object;
    iconTextGap: object;
    textCol: object;
    name: object;
    sub: object;
  };
  onPress: () => void;
}) {
  const tokens = useDesignTokens();
  // fund_manager עם טיקר = חברה ציבורית שמגישה 13F (לקרנות אין טיקר)
  const isCompany = person.kind === 'fund_manager' && !!person.ticker?.trim();
  const kindLabel =
    person.kind === 'politician'
      ? i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s8')
      : isCompany
        ? i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s9')
        : person.kind === 'fund_manager'
          ? i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s10')
          : i18n.t('auto.screens__DarkPool__DarkPoolFollowingScreen.s11');

  return (
    <Pressable onPress={onPress} style={styles.row}>
        <InvestorPortrait
          name={person.name}
          imageUrl={person.image_url}
          ticker={person.ticker}
          kind={person.kind}
          personId={person.id}
          logoTicker={isCompany ? person.ticker : undefined}
          layout="circle"
          size={40}
          style={styles.avatar}
        />
        <View style={styles.iconTextGap} />
        <View style={styles.textCol}>
          <Text style={styles.name} numberOfLines={1}>
            {person.name}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {kindLabel}
            {person.ticker ? ` · ${person.ticker}` : ''}
          </Text>
        </View>
        <Ionicons name={dirIcon('chevron-back')} size={18} color={tokens.colors.text.secondary} />
      </Pressable>
  );
}

/** שורת «עוקב» בטעינה — אותה שורה (דיוקן 40 · שם + סוג · שברון אמיתי), רק הנתונים כצורות */
function FollowedRowSkeleton({
  styles,
  variant,
}: {
  styles: { row: object; iconTextGap: object; textCol: object };
  variant: number;
}) {
  const tokens = useDesignTokens();
  return (
    <View style={styles.row}>
      <SkeletonBox width={40} height={40} borderRadius={20} />
      <View style={styles.iconTextGap} />
      <View style={styles.textCol}>
        <SkeletonLine lineHeight={20} width={[120, 96, 136][variant % 3]} box={13} />
        <SkeletonLine lineHeight={DARK_POOL_TYPE.cardSubtitle.lineHeight} width={[64, 80, 56][variant % 3]} box={10} />
      </View>
      <Ionicons name={dirIcon('chevron-back')} size={18} color={tokens.colors.text.secondary} />
    </View>
  );
}
