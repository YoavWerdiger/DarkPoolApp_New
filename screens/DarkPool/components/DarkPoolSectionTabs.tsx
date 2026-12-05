/**
 * Insiders sections (Explore · Feed · Tickers · Following) as segmented tabs under the header — with the
 * main tab bar at the bottom, the section's own bottom bar would stack on top of it.
 * Same SegmentedTabs as the community screen.
 */
import React from 'react';
import { View } from 'react-native';
import { useNavigation, useNavigationState } from '@react-navigation/native';
import i18n from '../../../lib/i18n';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { APP_LAYOUT } from '../../../components/ui/appLayout';
import { USE_TAB_BAR } from '../../../navigation/navMode';

type Section = 'DarkPoolExplore' | 'DarkPoolFeed' | 'DarkPoolSearch' | 'DarkPoolFollowing';

const OPTIONS: { id: Section; label: string }[] = [
  { id: 'DarkPoolExplore', label: i18n.t('auto.screens__DarkPool__components__DarkPoolBottomTabBar.s2') },
  { id: 'DarkPoolFeed', label: i18n.t('auto.screens__DarkPool__components__DarkPoolBottomTabBar.s1') },
  { id: 'DarkPoolSearch', label: i18n.t('auto.screens__DarkPool__components__DarkPoolBottomTabBar.s3') },
  { id: 'DarkPoolFollowing', label: i18n.t('auto.screens__DarkPool__components__DarkPoolBottomTabBar.s4') },
];

export function DarkPoolSectionTabs() {
  const navigation = useNavigation<any>();
  const current = useNavigationState((s) => s?.routes[s.index]?.name) as Section | undefined;
  if (!USE_TAB_BAR) return null;
  return (
    <View style={{ paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal, paddingTop: 4, paddingBottom: 8 }}>
      <SegmentedTabs
        options={OPTIONS}
        value={current ?? 'DarkPoolExplore'}
        onChange={(id) => {
          if (id !== current) navigation.navigate(id);
        }}
      />
    </View>
  );
}
