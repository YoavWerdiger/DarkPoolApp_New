import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View, Appearance, type ViewInstance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { captureRef } from 'react-native-view-shot';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SoftUI } from '../components/ui/softUiPalette';
import { LIGHT_CANVAS, LIGHT_CARD, LIGHT_TEXT_PRIMARY, PURE_WHITE } from '../components/ui/designTokensStatic';

/** הצלבה בין שני מראות — בלי לוח צבע אטום. */
const THEME_BLEND_MS = 260;

/** automatic mode: dark from 19:00 to 07:00 (device time), light during the day */
export function isNightHour(d: Date = new Date()): boolean {
  const h = d.getHours();
  return h >= 19 || h < 7;
}

interface ThemeContextType {
  isDarkMode: boolean;
  /** manual switch — also turns the automatic mode off */
  toggleTheme: () => void;
  /** dark / light follows the time of day (default for everyone) */
  themeAuto: boolean;
  setThemeAuto: (auto: boolean) => void;
  /** one call for the settings picker: by the time of day / always light / always dark */
  setThemeMode: (mode: 'auto' | 'light' | 'dark') => void;
  backgroundImage: string;
  theme: {
    background: string;
    cardBackground: string;
    textPrimary: string;
    textSecondary: string;
    textTertiary: string;
    border: string;
    headerBorder: string;
    switchTrackOff: string;
    switchThumbOff: string;
  };
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function buildTheme(isDarkMode: boolean): ThemeContextType['theme'] {
  return {
    background: isDarkMode ? SoftUI.canvas : LIGHT_CANVAS,
    cardBackground: isDarkMode ? SoftUI.surface1 : LIGHT_CARD,
    textPrimary: isDarkMode ? SoftUI.textPrimary : LIGHT_TEXT_PRIMARY,
    textSecondary: isDarkMode ? SoftUI.textSecondary : 'rgba(0,0,0,0.65)',
    textTertiary: isDarkMode ? SoftUI.textMuted : 'rgba(0,0,0,0.45)',
    border: isDarkMode ? SoftUI.borderSubtle : 'rgba(0,0,0,0.10)',
    headerBorder: isDarkMode ? SoftUI.borderSubtle : 'rgba(0,0,0,0.08)',
    // בדארק מסילה בהירה יותר — אגודל שחור צריך ניגוד מולה
    switchTrackOff: isDarkMode ? '#3A3A3C' : '#E5E5E7',
    switchThumbOff: isDarkMode ? PURE_WHITE : PURE_WHITE
  };
}

/**
 * עוטף תת-עץ בערכה כהה קבועה (למשל תמונת שיתוף) — בלי לשנות את ערכת האפליקציה.
 */
export const ForceDarkTheme: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const parent = useTheme();
  const value = useMemo(
    () => ({ ...parent, isDarkMode: true, theme: buildTheme(true) }),
    [parent],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // ברירת מחדל מהתקנה: לייט. המשתמש יכול לעבור לדארק בהגדרות (נשמר ב-appSettings)
  const [isDarkMode, setIsDarkMode] = useState(() => isNightHour());
  const [themeAuto, setThemeAutoState] = useState(true);
  /**
   * הערכה השמורה נטענת מ-AsyncStorage — עד אז לא מרנדרים את האפליקציה,
   * אחרת היא מצוירת שנייה בדארק (ברירת המחדל) ואז «קופצת» ללייט.
   * ה-splash הנייטיב נשאר על המסך בזמן הזה (מוסתר רק ב-AppLaunchScreen).
   */
  const [hydrated, setHydrated] = useState(false);
  const [overlayUri, setOverlayUri] = useState<string | null>(null);
  const [blendEpoch, setBlendEpoch] = useState(0);
  const shellRef = useRef<ViewInstance>(null);
  const toggleLock = useRef(false);
  const ignoreHydrate = useRef(false);
  const mounted = useRef(true);
  const pendingNext = useRef<boolean | null>(null);
  const blendArmed = useRef(false);
  const animatedEpoch = useRef(0);
  const loadFailTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overlayOpacity = useSharedValue(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (loadFailTimer.current) clearTimeout(loadFailTimer.current);
    };
  }, []);

  useEffect(() => {
    loadTheme();
    // רשת ביטחון — אם AsyncStorage נתקע, לא להשאיר את האפליקציה ריקה
    const t = setTimeout(() => setHydrated(true), 1500);
    return () => clearTimeout(t);
  }, []);

  const loadTheme = async () => {
    try {
      const saved = await AsyncStorage.getItem('appSettings');
      if (saved && !ignoreHydrate.current) {
        const parsedSettings = JSON.parse(saved);
        // only a user who picked a mode by hand keeps it; everyone else follows the time of day
        if (parsedSettings.themeMode === 'manual') {
          setThemeAutoState(false);
          setIsDarkMode(parsedSettings.darkMode ?? false);
        } else {
          setIsDarkMode(isNightHour());
        }
      }
    } catch (error) {
    } finally {
      setHydrated(true);
    }
  };

  const clearLoadFail = useCallback(() => {
    if (loadFailTimer.current) {
      clearTimeout(loadFailTimer.current);
      loadFailTimer.current = null;
    }
  }, []);

  const endBlend = useCallback(() => {
    clearLoadFail();
    pendingNext.current = null;
    blendArmed.current = false;
    toggleLock.current = false;
    setOverlayUri(null);
  }, [clearLoadFail]);

  const failOpen = useCallback(() => {
    const next = pendingNext.current;
    if (next != null) setIsDarkMode(next);
    endBlend();
  }, [endBlend]);

  useLayoutEffect(() => {
    if (blendEpoch === 0 || animatedEpoch.current === blendEpoch) return;
    const next = pendingNext.current;
    if (next == null) return;
    animatedEpoch.current = blendEpoch;
    overlayOpacity.value = 1;
    setIsDarkMode(next);
    // הערכה החדשה צריכה להיות מצוירת מתחת לצילום לפני שהדעיכה מתחילה, אחרת הפריימים הראשונים נתקעים על ה-re-render.
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        overlayOpacity.value = withTiming(
          0,
          { duration: THEME_BLEND_MS, easing: Easing.out(Easing.cubic) },
          (finished) => {
            if (finished) runOnJS(endBlend)();
          },
        );
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [blendEpoch, endBlend, overlayOpacity]);

  const onOverlayLoad = useCallback(() => {
    if (blendArmed.current) return;
    blendArmed.current = true;
    clearLoadFail();
    setBlendEpoch((epoch) => epoch + 1);
  }, [clearLoadFail]);

  const switchTo = useCallback((next: boolean, manual: boolean | null) => {
    if (toggleLock.current) return;
    if (next === isDarkMode && manual == null) return;
    ignoreHydrate.current = true;

    void (async () => {
      try {
        const saved = await AsyncStorage.getItem('appSettings');
        const settings = saved ? JSON.parse(saved) : {};
        const patch = manual == null ? {} : { themeMode: manual ? 'manual' : 'auto', darkMode: next };
        await AsyncStorage.setItem('appSettings', JSON.stringify({ ...settings, ...patch }));
      } catch (error) {
      }
    })();
    if (next === isDarkMode) return;
    toggleLock.current = true;
    pendingNext.current = next;

    void (async () => {
      let uri: string | null = null;
      try {
        if (shellRef.current) {
          uri = await captureRef(shellRef, {
            format: 'jpg',
            quality: 0.92,
            result: 'tmpfile',
          });
        }
      } catch (error) {
        uri = null;
      }
      if (!mounted.current) return;
      if (!uri) {
        failOpen();
        return;
      }
      overlayOpacity.value = 0;
      setOverlayUri(uri);
      clearLoadFail();
      loadFailTimer.current = setTimeout(() => {
        if (!blendArmed.current) failOpen();
      }, 900);
    })();
  }, [clearLoadFail, failOpen, isDarkMode, overlayOpacity]);

  const toggleTheme = useCallback(() => {
    setThemeAutoState(false);
    switchTo(!isDarkMode, true);
  }, [isDarkMode, switchTo]);

  const setThemeAuto = useCallback(
    (auto: boolean) => {
      setThemeAutoState(auto);
      switchTo(auto ? isNightHour() : isDarkMode, !auto);
    },
    [isDarkMode, switchTo],
  );

  const setThemeMode = useCallback(
    (mode: 'auto' | 'light' | 'dark') => {
      if (mode === 'auto') {
        setThemeAuto(true);
        return;
      }
      setThemeAutoState(false);
      switchTo(mode === 'dark', true);
    },
    [setThemeAuto, switchTo],
  );

  // automatic mode: follow the clock — checked every minute and when the app comes back
  useEffect(() => {
    if (!hydrated || !themeAuto) return;
    const check = () => {
      const night = isNightHour();
      if (night !== isDarkMode) switchTo(night, null);
    };
    check();
    const t = setInterval(check, 60_000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [hydrated, themeAuto, isDarkMode, switchTo]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));

  const backgroundImage = isDarkMode 
    ? `${process.env.EXPO_PUBLIC_SUPABASE_URL!}/storage/v1/object/public/backgrounds/1.png`
    : `${process.env.EXPO_PUBLIC_SUPABASE_URL!}/storage/v1/object/public/backgrounds/2.png`;

  const theme = buildTheme(isDarkMode);

  // חלונות מערכת (מקלדת, דיאלוגים של iOS) לפי ערכת האפליקציה ולא לפי הטלפון
  useEffect(() => {
    if (!hydrated) return;
    try {
      Appearance.setColorScheme(isDarkMode ? 'dark' : 'light');
    } catch {
      /* noop */
    }
  }, [isDarkMode, hydrated]);

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleTheme, themeAuto, setThemeAuto, setThemeMode, backgroundImage, theme }}>
      <View ref={shellRef} collapsable={false} style={[styles.shell, { backgroundColor: theme.background }]}>
        {hydrated ? children : null}
        {overlayUri ? (
          <Animated.View pointerEvents="none" style={[styles.overlay, overlayStyle]}>
            <Image
              source={{ uri: overlayUri }}
              resizeMode="stretch"
              fadeDuration={0}
              accessible={false}
              onLoad={onOverlayLoad}
              onError={failOpen}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : null}
      </View>
    </ThemeContext.Provider>
  );
};

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 2,
  },
});
