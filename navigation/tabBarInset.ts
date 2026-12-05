import { createContext, useContext } from 'react';

/**
 * Space the floating iOS tab bar covers at the bottom of a main tab page (0 everywhere else — inner pages,
 * sheets, Android). A tab's main list pads its end by this so its last row clears the bar while the
 * content still scrolls under the glass.
 */
export const TabBarInsetContext = createContext(0);

export function useTabBarInset(): number {
  return useContext(TabBarInsetContext);
}
