/**
 * The menu (replaces the side drawer): opened from the round button at the top of the main screens.
 * Same content people knew from the drawer — profile, the tools that aren't tabs, settings — as a page.
 * The five tab destinations are left out (they're in the tab bar).
 */
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { DrawerContentComponentProps } from '@react-navigation/drawer';
import { CustomDrawerContent } from '../../navigation/MainTabs';
import { rootNavigationRef } from '../../navigation/rootNavigationRef';
import { useDesignTokens } from '../../components/ui/DesignTokens';

const TAB_ROUTES = ['Chat', 'News', 'Portfolios', 'Watchlist', 'NewsCalendar'];

/** Stack screens whose home is a nested screen (as the drawer navigated them) */
const STACK_HOME: Record<string, string> = {
  Courses: 'CoursesScreen',
  Journal: 'JournalMain',
  Portfolios: 'PortfoliosHub',
  Chat: 'ChatGroupsList',
  DarkPool: 'DarkPoolHome',
};

export default function AppMenuScreen() {
  const navigation = useNavigation();
  const tokens = useDesignTokens();

  // The drawer content talks to a drawer navigator — adapt its calls to the root stack
  const drawerNav = useMemo(() => {
    const go = (name: string, params?: object) => {
      if (!rootNavigationRef.isReady()) return;
      const nested = STACK_HOME[name] ? { screen: STACK_HOME[name], ...(params ?? {}) } : params;
      if (TAB_ROUTES.includes(name)) {
        (rootNavigationRef.navigate as (n: string, p?: object) => void)('Main', { screen: name, params: nested });
      } else {
        (rootNavigationRef.navigate as (n: string, p?: object) => void)(name, nested);
      }
    };
    const adapter = {
      closeDrawer: () => {
        if (navigation.canGoBack()) navigation.goBack();
      },
      dispatch: (action: { type?: string; payload?: { name?: string; params?: object } }) => {
        if (action?.type === 'NAVIGATE' && action.payload?.name) {
          go(action.payload.name, action.payload.params);
          return;
        }
        navigation.dispatch(action as never);
      },
      navigate: (name: string, params?: object) => go(name, params),
      getParent: () => adapter,
      getState: () => ({ type: 'stack' }),
      getId: () => undefined,
    };
    return adapter;
  }, [navigation]);

  // Highlight nothing (the menu lists only non-tab tools); the current tab isn't one of them
  const state = useMemo(() => ({ index: 0, routes: [{ key: 'menu', name: '__menu__' }] }), []);

  return (
    <View style={{ flex: 1, backgroundColor: tokens.colors.background.primary }}>
      <CustomDrawerContent
        {...({ navigation: drawerNav, state, descriptors: {} } as unknown as DrawerContentComponentProps)}
        excludeRoutes={TAB_ROUTES}
      />
    </View>
  );
}

// Keep CommonActions referenced for adapters that pass prebuilt actions
void CommonActions;
