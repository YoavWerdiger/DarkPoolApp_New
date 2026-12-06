import { createContext, useContext } from 'react';
import { Platform } from 'react-native';

/**
 * Space the floating iOS tab bar covers at the bottom of a main tab page (0 everywhere else — inner pages,
 * sheets, Android). A tab's main list pads its end by this so its last row clears the bar while the
 * content still scrolls under the glass.
 */
export const TabBarInsetContext = createContext(0);

export function useTabBarInset(): number {
  return useContext(TabBarInsetContext);
}

/** True on screens rendered inside the main tab bar (any platform); false on pages pushed from the menu */
export const InMainTabContext = createContext(false);

export function useIsInMainTab(): boolean {
  return useContext(InMainTabContext);
}

/**
 * iOS: the glass tab bar floats over the page — containers run to the screen bottom (0) and the scroll content
 * pads its end by the bar instead (`useTabBarScrollInset`). Android: the bar sits under the page — the
 * container stops at it.
 */
export function useTabBarContainerInset(): number {
  const inset = useContext(TabBarInsetContext);
  return Platform.OS === 'ios' ? 0 : inset;
}

/** Extra bottom padding for a scroll's content so its end clears the floating iOS bar (0 on Android) */
export function useTabBarScrollInset(): number {
  const inset = useContext(TabBarInsetContext);
  return Platform.OS === 'ios' ? inset : 0;
}
