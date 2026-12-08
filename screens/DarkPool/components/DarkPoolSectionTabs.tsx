/**
 * Insiders sections (Explore · Feed · Tickers — Following is hidden for now) as segmented tabs under the header — with the
 * main tab bar at the bottom, the section's own bottom bar would stack on top of it.
 * Same SegmentedTabs as the community screen.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useNavigation, useNavigationState } from '@react-navigation/native';
import i18n from '../../../lib/i18n';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { APP_LAYOUT } from '../../../components/ui/appLayout';
import { USE_TAB_BAR } from '../../../navigation/navMode';
import { useInsidersLocked, useOpenPremiumPromo } from '../utils/insidersPremium';

type Section = 'DarkPoolExplore' | 'DarkPoolFeed' | 'DarkPoolSearch' | 'DarkPoolFollowing';

const OPTIONS: { id: Section; label: string }[] = [
  { id: 'DarkPoolExplore', label: i18n.t('auto.screens__DarkPool__components__DarkPoolBottomTabBar.s2') },
  { id: 'DarkPoolFeed', label: i18n.t('auto.screens__DarkPool__components__DarkPoolBottomTabBar.s1') },
  { id: 'DarkPoolSearch', label: i18n.t('auto.screens__DarkPool__components__DarkPoolBottomTabBar.s3') },
];

/**
 * Every section is its own screen with its own copy of this control, so the new copy would appear with the
 * highlight already in place. It starts on the section the user came from and slides over — one continuous
 * control, like the community filters.
 */
let lastShown: Section | null = null;

export function DarkPoolSectionTabs() {
  const navigation = useNavigation<any>();
  const current = (useNavigationState((s) => s?.routes[s.index]?.name) as Section | undefined) ?? 'DarkPoolExplore';
  const [shown, setShown] = useState<Section>(lastShown ?? current);
  const locked = useInsidersLocked();
  const openPromo = useOpenPremiumPromo();
  // A section already visited stays mounted — on return, remount the control on the previous section
  const [mountKey, setMountKey] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (lastShown && lastShown !== current) {
        setShown(lastShown);
        setMountKey((k) => k + 1);
      }
    }, [current]),
  );
  useEffect(() => {
    if (shown === current) {
      lastShown = current;
      return;
    }
    // after the first layout, so the highlight can animate from the previous section
    const t = setTimeout(() => {
      setShown(current);
      lastShown = current;
    }, 60);
    return () => clearTimeout(t);
  }, [current, shown]);
  if (!USE_TAB_BAR) return null;
  return (
    <View style={{ paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal, paddingTop: 4, paddingBottom: 8 }}>
      <SegmentedTabs
        key={mountKey}
        options={OPTIONS}
        value={shown}
        onChange={(id) => {
          if (id === current) return;
          // free users: only Explore — Feed and Tickers are Premium
          if (locked && id !== 'DarkPoolExplore') {
            openPromo();
            return;
          }
          lastShown = current;
          navigation.navigate(id);
        }}
      />
    </View>
  );
}
