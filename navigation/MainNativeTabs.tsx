/**
 * Main navigation — the system tab bar (replaces the side drawer).
 *
 * iOS: UITabBarController via react-native-screens → Liquid Glass on iOS 26 (minimizes on scroll),
 * the regular blurred bar on older iOS. Android: the Material 3 bottom navigation. Both native.
 *
 * Five tabs; everything else (insiders, academy, earnings, heatmap, tweets, saved…) lives in
 * the menu screen (AppMenu), opened from the round button at the top of every main screen.
 * Tab route names stay the old drawer names so existing navigate('Main', { screen }) calls keep working.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import { getFocusedRouteNameFromRoute, type RouteProp, type ParamListBase } from '@react-navigation/native';
import type { NativeBottomTabIcon } from '@react-navigation/bottom-tabs/unstable';
import i18n from '../lib/i18n';
import { IS_RTL_UI } from '../lib/i18n/direction';
import { useDesignTokens } from '../components/ui/DesignTokens';
import ChatStack from './ChatStack';
import PortfoliosStack from './PortfoliosStack';
import NewsScreen from '../screens/News';
import WatchlistScreen from '../screens/Watchlist/WatchlistScreen';
import NewsEconomicCalendarScreen from '../screens/News/NewsEconomicCalendarScreen';

const Tabs = createNativeBottomTabNavigator();

/** Must match the id the screens look up (mainDrawerNav) */
export const MAIN_TABS_NAVIGATOR_ID = 'MainTabs' as const;

type TabDef = {
  name: 'Chat' | 'News' | 'Portfolios' | 'Watchlist' | 'NewsCalendar';
  title: string;
  /** iOS SF Symbol (+ filled variant when selected) */
  sf: string;
  sfSelected: string;
  /** Android — Ionicons rendered to an image */
  ion: keyof typeof Ionicons.glyphMap;
};

const TABS: TabDef[] = [
  { name: 'Chat', title: i18n.t('drawer.chat'), sf: 'person.2', sfSelected: 'person.2.fill', ion: 'people-outline' },
  { name: 'News', title: i18n.t('drawer.news'), sf: 'newspaper', sfSelected: 'newspaper.fill', ion: 'newspaper-outline' },
  { name: 'Portfolios', title: i18n.t('drawer.portfolios'), sf: 'book.closed', sfSelected: 'book.closed.fill', ion: 'book-outline' },
  { name: 'Watchlist', title: i18n.t('drawer.watchlist'), sf: 'binoculars', sfSelected: 'binoculars.fill', ion: 'eye-outline' },
  { name: 'NewsCalendar', title: i18n.t('drawer.calendar'), sf: 'calendar', sfSelected: 'calendar', ion: 'calendar-outline' },
];

/**
 * The bar shows only on a tab's main pages — inside a system (a chat room, group details, a portfolio, a
 * trade, a lesson…) it hides, like iOS hides it on pushed screens.
 */
const MAIN_ROUTES = new Set(['ChatGroupsList', 'PortfoliosHub']);

function tabBarHiddenFor(route: RouteProp<ParamListBase>): boolean {
  const nested = getFocusedRouteNameFromRoute(route);
  return nested != null && !MAIN_ROUTES.has(nested);
}

/** Height of the iOS tab bar above the home-indicator inset (UITabBar standard) */
const IOS_TAB_BAR_HEIGHT = 49;

/**
 * The iOS bar floats over the screen (translucent / Liquid Glass), so a tab's content would run under it.
 * While the bar shows, the tab ends above it, and the screens inside see a bottom safe-area inset of 0 so
 * they don't pad the home indicator a second time. Inside a system (bar hidden) nothing changes.
 */
function withTabBarInset(Screen: React.ComponentType<any>) {
  function TabScreenWithInset(props: { route: RouteProp<ParamListBase> }) {
    const insets = useSafeAreaInsets();
    const barShown = Platform.OS === 'ios' && !tabBarHiddenFor(props.route);
    const innerInsets = useMemo(() => ({ ...insets, bottom: 0 }), [insets]);
    if (!barShown) return <Screen {...props} />;
    return (
      <View style={{ flex: 1, paddingBottom: insets.bottom + IOS_TAB_BAR_HEIGHT }}>
        <SafeAreaInsetsContext.Provider value={innerInsets}>
          <Screen {...props} />
        </SafeAreaInsetsContext.Provider>
      </View>
    );
  }
  return TabScreenWithInset;
}

const RAW_COMPONENTS: Record<TabDef['name'], React.ComponentType<any>> = {
  Chat: ChatStack,
  News: NewsScreen,
  Portfolios: PortfoliosStack,
  Watchlist: WatchlistScreen,
  NewsCalendar: NewsEconomicCalendarScreen,
};

const COMPONENTS = Object.fromEntries(
  Object.entries(RAW_COMPONENTS).map(([name, Screen]) => [name, withTabBarInset(Screen)]),
) as Record<TabDef['name'], React.ComponentType<any>>;

/** Android: the tab icons as images (rendered once from the icon font) */
function useAndroidTabIcons(): Partial<Record<TabDef['name'], NativeBottomTabIcon>> {
  const [icons, setIcons] = useState<Partial<Record<TabDef['name'], NativeBottomTabIcon>>>({});
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let cancelled = false;
    void Promise.all(
      TABS.map(async (t) => [t.name, await Ionicons.getImageSource(t.ion, 24, '#000000')] as const),
    ).then((pairs) => {
      if (cancelled) return;
      const next: Partial<Record<TabDef['name'], NativeBottomTabIcon>> = {};
      for (const [name, source] of pairs) {
        if (source) next[name] = { type: 'image', source } as NativeBottomTabIcon;
      }
      setIcons(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return icons;
}

export default function MainNativeTabs() {
  const tokens = useDesignTokens();
  const androidIcons = useAndroidTabIcons();

  return (
    <Tabs.Navigator
      id={MAIN_TABS_NAVIGATOR_ID}
      initialRouteName="Chat"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: tokens.colors.text.primary,
        tabBarInactiveTintColor: tokens.colors.text.secondary,
        // iOS 26: the glass bar shrinks while scrolling down, like Apple's apps
        tabBarMinimizeBehavior: 'onScrollDown',
      }}
    >
      {/* The native bar lays tabs out left→right; in Hebrew / Arabic the first tab belongs on the right */}
      {(IS_RTL_UI ? [...TABS].reverse() : TABS).map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          component={COMPONENTS[t.name]}
          options={({ route }) => ({
            title: t.title,
            tabBarStyle: tabBarHiddenFor(route) ? { display: 'none' } : undefined,
            tabBarIcon:
              Platform.OS === 'ios'
                ? ({ focused }: { focused: boolean }) =>
                    ({ type: 'sfSymbol', name: (focused ? t.sfSelected : t.sf) as never }) as NativeBottomTabIcon
                : androidIcons[t.name],
          })}
        />
      ))}
    </Tabs.Navigator>
  );
}
