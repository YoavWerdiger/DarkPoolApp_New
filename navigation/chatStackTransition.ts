/**
 * מעברי native-stack של הצ'אט — ה-push המובנה של המערכת.
 * בלי animationDuration: משך מותאם אישית מפרק את הסלייד (התוכן נצבע לפני הרקע).
 * רקע הקנבס אטום כדי שהכרטיס יזוז כיחידה אחת, לא שקוף מעל המסך הקודם.
 * מקפיא את RAF של האורורה רק בזמן transition (בלי לגעת ב-GLSL).
 */

import { Platform } from 'react-native';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { pauseAurora, resumeAurora } from '../components/ui/auroraRuntime';
import { LIGHT_CANVAS } from '../components/ui/designTokensStatic';
import { SoftUI } from '../components/ui/softUiPalette';

/**
 * iOS: ה-push המובנה (~350ms). Android: ios_from_right — אנימציה מובנית של react-native-screens
 * שמחקה את iOS (אותו כיוון וקצב), במקום slide_from_right שמזיז את שני המסכים ב-400ms ומרגיש איטי.
 */
export const CHAT_STACK_ANIMATION = (Platform.OS === 'android' ? 'ios_from_right' : 'slide_from_right') as
  | 'ios_from_right'
  | 'slide_from_right';

/**
 * Push / pop for every stack. On a device the native stack runs mirrored (RTL): slide_from_right enters from the
 * LEFT (moving left→right) and leaves to the left — the direction the user chose (2026-12-08, after trying both).
 * The simulator / Expo Go runs it unmirrored, so direction can only be judged on a device.
 */
export const PUSH_ANIMATION = 'slide_from_right' as const;

/**
 * The back swipe runs the same animation (and direction) as the button — without it iOS uses its own RTL swipe,
 * which pulls the page the other way from the finger.
 */
export const PUSH_OPTIONS = {
  animation: PUSH_ANIMATION,
  animationMatchesGesture: true,
} as const;

/**
 * Close in the same direction the page opened (the user's ask: open left→right AND close left→right — the page keeps
 * travelling right, like a conveyor). A native stack always closes the way it opened, so once a page has finished
 * opening its animation is switched to the opposite slide — the back button and the back swipe (which runs the same
 * animation, see animationMatchesGesture) then carry it out to the right.
 */
const POP_ANIMATION = (Platform.OS === 'ios' ? 'slide_from_left' : 'slide_from_right') as 'slide_from_left' | 'slide_from_right';
/** Pages with their own animation (fade / sheet) keep it */
const KEEP_OWN_ANIMATION = new Set(['PremiumIntro', 'ShareToChat']);

export function flipToCloseRight(navigation: { setOptions: (o: Record<string, unknown>) => void }, routeName?: string) {
  if (Platform.OS !== 'ios' || (routeName && KEEP_OWN_ANIMATION.has(routeName))) return;
  navigation.setOptions({ animation: POP_ANIMATION });
}

/** Per-screen listeners for screens that use PUSH_OPTIONS */
export const pushPopListeners = ({ navigation, route }: { navigation: any; route: { name: string } }) => ({
  transitionEnd: (e: { data?: { closing?: boolean } }) => {
    if (!e.data?.closing) flipToCloseRight(navigation, route.name);
  },
});

/** משך המערכת בפועל — לא מועבר כ-animationDuration. */
export const CHAT_STACK_ANIMATION_MS = 350;

/** אם transitionEnd לא מגיע — לא משאירים את האורורה קפואה. ארוך מספיק ל-swipe-back מוחזק. */
export const CHAT_AURORA_HOLD_FAILSAFE_MS = 4000;

export function createChatStackScreenOptions(isDarkMode = true): NativeStackNavigationOptions {
  return {
    headerShown: false,
    contentStyle: { backgroundColor: isDarkMode ? SoftUI.canvas : LIGHT_CANVAS },
    animation: CHAT_STACK_ANIMATION,
    animationMatchesGesture: true,
    gestureEnabled: true,
    freezeOnBlur: false,
  };
}

let auroraHeld = false;
let resumeTimer: ReturnType<typeof setTimeout> | null = null;

export function isChatAuroraTransitionHeld(): boolean {
  return auroraHeld;
}

export function pauseAuroraForChatTransition(): void {
  if (!auroraHeld) {
    auroraHeld = true;
    pauseAurora();
  }
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    resumeAuroraForChatTransition();
  }, CHAT_AURORA_HOLD_FAILSAFE_MS);
}

export function resumeAuroraForChatTransition(): void {
  if (resumeTimer) {
    clearTimeout(resumeTimer);
    resumeTimer = null;
  }
  if (!auroraHeld) return;
  auroraHeld = false;
  resumeAurora();
}

/** בדיקות בלבד */
export function resetChatAuroraTransitionHold(): void {
  if (resumeTimer) {
    clearTimeout(resumeTimer);
    resumeTimer = null;
  }
  if (auroraHeld) {
    auroraHeld = false;
    resumeAurora();
  }
}

export const chatStackScreenListeners = ({ navigation, route }: { navigation: any; route: { name: string } }) => ({
  transitionStart: () => {
    pauseAuroraForChatTransition();
  },
  transitionEnd: (e: { data?: { closing?: boolean } }) => {
    resumeAuroraForChatTransition();
    // the first screen of a stack never «opened» — only pushed ones flip to close rightwards
    if (!e.data?.closing && navigation.canGoBack?.()) flipToCloseRight(navigation, route.name);
  },
});

/** אקדמיה משתמשת באותו slide + הקפאת אורורה — בלי לשכפל את הלוגיקה. */
export const createLearningStackScreenOptions = createChatStackScreenOptions;
export const learningStackScreenListeners = chatStackScreenListeners;
