import { useSubscription } from './useSubscription';
import { useIsAdmin } from './useIsAdmin';

/**
 * Access to Premium content: an active paid plan OR an app admin. Content gates (insiders, courses, premium groups,
 * the feed) use this; billing / plan screens keep using `useSubscription().isPremium`, which stays the real
 * subscription state — an admin without a plan is still shown as having none there.
 */
export function usePremiumAccess(): { hasAccess: boolean; isLoading: boolean } {
  const { isPremium, isLoading } = useSubscription();
  const { isAdmin, isLoading: adminLoading } = useIsAdmin();
  if (isAdmin || isPremium) return { hasAccess: true, isLoading: false };
  return { hasAccess: false, isLoading: isLoading || adminLoading };
}
