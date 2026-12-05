import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarInset } from '../navigation/tabBarInset';

/**
 * Hook שמחזיר padding תחתון מותאם לניווט הראשי.
 * בדף ראשי של לשונית (iOS) — הגובה שהסרגל מכסה; בכל מקום אחר — רק safe area.
 * default 12: מרווח נוסף מעל.
 */
export const useMainTabsHeight = (additionalPadding: number = 12) => {
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const bottom = tabBarInset || insets.bottom || 0;
  return bottom + additionalPadding;
};
