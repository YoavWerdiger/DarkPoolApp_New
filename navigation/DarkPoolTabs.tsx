/**
 * טאבים פנימיים של Dark Pool: פיד · חקור · חיפוש · מעקב.
 * יושבים תחת route `DarkPoolHome` ב-Stack — MainTabs לא משתנה.
 */

import React from 'react';
import { useInsidersLocked, useOpenPremiumPromo } from '../screens/DarkPool/utils/insidersPremium';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkPoolBottomTabBar } from '../screens/DarkPool/components/DarkPoolBottomTabBar';
import { useDarkPoolTabBarFrameHeight } from '../hooks/useDarkPoolTabBarHeight';
import DarkPoolHomeScreen from '../screens/DarkPool/DarkPoolHomeScreen';
import DarkPoolExploreScreen from '../screens/DarkPool/DarkPoolExploreScreen';
import DarkPoolFollowingScreen from '../screens/DarkPool/DarkPoolFollowingScreen';
import DarkPoolSearchScreen from '../screens/DarkPool/DarkPoolSearchScreen';
import { USE_TAB_BAR } from './navMode';
import { useTabBarInset, useTabBarContainerInset } from './tabBarInset';

export type DarkPoolTabParamList = {
  DarkPoolFeed: undefined;
  DarkPoolExplore: undefined;
  DarkPoolSearch: undefined;
  DarkPoolFollowing: undefined;
};

const Tab = createBottomTabNavigator<DarkPoolTabParamList>();

export default function DarkPoolTabs() {
  const ownBarFrame = useDarkPoolTabBarFrameHeight();
  const mainBarInset = useTabBarInset();
  // With the main tab bar the sections are segmented tabs at the top (DarkPoolSectionTabs) — no bottom bar here
  const containerInset = useTabBarContainerInset();
  // iOS: under the glass bar (the screens pad their content); Android: stop at the bar
  const tabBarFrame = USE_TAB_BAR ? (mainBarInset && containerInset ? containerInset + 1 : 0) : ownBarFrame;
  const insidersLocked = useInsidersLocked();
  const openPromo = useOpenPremiumPromo();
  // free users: Feed / Tickers reached another way (link, restored state) → back to Explore + the promo
  const premiumOnly = ({ navigation }: { navigation: any }) => ({
    focus: () => {
      if (!insidersLocked) return;
      navigation.navigate('DarkPoolExplore');
      openPromo();
    },
  });
  return (
    <Tab.Navigator
      initialRouteName="DarkPoolExplore"
      tabBar={(props) => (USE_TAB_BAR ? null : <DarkPoolBottomTabBar {...props} />)}
      screenOptions={{
        headerShown: false,
        // החלפה מיידית בין הטאבים (כמו לפני 10.10) — רק רקע הטאב בסרגל מחליק
        freezeOnBlur: true,
        lazy: true,
        tabBarHideOnKeyboard: true,
        // התוכן נגמר בראש סרגל הטאבים ולא ממשיך מתחתיו
        sceneStyle: { backgroundColor: 'transparent', marginBottom: tabBarFrame, overflow: 'hidden' },
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
        },
      }}
    >
      {/* «חקור» ראשון — הכי ימני בעברית (QA 11.8) */}
      <Tab.Screen name="DarkPoolExplore" component={DarkPoolExploreScreen} />
      <Tab.Screen name="DarkPoolFeed" component={DarkPoolHomeScreen} listeners={premiumOnly} />
      <Tab.Screen name="DarkPoolSearch" component={DarkPoolSearchScreen} listeners={premiumOnly} />
      {/* «מעקב» מוסתר כרגע */}
      {!USE_TAB_BAR ? <Tab.Screen name="DarkPoolFollowing" component={DarkPoolFollowingScreen} /> : null}
    </Tab.Navigator>
  );
}
