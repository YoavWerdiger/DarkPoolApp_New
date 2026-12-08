/**
 * Router → פרופיל אדם מאוחד (גרף שווי תיק כ-HERO).
 */

import React, { useEffect } from 'react';
import { View } from 'react-native';
import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import type { DarkPoolStackParamList } from '../../navigation/DarkPoolStack';
import { useDarkPoolStackNav } from './hooks/useDarkPoolStackNav';
import { PersonPortfolioProfileScreen } from './PersonPortfolioProfileScreen';
import { isFreeInsiderProfile, useInsidersLocked, useOpenPremiumPromo } from './utils/insidersPremium';

type Route = RouteProp<DarkPoolStackParamList, 'DarkPoolInvestor'>;

export default function DarkPoolInvestorProfileScreen() {
  const stackNav = useDarkPoolStackNav();
  const route = useRoute<Route>();
  const { id, kind, ticker, nameHint, imageHint } = route.params;
  // free users reach a Premium profile only through a link (feed, ticker, push) — send them to the promo instead
  const blocked = useInsidersLocked() && !isFreeInsiderProfile(id);
  const openPromo = useOpenPremiumPromo();
  useEffect(() => {
    if (!blocked) return;
    stackNav.goBack();
    openPromo();
  }, [blocked]);
  if (blocked) return <View style={{ flex: 1 }} />;

  return (
    <PersonPortfolioProfileScreen
      id={id}
      kind={kind}
      ticker={ticker}
      nameHint={nameHint}
      imageHint={imageHint}
      onBack={() => stackNav.goBack()}
    />
  );
}
