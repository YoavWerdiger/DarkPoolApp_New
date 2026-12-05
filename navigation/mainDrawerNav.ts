import { IS_RTL_UI } from '../lib/i18n/direction';
import { DrawerActions } from '@react-navigation/native';
import { rootNavigationRef } from './rootNavigationRef';
import { USE_TAB_BAR } from './navMode';

export function getMainDrawerPosition(): 'left' | 'right' {
  // עברית / ערבית — מימין; אנגלית (ממשק מראה) — משמאל
  return IS_RTL_UI ? 'right' : 'left';
}

/** חייב להתאים ל־`id` על ה־Drawer ב־MainTabs */
export const MAIN_DRAWER_NAVIGATOR_ID = 'MainDrawer' as const;

/** רקע מגירה — שקוף (אורורה בשורש), בלי כרטיס UICard / Soft UI אטום. */
export const MAIN_DRAWER_GLASS = {
  panelBackground: 'transparent' as const,
};

/** מינימום לניווט מקונן (RootParamList / Composite וכו') */
export type DrawerParentNavigation = {
  getParent: (id?: string) => DrawerParentNavigation | undefined;
  dispatch?: (action: unknown) => void;
  setOptions?: (options: object) => void;
  getId?: () => string | undefined;
  getState?: () => { type?: string } | undefined;
};

function isDrawerNavigatorNav(
  nav: DrawerParentNavigation | undefined
): boolean {
  if (!nav) return false;
  if (nav.getId?.() === MAIN_DRAWER_NAVIGATOR_ID) return true;
  try {
    const t = nav.getState?.()?.type;
    return t === 'drawer';
  } catch {
    return false;
  }
}

/**
 * מוצא את ניווט ה־Drawer האמיתי גם כשהמסך נמצא בתוך Stack מקונן (למשל צ'אט).
 * חשוב: לא להשתמש ב־getParent() בלבד — זה עלול להחזיר Stack שלא מטפל ב־DrawerActions.
 */
export function getMainDrawerNavigation(
  navigation: DrawerParentNavigation
): DrawerParentNavigation | undefined {
  const byId = navigation.getParent?.(MAIN_DRAWER_NAVIGATOR_ID);
  if (byId) return byId;

  let parent = navigation.getParent?.() as DrawerParentNavigation | undefined;
  for (let i = 0; i < 12 && parent; i++) {
    if (isDrawerNavigatorNav(parent)) return parent;
    parent = parent.getParent?.() as DrawerParentNavigation | undefined;
  }
  return undefined;
}

/**
 * נרשם מ־CustomDrawerContent — ProfileStack יושב מחוץ ל־Drawer (אח של Main),
 * ולכן `getMainDrawer` מהמסך הזה לעיתים לא קיים; הרישום מאפשר לפתוח מגירה בכל מקרה
 * כש־Main עדיין מונט (בדרך כלל כן כשפרופיל נדחף מעל).
 */
let registeredMainDrawerNav: DrawerParentNavigation | null = null;

/** פתיחת תפריט צד בלי react-native-drawer-layout (Expo Go worklet crash) */
let registeredSideMenuOpener: (() => void) | null = null;

export function registerMainDrawerNavigation(
  nav: DrawerParentNavigation | null
) {
  registeredMainDrawerNav = nav;
}

export function registerSideMenuOpener(opener: (() => void) | null) {
  registeredSideMenuOpener = opener;
}

export function tryOpenRegisteredSideMenu(): boolean {
  if (!registeredSideMenuOpener) return false;
  try {
    registeredSideMenuOpener();
    return true;
  } catch {
    return false;
  }
}

/**
 * דגל "פתיחה ממתינה" — מוצב כשלחצו על תפריט מתוך Profile.
 * Chat (מסך ה־drawer הפעיל) יצרוך אותו ב־useFocusEffect ויפתח את המגירה בעצמו.
 */
let pendingOpenMainDrawer = false;

export function markPendingOpenMainDrawer(): void {
  pendingOpenMainDrawer = true;
}

export function consumePendingOpenMainDrawer(): boolean {
  if (!pendingOpenMainDrawer) return false;
  pendingOpenMainDrawer = false;
  return true;
}

function tryDispatchOpenDrawer(
  nav: DrawerParentNavigation | null | undefined
): boolean {
  if (!nav?.dispatch) return false;
  try {
    nav.dispatch(DrawerActions.openDrawer());
    return true;
  } catch {
    return false;
  }
}

/** Fallback אמין — ראקט-נאביגשן ינתב את הפעולה לנאב־המגירה הקרוב בעץ (Main). */
function tryDispatchOpenDrawerViaRoot(): boolean {
  try {
    if (!rootNavigationRef.isReady()) return false;
    rootNavigationRef.dispatch(DrawerActions.openDrawer());
    return true;
  } catch {
    return false;
  }
}

/** מנווט ל־Main. מעדיף את rootNavigationRef (אמין יותר מכל פונקציית getParent בעץ מקונן) */
function navigateRootStackToMain(navigation: DrawerParentNavigation) {
  try {
    if (rootNavigationRef.isReady()) {
      rootNavigationRef.navigate('Main' as never);
      return;
    }
  } catch {
    /* נופלים ל־walk של parents */
  }

  let nav: DrawerParentNavigation | undefined = navigation;
  for (let depth = 0; depth < 16 && nav; depth++) {
    try {
      const state = nav.getState?.() as { routeNames?: string[] } | undefined;
      const routeNames = state?.routeNames;
      if (routeNames?.includes?.('Main')) {
        (nav as { navigate?: (name: string) => void }).navigate?.('Main');
        return;
      }
    } catch {
      /* continue */
    }
    nav = nav.getParent?.() as DrawerParentNavigation | undefined;
  }
}

/** ה־ProfileStack הוא אח ל־Main ב־root — כשהוא פעיל, פתיחת מגירה דרך ה־ref נשארת מאחורי ה־Stack */
function isRootProfileStackFocused(): boolean {
  if (!rootNavigationRef.isReady()) return false;
  try {
    const root = rootNavigationRef.getState();
    const routes = root?.routes as { name?: string }[] | undefined;
    if (!routes?.length) return false;
    const idx = typeof root.index === 'number' ? root.index : routes.length - 1;
    return routes[idx]?.name === 'Profile';
  } catch {
    return false;
  }
}

function openDrawerAfterSwitchToMain(navigation: DrawerParentNavigation) {
  /** גיבוי: רשימת הצ'אטים צורכת את הדגל ב־useFocusEffect אם הפתיחה הישירה נכשלה */
  markPendingOpenMainDrawer();
  navigateRootStackToMain(navigation);
  /** המגירה נפתחת בזמן שהפרופיל דועך — לא רק כשמסך הבית הוא רשימת הצ'אטים */
  requestAnimationFrame(() => {
    if (tryOpenRegisteredSideMenu() || tryDispatchOpenDrawerViaRoot()) {
      consumePendingOpenMainDrawer();
    }
  });
}

/**
 * פותח את מגירת Main. מסכי Profile יושבים ב־Stack מעל Main — קודם חוזרים ל־Main ואז נפתחת מגירה.
 */
export function dispatchOpenMainDrawer(navigation: DrawerParentNavigation) {
  // Tab bar mode: the «menu» button opens the menu page (screens/Menu/AppMenuScreen)
  if (USE_TAB_BAR) {
    try {
      if (rootNavigationRef.isReady()) {
        rootNavigationRef.navigate('AppMenu' as never);
        return;
      }
    } catch {
      /* fall through */
    }
    (navigation as { navigate?: (name: string) => void }).navigate?.('AppMenu');
    return;
  }
  if (isRootProfileStackFocused()) {
    openDrawerAfterSwitchToMain(navigation);
    return;
  }

  if (tryOpenRegisteredSideMenu()) {
    return;
  }

  const target =
    getMainDrawerNavigation(navigation) ?? registeredMainDrawerNav;
  if (tryDispatchOpenDrawer(target)) {
    return;
  }

  if (tryDispatchOpenDrawerViaRoot()) {
    return;
  }

  openDrawerAfterSwitchToMain(navigation);
}
