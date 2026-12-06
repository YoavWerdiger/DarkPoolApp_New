/**
 * Main navigation — the system tab bar (replaces the side drawer).
 *
 * iOS: UITabBarController via react-native-screens → Liquid Glass on iOS 26 (minimizes on scroll),
 * the regular blurred bar on older iOS. Android: the Material 3 bottom navigation. Both native.
 *
 * Five tabs; everything else (economic calendar, academy, earnings, heatmap, tweets, saved…) lives in
 * the menu screen (AppMenu), opened from the round button at the top of every main screen.
 * Tab route names stay the old drawer names so existing navigate('Main', { screen }) calls keep working.
 */
import React from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InMainTabContext, TabBarInsetContext } from './tabBarInset';
import { Ionicons } from '@expo/vector-icons';
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { AndroidTabBar } from './AndroidTabBar';
import { getFocusedRouteNameFromRoute, type RouteProp, type ParamListBase } from '@react-navigation/native';
import type { NativeBottomTabIcon } from '@react-navigation/bottom-tabs/unstable';
import i18n from '../lib/i18n';
import { IS_RTL_UI } from '../lib/i18n/direction';
import { useDesignTokens } from '../components/ui/DesignTokens';
import ChatStack from './ChatStack';
import PortfoliosStack from './PortfoliosStack';
import NewsScreen from '../screens/News';
import WatchlistScreen from '../screens/Watchlist/WatchlistScreen';
import DarkPoolStack from './DarkPoolStack';

const Tabs = createNativeBottomTabNavigator();
/** Android: JS tabs with our own capsule bar (AndroidTabBar) */
const JsTabs = createBottomTabNavigator();

/** Must match the id the screens look up (mainDrawerNav) */
export const MAIN_TABS_NAVIGATOR_ID = 'MainTabs' as const;

type TabDef = {
  name: 'Chat' | 'News' | 'Portfolios' | 'DarkPool' | 'Watchlist';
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
  { name: 'DarkPool', title: i18n.t('drawer.darkPool'), sf: 'eye', sfSelected: 'eye.fill', ion: 'eye-outline' },
  { name: 'Watchlist', title: i18n.t('drawer.watchlist'), sf: 'binoculars', sfSelected: 'binoculars.fill', ion: 'list-outline' },
];

/**
 * The bar shows only on a tab's main pages — inside a system (a chat room, group details, a portfolio, a
 * trade, a lesson…) it hides, like iOS hides it on pushed screens.
 */
const MAIN_ROUTES = new Set(['ChatGroupsList', 'PortfoliosHub', 'DarkPoolHome']);

function tabBarHiddenFor(route: RouteProp<ParamListBase>): boolean {
  const nested = getFocusedRouteNameFromRoute(route);
  return nested != null && !MAIN_ROUTES.has(nested);
}

/** Height of the iOS tab bar above the home-indicator inset (UITabBar standard) */
const IOS_TAB_BAR_HEIGHT = 49;

/** While the bar shows, the tab's main list learns how much of the bottom the bar covers (useTabBarInset) */
function withTabBarInset(Screen: React.ComponentType<any>) {
  function TabScreenWithInset(props: { route: RouteProp<ParamListBase> }) {
    const insets = useSafeAreaInsets();
    const barShown = !tabBarHiddenFor(props.route);
    // iOS: the glass bar floats over the content → the part it covers. Android: the capsule bar sits under
    // the content and already holds the home-indicator inset → 1 (a bar is there, nothing is covered), so
    // screens don't pad the bottom inset a second time.
    const inset = !barShown ? 0 : Platform.OS === 'ios' ? insets.bottom + IOS_TAB_BAR_HEIGHT : 1;
    return (
      <InMainTabContext.Provider value>
        <TabBarInsetContext.Provider value={inset}>
          <Screen {...props} />
        </TabBarInsetContext.Provider>
      </InMainTabContext.Provider>
    );
  }
  return TabScreenWithInset;
}

const RAW_COMPONENTS: Record<TabDef['name'], React.ComponentType<any>> = {
  Chat: ChatStack,
  News: NewsScreen,
  Portfolios: PortfoliosStack,
  DarkPool: DarkPoolStack,
  Watchlist: WatchlistScreen,
};

const COMPONENTS = Object.fromEntries(
  Object.entries(RAW_COMPONENTS).map(([name, Screen]) => [name, withTabBarInset(Screen)]),
) as Record<TabDef['name'], React.ComponentType<any>>;

const ANDROID_ICONS = Object.fromEntries(TABS.map((t) => [t.name, t.ion])) as Record<string, keyof typeof Ionicons.glyphMap>;

function AndroidMainTabs() {
  return (
    <JsTabs.Navigator
      id={MAIN_TABS_NAVIGATOR_ID}
      initialRouteName="Chat"
      backBehavior="firstRoute"
      tabBar={(props) => <AndroidTabBar {...props} icons={ANDROID_ICONS} />}
      screenOptions={{ headerShown: false, lazy: true, freezeOnBlur: true }}
    >
      {(IS_RTL_UI ? [...TABS].reverse() : TABS).map((t) => (
        <JsTabs.Screen
          key={t.name}
          name={t.name}
          component={COMPONENTS[t.name]}
          options={({ route }) => ({
            title: t.title,
            tabBarStyle: tabBarHiddenFor(route) ? { display: 'none' } : undefined,
          })}
        />
      ))}
    </JsTabs.Navigator>
  );
}

export default function MainNativeTabs() {
  const tokens = useDesignTokens();
  if (Platform.OS === 'android') return <AndroidMainTabs />;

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
            tabBarIcon: ({ focused }: { focused: boolean }) =>
              ({ type: 'sfSymbol', name: (focused ? t.sfSelected : t.sf) as never }) as NativeBottomTabIcon,
          })}
        />
      ))}
    </Tabs.Navigator>
  );
}
