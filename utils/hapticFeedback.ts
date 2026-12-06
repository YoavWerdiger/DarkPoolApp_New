import { Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** רטט לכפתור תפריט/מגירה — export נפרד כדי שלא ייעלם בגלל cache של Metro */
export async function triggerDrawerMenuHaptic(): Promise<void> {
  if (!HapticFeedback.isEnabled()) {
    await HapticFeedback.init();
    if (!HapticFeedback.isEnabled()) return;
  }
  try {
    const Haptics = require('expo-haptics');
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    try {
      Vibration.vibrate(Platform.OS === 'ios' ? 10 : 15);
    } catch {
      /* noop */
    }
  }
}

/** שם חלופי — אם קוד ישן קורא לפונקציה ולא ל־`HapticFeedback.drawerMenuTap` */
export async function drawerMenuTap(): Promise<void> {
  return triggerDrawerMenuHaptic();
}

/**
 * רטט באפליקציה — ראה `.cursor/rules/haptics-topology.mdc` (מתי ובאיזו עוצמה).
 * כל הרמות עוברות דרך expo-haptics (Taptic Engine ב-iOS). Vibration רק כגיבוי —
 * ב-iOS Vibration.vibrate מתעלם מהמשך ומרטיט ~0.4 שנ׳ (זה מה שהרגיש «מוגזם»).
 */
export class HapticFeedback {
  private static _enabled: boolean = true;
  private static _initialized: boolean = false;

  static async init() {
    if (HapticFeedback._initialized) return;
    HapticFeedback._initialized = true;
    try {
      const saved = await AsyncStorage.getItem('notificationSettings');
      if (saved) {
        const parsed = JSON.parse(saved);
        HapticFeedback._enabled = parsed.vibration !== false;
      }
    } catch {}
  }

  static setEnabled(enabled: boolean) {
    HapticFeedback._enabled = enabled;
  }

  static isEnabled(): boolean {
    return HapticFeedback._enabled;
  }

  private static async ensureInit() {
    if (!HapticFeedback._initialized) {
      await HapticFeedback.init();
    }
  }

  static async light() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 8 : 12);
      }
    } catch {}
  }

  static async medium() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 15 : 20);
      }
    } catch {}
  }

  static async heavy() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 20 : 30);
      }
    } catch {}
  }

  static async success() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 12 : 20);
      }
    } catch {}
  }

  static async warning() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 15 : 25);
      }
    } catch {}
  }

  static async error() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 20 : 35);
      }
    } catch {}
  }

  static async selection() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.selectionAsync();
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 10 : 8);
      }
    } catch {}
  }

  /**
   * רטט עדין (מומלץ לכפתורים). קודם expo-haptics; אם נכשל — Vibration (עובד גם כש־Haptics לא זמין / Expo Go).
   */
  static async impactLight() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 8 : 12);
      }
    } catch {
      /* noop */
    }
  }

  /**
   * רטט בינוני (מומלץ לבחירה משמעותית). קודם expo-haptics; אם נכשל — Vibration.
   */
  static async impactMedium() {
    try {
      await HapticFeedback.ensureInit();
      if (!HapticFeedback._enabled) return;
      try {
        const Haptics = require('expo-haptics');
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch {
        Vibration.vibrate(Platform.OS === 'ios' ? 15 : 20);
      }
    } catch {
      /* noop */
    }
  }

  // ── שפת הרטט: קוראים לפי תפקיד, לא לפי עוצמה (טבלה מלאה: .cursor/rules/haptics-topology.mdc) ──

  /** ניווט — כפתורי כותרת עגולים (חזרה, חיפוש, +), גלולה בודדת שמחליפה תצוגה */
  static navigate() {
    return HapticFeedback.impactLight();
  }

  /**
   * לשונית / מקטע — סרגל הלשוניות, «עוד» וכלי השיט שלו, לשוניות מקטעים, גלולות בחירה.
   * iOS: טיק Selection (כמו שהיה — מרגיש נכון שם). אנדרואיד: Impact Light — ה-Selection שם כמעט
   * לא מורגש, וזה מה שגרם לסרגל להרגיש חלש ולא תואם לשאר כפתורי הניווט.
   */
  static tab() {
    return Platform.OS === 'android' ? HapticFeedback.impactLight() : HapticFeedback.selection();
  }

  /** פעולה — כפתור CTA, שליחה, FAB, כפתור פעולה בשיט */
  static action() {
    return HapticFeedback.impactLight();
  }

  /** בחירת ערך עדינה — גלגל/סליידר, אימוג׳י, מתג, שורה ברשימת בחירה, מעבר תמונה */
  static select() {
    return HapticFeedback.selection();
  }

  /** לחיצה ארוכה / תחילת גרירה או הקלטה / פעולה הרסנית בכפתור */
  static press() {
    return HapticFeedback.impactMedium();
  }

  /**
   * רטט לפתיחת תפריט / מגירה — לא תלוי ב־"רטט להתראות".
   * @deprecated מעדיף `triggerDrawerMenuHaptic()` (ייבוא ישיר)
   */
  static drawerMenuTap = () => triggerDrawerMenuHaptic();
}
