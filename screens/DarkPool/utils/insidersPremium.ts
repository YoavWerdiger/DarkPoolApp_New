/**
 * Insiders for free users: only Explore is open, and inside it only the free profiles. Every other profile, the
 * Feed and the Tickers sections lead to the Premium promo.
 */

import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { usePremiumAccess } from '../../../hooks/usePremiumAccess';

/** Profiles open to everyone — Nancy Pelosi and NVIDIA (the company's 13F portfolio) */
const FREE_PROFILE_IDS = new Set(['P000197', '1045810']);

export function isFreeInsiderProfile(id: string | null | undefined): boolean {
  return !!id && FREE_PROFILE_IDS.has(id.trim());
}

/**
 * True for a free user once the plan is known (no lock flash for Premium users while it loads).
 * App admins always see everything — `isPremium` needs an active paid plan, and an admin may have none.
 */
export function useInsidersLocked(): boolean {
  const { hasAccess, isLoading } = usePremiumAccess();
  return !isLoading && !hasAccess;
}

/** Opens the Premium promo from anywhere inside the insiders stack */
export function useOpenPremiumPromo(): () => void {
  const navigation = useNavigation<any>();
  return useCallback(() => {
    navigation.navigate('Profile', { screen: 'PremiumIntro' });
  }, [navigation]);
}
