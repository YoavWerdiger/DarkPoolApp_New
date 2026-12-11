import { ROOT_DIR } from './lib/i18n/direction';
import { PUSH_OPTIONS, pushPopListeners } from './navigation/chatStackTransition';
import i18n from './lib/i18n';
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { DarkTheme, DefaultTheme, NavigationContainer, Theme as NavTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import AuthStack from './navigation/AuthStack';
import MainTabs from './navigation/MainTabs';
import MainNativeTabs from './navigation/MainNativeTabs';
import AppMenuScreen from './screens/Menu/AppMenuScreen';
import NewsEconomicCalendarScreen from './screens/News/NewsEconomicCalendarScreen';
import LearningStack from './navigation/LearningStack';
import JournalStack from './navigation/JournalStack';
import TweetsScreen from './screens/Tweets/TweetsScreen';
import WatchlistScreen from './screens/Watchlist/WatchlistScreen';
import NewsEarningsScreen from './screens/News/NewsEarningsScreen';
import MarketsHeatmapScreen from './screens/Markets/MarketsHeatmapScreen';
import LikedArticlesScreen from './screens/News/LikedArticlesScreen';

import { USE_TAB_BAR } from './navigation/navMode';
import ProfileStack from './navigation/ProfileStack';
import AdminStack from './navigation/AdminStack';
import { View, Text, StyleSheet, AppState, TouchableOpacity, Platform, Modal } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AuroraHost } from './components/VideoBackground';
import "./global.css";
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import OnboardingNavigator from './navigation/OnboardingNavigator';
import { RegistrationProvider, useRegistration } from './context/RegistrationContext';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { useAppBootstrap } from './hooks/useAppBootstrap';
import ScheduledUpdatesService from './services/scheduledUpdates';
import { NotificationService } from './services/notificationService';
import { initSentry, Sentry } from './utils/sentry';
import { ToastProvider } from './components/ui/Toast';
import { AppDialogProvider } from './components/ui/AppDialogProvider';
import { logger } from './utils/logger';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppLaunchScreen } from './components/AppLaunchScreen';
import ForceUpdateGate from './components/ForceUpdateGate';
import BiometricLockScreen from './components/BiometricLockScreen';
import OtaUpdateBanner from './components/OtaUpdateBanner';
import OfflineBanner from './components/OfflineBanner';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { HapticFeedback } from './utils/hapticFeedback';
import { rootNavigationRef, type NavigateByName } from './navigation/rootNavigationRef';
import PublicProfileScreen from './screens/Profile/PublicProfileScreen';
import StoryViewerScreen from './screens/Stories/StoryViewerScreen';
import AddStoryScreen from './screens/Stories/AddStoryScreen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens, enableFreeze } from 'react-native-screens';
import { isRegistrationComplete } from './services/authService';
import { APP_SYSTEM_BACKGROUND, applyAppSystemUI } from './lib/androidSystemUI';
import { installAppFont } from './components/ui/appFont';
import { useLoadAppFonts } from './components/ui/useLoadAppFonts';
import {
  buildNotificationNavigateArgs,
  resolveNotificationNavTarget,
} from './lib/notificationRouting';
import { warmChatGroupOnPress } from './services/appPrefetch';
import { lockAndroidChatSoftInput } from './components/chat/androidChatKeyboard';
import { ShareIntentProvider } from 'expo-share-intent';
import { useIncomingShare } from './hooks/useIncomingShare';
import { clearShareTargets } from './lib/shareTargets';
import { DeviceConflictScreen } from './components/DeviceConflictScreen';
import { checkActiveDevice, installDeviceClaimOnSignIn, subscribeActiveDevice } from './services/deviceSession';
import { track } from './lib/analytics';
import { silent } from './utils/silentError';
import { whiteAlpha, BRAND_GREEN, PURE_BLACK, PURE_WHITE } from './components/ui/designTokensStatic';
// מסכים לא-פעילים (כל ה-stacks ב-Drawer נשארים טעונים) מוקפאים ולא מתרנדרים ברקע —
// משחרר את ה-JS thread ומשפר משמעותית את חלקות הניווט והאינטראקציות.
enableScreens(true);
enableFreeze(true);

initSentry();

const Stack = createNativeStackNavigator();

/** Dark theme for Navigation Background/card — DefaultTheme is light and paints white under edge-to-edge bars. */
const AppNavigationTheme: NavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: BRAND_GREEN,
    background: APP_SYSTEM_BACKGROUND,
    card: APP_SYSTEM_BACKGROUND,
    border: whiteAlpha(0.06),
    text: PURE_WHITE,
    notification: BRAND_GREEN,
  },
};

function AppContent() {
  const { user, isLoading, passwordRecoveryMode, signOut } = useAuth();
  const { isDarkMode, theme: appTheme } = useTheme();
  const canvas = isDarkMode ? APP_SYSTEM_BACKGROUND : appTheme.background;
  // «More» pages slide in as a whole page: an opaque canvas — on the root's transparent content only their
  // components moved over the page underneath
  const MORE_PAGE_OPTIONS = { ...PUSH_OPTIONS, contentStyle: { backgroundColor: canvas } };
  const navigationTheme = useMemo<NavTheme>(() => {
    if (isDarkMode) return AppNavigationTheme;
    return {
      ...DefaultTheme,
      colors: {
        ...DefaultTheme.colors,
        primary: BRAND_GREEN,
        background: appTheme.background,
        card: appTheme.cardBackground,
        text: appTheme.textPrimary,
        border: appTheme.border,
        notification: BRAND_GREEN,
      },
    };
  }, [
    appTheme.background,
    appTheme.border,
    appTheme.cardBackground,
    appTheme.textPrimary,
    isDarkMode,
  ]);
  const { data: registrationData } = useRegistration();
  const [biometricLocked, setBiometricLocked] = useState(false);
  const [biometricChecked, setBiometricChecked] = useState(false);
  const appState = useRef(AppState.currentState);
  const [launchDone, setLaunchDone] = useState(false);
  const [appRevealed, setAppRevealed] = useState(false);
  const revealApp = useCallback(() => setAppRevealed(true), []);
  const finishLaunch = useCallback(() => setLaunchDone(true), []);
  /** רק אחרי מעבר ראשון מ-loading — לנקות סשן רישום ישן ב-cold start בלי לפגוע ב-Google/OTP חי */
  const bootAuthHandledRef = useRef(false);
  // באמצע אשף הרישום עבור אותו משתמש מחובר — לא מדלגים ל-Main גם אם הפרופיל עוד לא מעודכן
  const midRegistrationWizard =
    !!user &&
    (registrationData.pendingAuthUserId === user.id ||
      (registrationData.isGoogleSignUp && registrationData.googleUserId === user.id) ||
      (registrationData.emailVerified &&
        !!registrationData.email &&
        registrationData.email.toLowerCase() === (user.email || '').toLowerCase()));
  // passwordRecoveryMode חוסם Main בזמן איפוס סיסמה — אחרי signIn רגיל הדגל מנוקה
  const registrationDone =
    isRegistrationComplete(user) && !midRegistrationWizard && !passwordRecoveryMode;
  // Warm/hydrate רק אחרי רישום מלא — לא לבזבז רשת באמצע OTP
  useAppBootstrap(user?.id, !isLoading && registrationDone);

  // מכשיר פעיל יחיד: התחברות טרייה תופסת את המכשיר; מכשיר שנזרק → מסך התנתקות
  useEffect(() => installDeviceClaimOnSignIn(), []);
  const [deviceConflict, setDeviceConflict] = useState(false);
  useEffect(() => {
    if (isLoading || !user?.id || !registrationDone) {
      setDeviceConflict(false);
      return;
    }
    let alive = true;
    const check = async () => {
      const state = await checkActiveDevice();
      if (alive) setDeviceConflict(state === 'conflict');
    };
    void check();
    const unsubscribe = subscribeActiveDevice(user.id, () => {
      if (alive) setDeviceConflict(true);
    });
    const appStateSub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void check();
    });
    return () => {
      alive = false;
      unsubscribe();
      appStateSub.remove();
    };
  }, [isLoading, user?.id, registrationDone]);

  // Cold start: סשן OTP/רישום לא-הושלם בלי כוונת המשך פעילה → Welcome (לא Onboarding)
  // לא רצים בזמן recovery — אחרת מסלקים את סשן ה-OTP לפני מסך סיסמה חדשה
  useEffect(() => {
    if (isLoading || bootAuthHandledRef.current) return;
    bootAuthHandledRef.current = true;
    if (!user || passwordRecoveryMode) return;
    if (isRegistrationComplete(user) || midRegistrationWizard) return;
    void signOut(true);
  }, [isLoading, user, passwordRecoveryMode, midRegistrationWizard, signOut]);

  // ── נעילה ביומטרית (נבנה מחדש) ──
  // 1) בדיקה אחת לכל משתמש (לפי id) — נפילה רגעית של user ל-null (רענון סשן) לא מאפסת ולא מכבה את ההגדרה
  //    (ההגדרה נמחקת רק בהתנתקות אמיתית — AuthContext.signOut).
  // 2) חלון האימות עצמו מוציא את האפליקציה לרקע (אנדרואיד: background→active אמיתי) — מתעלמים מהמעברים
  //    בזמן האימות ושנייה וחצי אחריו.
  // 3) חזרה מרקע נועלת רק אחרי שהיה ברקע לפחות BIOMETRIC_GRACE_MS — מעבר קצר (התראה, החלפת אפליקציה לרגע)
  //    לא מקפיץ אימות שוב ושוב.
  // 4) «סשן» נזכר גם אחרי שהמערכת הורגת את האפליקציה ברקע (אנדרואיד: בוחר תמונות / מצלמה / רכישה בחנות):
  //    זמן הפעילות / האימות האחרון נשמר ב-AsyncStorage, ובהפעלה מחדש בתוך החלון לא מבקשים שוב.
  const BIOMETRIC_GRACE_MS = 5 * 60_000;
  const BIOMETRIC_SESSION_KEY = 'biometric_session_last_active_at';
  const userId = user?.id ?? null;
  const biometricAuthInFlightRef = useRef(false);
  const biometricAuthEndedAtRef = useRef(0);
  const backgroundAtRef = useRef<number | null>(null);
  const checkedUserIdRef = useRef<string | null>(null);

  const isBiometricEnabled = useCallback(async (): Promise<boolean> => {
    try {
      const saved = await AsyncStorage.getItem('appSettings');
      return !!(saved && JSON.parse(saved).biometricAuth);
    } catch {
      return false;
    }
  }, []);

  const runBiometricAuth = useCallback(async () => {
    if (biometricAuthInFlightRef.current) return;
    biometricAuthInFlightRef.current = true;
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: i18n.t('auto.App.s1'),
        cancelLabel: i18n.t('auto.App.s2'),
        disableDeviceFallback: false,
      });
      if (result.success) {
        setBiometricLocked(false);
        void AsyncStorage.setItem(BIOMETRIC_SESSION_KEY, String(Date.now())).catch(silent('App'));
      }
    } catch {
      /* נשאר נעול — כפתור «פתח» בתוך מסך הנעילה */
    } finally {
      biometricAuthInFlightRef.current = false;
      biometricAuthEndedAtRef.current = Date.now();
    }
  }, []);
  const attemptBiometricAuth = runBiometricAuth;

  // בדיקה בכניסה — פעם אחת לכל משתמש
  useEffect(() => {
    if (!userId || !registrationDone || isLoading) return;
    if (checkedUserIdRef.current === userId) {
      if (!biometricChecked) setBiometricChecked(true);
      return;
    }
    checkedUserIdRef.current = userId;
    void (async () => {
      const enabled = await isBiometricEnabled();
      if (enabled) {
        // אומת / היה פעיל לפני פחות מ-5 דקות (גם אם המערכת סגרה את האפליקציה בינתיים) — בלי לבקש שוב
        const last = Number((await AsyncStorage.getItem(BIOMETRIC_SESSION_KEY).catch(() => null)) || 0);
        if (last && Date.now() - last < BIOMETRIC_GRACE_MS) {
          setBiometricChecked(true);
          return;
        }
        setBiometricLocked(true);
        setBiometricChecked(true);
        await runBiometricAuth();
        return;
      }
      setBiometricChecked(true);
    })();
  }, [userId, registrationDone, isLoading, biometricChecked, isBiometricEnabled, runBiometricAuth]);

  // «פעיל עכשיו» נשמר גם בזמן שימוש רציף (כל 30 שנ׳). אחרת טעינה מחדש באמצע סשן (עדכון OTA, קריסה)
  // נראית כמו פתיחה קרה אחרי >5 דק׳ — וזיהוי הפנים קופץ שוב ושוב בלי שיצאו מהאפליקציה.
  useEffect(() => {
    if (!userId || !registrationDone || biometricLocked) return;
    const stamp = () => {
      if (appState.current === 'active') {
        void AsyncStorage.setItem(BIOMETRIC_SESSION_KEY, String(Date.now())).catch(silent('App'));
      }
    };
    stamp();
    const id = setInterval(stamp, 30_000);
    return () => clearInterval(id);
  }, [userId, registrationDone, biometricLocked]);

  // התנתקות: אין משתמש → בלי נעילה (ההגדרה עצמה נמחקת ב-signOut)
  useEffect(() => {
    if (userId) return;
    setBiometricLocked(false);
  }, [userId]);

  // נעילה ביומטרית רק אחרי שההרשמה הסתיימה (לא באמצע שלבי ההרשמה — יציאה לאימייל/SMS לקוד)
  const registrationDoneRef = useRef(registrationDone);
  registrationDoneRef.current = registrationDone;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextState) => {
      appState.current = nextState;
      // מעבר שנגרם מחלון האימות עצמו (או שנייה וחצי אחריו) — לא יציאה אמיתית מהאפליקציה
      if (biometricAuthInFlightRef.current || Date.now() - biometricAuthEndedAtRef.current < 1500) return;
      if (!userIdRef.current || !registrationDoneRef.current) return;

      if (nextState === 'background') {
        backgroundAtRef.current = Date.now();
        // הסשן נמדד מהיציאה — נשמר גם אם המערכת תהרוג את האפליקציה ברקע
        void AsyncStorage.setItem(BIOMETRIC_SESSION_KEY, String(Date.now())).catch(silent('App'));
        void NotificationService.syncPermissionOnResume();
        // נועלים כבר ביציאה — בלי הבזק תוכן בחזרה / ב-app switcher
        if (await isBiometricEnabled()) setBiometricLocked(true);
        return;
      }
      // חזרה לחזית — לפי «היינו ברקע», לא לפי המצב הקודם (בחלק מהמכשירים יש inactive באמצע,
      // ואז הנעילה נשארה והאימות נשאל שוב ושוב)
      if (nextState === 'active' && backgroundAtRef.current != null) {
        void NotificationService.syncPermissionOnResume();
        const awayMs = Date.now() - backgroundAtRef.current;
        backgroundAtRef.current = null;
        if (awayMs < BIOMETRIC_GRACE_MS) {
          setBiometricLocked(false);
          return;
        }
        if (await isBiometricEnabled()) {
          setBiometricLocked(true);
          await runBiometricAuth();
        } else {
          setBiometricLocked(false);
        }
      }
    });
    return () => subscription.remove();
  }, [isBiometricEnabled, runBiometricAuth]);

  useEffect(() => {
    HapticFeedback.init();
  }, []);

  useEffect(() => {
    const mode = isDarkMode ? 'dark' : 'light';
    void applyAppSystemUI(mode).catch((error) => {
      logger.warn('App', 'Failed to configure Android system UI', error);
    });

    // Modals / sheets / keyboard can leave system bars in a bad state — re-apply on resume.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void applyAppSystemUI(mode);
      }
    });
    return () => sub.remove();
  }, [isDarkMode]);

  // אתחול עדכונים מתוזמנים
  useEffect(() => {
    // משיכת נתונים כלכליים מספקים חיצוניים רצה בשרת (economic-scheduler ב-cron) —
    // לא מהמכשיר, כדי שמפתחות הספקים לא יהיו ב-bundle. נשאר רק stop לניקוי.
    void user;

    return () => {
      ScheduledUpdatesService.stopScheduledUpdates();
    };
  }, [user, registrationDone, isLoading]);

  // משתמש חדש (Google / pending payment) — העברה ל-Onboarding בלי לדלג ל-Main
  // הוסר: navigation לא צריך להיות ב-useEffect כי ה-conditional rendering כבר מטפל בזה

  // טיפול בהתראות — tap (foreground/background) + cold start
  useEffect(() => {
    if (!user || !registrationDone) return;

    const handledKeys = new Set<string>();

    const responseKey = (response: {
      notification: { request: { identifier: string }; date?: number };
    }) =>
      `${response.notification.request.identifier}:${response.notification.date ?? ''}`;

    const navigateFromNotificationData = (raw: unknown) => {
      const data =
        raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
      const target = resolveNotificationNavTarget(data);
      if (target.kind === 'chat' && user.id && target.groupId) {
        lockAndroidChatSoftInput();
        warmChatGroupOnPress(user.id, target.groupId);
      }
      const args = buildNotificationNavigateArgs(target);

      const attempt = (triesLeft: number) => {
        if (!rootNavigationRef.isReady()) {
          if (triesLeft <= 0) {
            logger.warn('App', 'Notification navigation skipped — nav not ready');
            return;
          }
          setTimeout(() => attempt(triesLeft - 1), 120);
          return;
        }
        try {
          if (args.params) {
            (rootNavigationRef as unknown as NavigateByName).navigate(args.name, args.params);
          } else {
            rootNavigationRef.navigate(args.name as never);
          }
        } catch (navError) {
          logger.error('App', 'Notification navigation failed', navError);
        }
      };
      attempt(25);
    };

    const handleResponse = (response: {
      notification: {
        request: { identifier: string; content: { data?: unknown } };
        date?: number;
      };
    }) => {
      const key = responseKey(response);
      if (handledKeys.has(key)) return;
      handledKeys.add(key);
      navigateFromNotificationData(response.notification.request.content.data);
      NotificationService.clearLastNotificationResponse();
    };

    const receivedSubscription = NotificationService.addNotificationReceivedListener(
      (_notification) => {},
    );

    const responseSubscription =
      NotificationService.addNotificationResponseReceivedListener(handleResponse);

    let cancelled = false;
    void NotificationService.getLastNotificationResponse().then((response) => {
      if (cancelled || !response) return;
      handleResponse(response);
    });

    return () => {
      cancelled = true;
      receivedSubscription.remove();
      responseSubscription.remove();
    };
  }, [user, registrationDone]);

  useIncomingShare(!!user && registrationDone && biometricChecked && !biometricLocked);

  useEffect(() => {
    if (!isLoading && !user) clearShareTargets();
  }, [isLoading, user]);

  // מסך פתיחה: ממשיך מה-splash הנייטיב עד שה-Auth (וה-check הביומטרי) מוכנים.
  // עץ האפליקציה נטען מתחתיו רק כשהפס מלא ועומד (appRevealed) — כדי שה-mount הכבד לא ייפול על אנימציה.
  const bootReady = !isLoading && !(user && registrationDone && !biometricChecked);

  return (
    <View style={{ flex: 1, direction: ROOT_DIR, backgroundColor: canvas }}>
      {bootReady && (appRevealed || launchDone) && (
      <>
      {/* KeyboardProvider בתוך עץ LTR — ה-dummy translateX של הספרייה לא מתהפך מ-forceRTL כמו מחוץ למעטפת (פרודקשן ≠ Expo Go). */}
      <KeyboardProvider
        statusBarTranslucent={Platform.OS === 'android'}
        navigationBarTranslucent={Platform.OS === 'android'}
      >
      <AuroraHost>
      {/* edge-to-edge: רק style — backgroundColor/translucent נדחים באנדרואיד 15+ */}
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      {/* חייב להתאים ל־direction של ה־View המעטף — אחרת useLocale (rtl) לא תואם ל־Yoga (ltr) ו־react-native-drawer-layout מחשב translateX שגוי (רצועת מגירה בפרודקשן). */}
      <NavigationContainer
        ref={rootNavigationRef}
        direction={ROOT_DIR}
        theme={navigationTheme}
        onReady={__DEV__ || process.env.EXPO_PUBLIC_DEV_ROUTES ? runDevRouteTour : undefined}
        onStateChange={trackCurrentScreen}
      >
        <Stack.Navigator screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'transparent' },
          animation: 'fade',
        }}>
          {user && registrationDone ? (
            <>
              {/* בלי הקפאה ב-blur: כשיצירת סטורי / הצופה נפתחים מעל, הקהילה הוקפאה (enableFreeze)
                  ולפעמים לא «הופשרה» בחזרה — נראתה רגילה אבל לא הגיבה להקשות */}
              <Stack.Screen name="Main" component={USE_TAB_BAR ? MainNativeTabs : MainTabs} options={{ freezeOnBlur: false }} />
              {USE_TAB_BAR ? (
                <>
                  {/* The tools that aren't tabs — opened from the menu; same route names as in the drawer */}
                  <Stack.Screen name="Journal" component={JournalStack} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="Tweets" component={TweetsScreen} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="NewsEarnings" component={NewsEarningsScreen} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="NewsCalendar" component={NewsEconomicCalendarScreen} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="Courses" component={LearningStack} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="Watchlist" component={WatchlistScreen} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="Markets" component={WatchlistScreen} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="MarketsHeatmap" component={MarketsHeatmapScreen} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  <Stack.Screen name="NewsLiked" component={LikedArticlesScreen} options={MORE_PAGE_OPTIONS} listeners={pushPopListeners} />
                  {/* The menu — a sheet from the bottom */}
                  <Stack.Screen
                    name="AppMenu"
                    component={AppMenuScreen}
                    // «עוד» — our own sheet (edge to edge, like News) on a transparent route; the screen draws the
                    // backdrop + sheet and pops itself after the close animation
                    options={{
                      presentation: 'transparentModal',
                      animation: 'fade',
                      contentStyle: { backgroundColor: 'transparent' },
                      headerShown: false,
                    }}
                  />
                </>
              ) : null}
              <Stack.Screen name="Profile" component={ProfileStack} />
              <Stack.Screen name="Admin" component={AdminStack} />
              {/* פיתוח בלבד — השוואת תוויות (screens/Dev/LabelLabScreen) */}
              {__DEV__ ? <Stack.Screen name="DevLabelLab" component={require('./screens/Dev/LabelLabScreen').default} /> : null}
              {/* פרופיל ציבורי של משתמש — נפתח מכל מקום (lib/openUserProfile) */}
              {/* A sheet over the current screen, not a page — transparent so the screen underneath stays visible */}
              <Stack.Screen
                name="PublicProfile"
                component={PublicProfileScreen}
                options={{
                  presentation: 'transparentModal',
                  // 'fade' like StoryViewer — with 'none' the dismissed transparent modal could stay over the screen (frozen touches)
                  animation: 'fade',
                  headerShown: false,
                  gestureEnabled: false,
                  contentStyle: { backgroundColor: 'transparent' },
                }}
              />
              {/* צופה הסטוריז — מסך (לא Modal של RN): transparentModal כדי שבמשיכה למטה ייראה המסך שמתחת (lib/storyViewerSession) */}
              {/* יצירת סטורי — מסך רגיל בסטאק (push/pop), לא מודל נייטיב: גם Modal של RN וגם fullScreenModal
                  השאירו אחרי שיתוף שכבת UIKit שקופה שבלעה נגיעות (JS חי, הנגיעות לא הגיעו לקהילה) */}
              <Stack.Screen
                name="AddStory"
                component={AddStoryScreen}
                options={{
                  presentation: 'card',
                  animation: 'slide_from_bottom',
                  headerShown: false,
                  gestureEnabled: false,
                  contentStyle: { backgroundColor: PURE_BLACK },
                }}
              />
              <Stack.Screen
                name="StoryViewer"
                component={StoryViewerScreen}
                options={{
                  presentation: 'transparentModal',
                  animation: 'fade',
                  headerShown: false,
                  gestureEnabled: false,
                  contentStyle: { backgroundColor: 'transparent' },
                }}
              />
            </>
          ) : midRegistrationWizard && !passwordRecoveryMode ? (
            <>
              {/* אשף רישום פעיל (OTP/Google באמצע) — ממשיכים Onboarding רק עם כוונת המשך */}
              <Stack.Screen name="Onboarding" component={OnboardingNavigator} />
              <Stack.Screen name="Auth" component={AuthStack} />
            </>
          ) : (
            // מנותק / סשן לא-הושלם / recovery — נשארים ב-Auth
            // (registrationDone כבר false כש-passwordRecoveryMode; ענף נפרד גרם ל-remount
            // של AuthStack באמצע OTP וזריקת משתמש ל-Main)
            <Stack.Screen name="Auth" component={AuthStack} />
          )}
        </Stack.Navigator>
      </NavigationContainer>

      {deviceConflict && registrationDone && !biometricLocked ? (
        <DeviceConflictScreen
          onSignOut={() => {
            setDeviceConflict(false);
            void signOut();
          }}
        />
      ) : null}

      {/* נעילה ביומטרית: ה-Modal תמיד ממונט ורק visible משתנה — הסרה של Modal פתוח (Fabric) השאירה
          «מעטפת» שקופה במסך מלא מעל כל האפליקציה שבלעה את כל ההקשות (המסך «קפא» אחרי סטורי) */}
      {registrationDone && (
        // Modal ולא View: חלון נייטיב שנפתח מעל כל Modal פתוח (תצוגת מדיה / סטורי) — View בתוך העץ לא מכסה אותם
        <Modal visible={biometricLocked} animationType="none" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={() => {}}>
        <BiometricLockScreen onUnlock={attemptBiometricAuth} />
        </Modal>
      )}
      </AuroraHost>
      </KeyboardProvider>
      </>
      )}
      <OfflineBanner />
      {!launchDone && <AppLaunchScreen ready={bootReady} onRevealApp={revealApp} onFinish={finishLaunch} />}
    </View>
  );
}

/**
 * פיתוח בלבד: EXPO_PUBLIC_DEV_ROUTES="Main/DarkPool;Profile/Settings" — מעבר אוטומטי בין מסכים
 * כל 12 שניות (לצילומי סימולטור בבדיקות ממשק). בלי המשתנה — לא עושה כלום.
 */
/** אנליטיקס: צפייה במסך + שלבי ההרשמה (משפך) */
let lastTrackedScreen: string | null = null;
function trackCurrentScreen() {
  const name = rootNavigationRef.isReady() ? rootNavigationRef.getCurrentRoute()?.name : undefined;
  if (!name || name === lastTrackedScreen) return;
  lastTrackedScreen = name;
  track('screen_view', { screen: name });
  if (name.startsWith('Registration')) track('signup_step', { step: name });
}

function runDevRouteTour() {
  const spec: string | undefined = process.env.EXPO_PUBLIC_DEV_ROUTES;
  if (!spec) return;
  const routes: string[] = spec.split(';').map((r: string) => r.trim()).filter(Boolean);
  routes.forEach((route: string, i: number) => {
    setTimeout(() => {
      const [first, ...rest]: string[] = route.split('/');
      let params: Record<string, unknown> | undefined;
      for (let k = rest.length - 1; k >= 0; k--) {
        params = { screen: rest[k], ...(params ? { params } : {}) };
      }
      try {
        (rootNavigationRef as any).navigate(first, params);
        console.log('[dev-route]', route);
      } catch (e) {
        console.log('[dev-route] failed', route, String(e));
      }
    }, 6000 + i * 12000);
  });
}

export default function App() {
  const fontsLoaded = useLoadAppFonts();
  if (fontsLoaded) installAppFont();

  if (!fontsLoaded) {
    return (
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: APP_SYSTEM_BACKGROUND }} />
    );
  }

  return (
    <ShareIntentProvider>
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: APP_SYSTEM_BACKGROUND }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AuthProvider>
              <RegistrationProvider>
                <ToastProvider>
                  <AppDialogProvider>
                    {/* ErrorBoundary פנימי — קריסת UI לא מפרקת AuthProvider באמצע signOut */}
                    <ErrorBoundary>
                      <ForceUpdateGate>
                        <AppContent />
                        {/* OTA: download in the background, offer a one-tap restart */}
                        <OtaUpdateBanner />
                      </ForceUpdateGate>
                    </ErrorBoundary>
                  </AppDialogProvider>
                </ToastProvider>
              </RegistrationProvider>
            </AuthProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </ShareIntentProvider>
  );
}
