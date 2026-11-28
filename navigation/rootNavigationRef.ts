import { createNavigationContainerRef } from '@react-navigation/native';

/** הפניה גלובלית ל־NavigationContainer — לפתיחת מגירה ממסכים שלא בתוך ה־Drawer (למשל Profile) */
export const rootNavigationRef = createNavigationContainerRef<any>();

/** ניווט לפי שם מסך דינמי (התראות / קישורים) — בלי `as never` על כל ארגומנט */
export type NavigateByName = { navigate: (name: string, params?: object) => void };
