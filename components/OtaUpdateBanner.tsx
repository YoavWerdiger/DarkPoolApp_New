import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeIn,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Updates from 'expo-updates';
import i18n from '../lib/i18n';
import { TEXT_DIR } from '../lib/i18n/language';
import { useDesignTokens } from './ui/DesignTokens';
import { useTheme } from '../context/ThemeContext';
import { HapticFeedback } from '../utils/hapticFeedback';
import { APP_TYPE } from './ui/appType';
import { APP_LAYOUT } from './ui/appLayout';
import UIButton from './ui/UIButton';
import { logger } from '../utils/logger';

const TAG = 'ota';
/** Don't ask the update server more than once in this window when the app comes back to the foreground */
const MIN_CHECK_GAP_MS = 10 * 60 * 1000;
const LOGO_DARK = { uri: 'https://wpmrtczbfcijoocguime.supabase.co/storage/v1/object/public/app-media/image%20(3).png' };
const LOGO_LIGHT = require('../assets/branding/welcome-logo-light.png');
const LOGO = 260;
/** «התקנה» אופטימית לפני ה-reload: העדכון כבר ירד, אבל מעבר מיידי לספלאש מרגיש כמו קריסה */
const INSTALL_MS = 1800;
const DONE_HOLD_MS = 350;

/**
 * OTA updates without the store: on launch and whenever the app returns to the foreground, check
 * the update server and download a new JS bundle in the background. When one is ready, a full-screen
 * page offers the restart (or later). Does nothing in Expo Go / dev, where expo-updates is disabled.
 */
export default function OtaUpdateBanner() {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [phase, setPhase] = useState<'offer' | 'installing' | 'done'>('offer');
  const progress = useSharedValue(0);
  const pulse = useSharedValue(1);

  const reload = useCallback(() => {
    void Updates.reloadAsync().catch((e) => {
      logger.warn(TAG, 'reload failed', e);
      setPhase('offer');
    });
  }, []);

  const finishInstall = useCallback(() => {
    setPhase('done');
    void HapticFeedback.success();
    setTimeout(reload, DONE_HOLD_MS);
  }, [reload]);

  const startInstall = useCallback(() => {
    if (phase !== 'offer') return;
    void HapticFeedback.impactLight();
    setPhase('installing');
    if (reduceMotion) {
      setTimeout(finishInstall, 600);
      return;
    }
    // הלוגו «נושם» והפס מתמלא — מהר בהתחלה ומאט לקראת הסוף, כמו התקנה אמיתית
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.04, { duration: 450, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 450, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    progress.value = withTiming(1, { duration: INSTALL_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(finishInstall)();
    });
  }, [phase, reduceMotion, finishInstall, pulse, progress]);

  const logoStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const barStyle = useAnimatedStyle(() => ({ width: `${interpolate(progress.value, [0, 1], [4, 100])}%` }));
  const busy = useRef(false);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    if (__DEV__ || !Updates.isEnabled || busy.current || ready) return;
    if (Date.now() - lastCheck.current < MIN_CHECK_GAP_MS) return;
    busy.current = true;
    lastCheck.current = Date.now();
    try {
      const res = await Updates.checkForUpdateAsync();
      if (!res.isAvailable) return;
      const fetched = await Updates.fetchUpdateAsync();
      if (fetched.isNew) setReady(true);
    } catch (e) {
      // Offline / server hiccup — try again on the next foreground
      logger.warn(TAG, 'update check failed', e);
    } finally {
      busy.current = false;
    }
  }, [ready]);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void check();
    });
    return () => sub.remove();
  }, [check]);

  if (!ready || dismissed) return null;
  const { colors } = tokens;
  const installing = phase !== 'offer';
  const title =
    phase === 'offer'
      ? i18n.t('auto.components__OtaUpdateBanner.title')
      : phase === 'installing'
        ? i18n.t('auto.components__OtaUpdateBanner.installing')
        : i18n.t('auto.components__OtaUpdateBanner.done');

  return (
    <Modal
      visible
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!installing) setDismissed(true);
      }}
    >
      <View style={[styles.root, { backgroundColor: colors.background.primary, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.center}>
          <View style={styles.stage}>
            <Animated.View entering={FadeIn.duration(500)} style={logoStyle}>
              <Image source={isDarkMode ? LOGO_DARK : LOGO_LIGHT} style={styles.logo} contentFit="contain" tintColor={colors.text.primary} />
            </Animated.View>
          </View>
          <Animated.Text key={phase} entering={FadeIn.duration(250)} style={[styles.title, { color: colors.text.primary }]}>
            {title}
          </Animated.Text>
          {installing ? null : (
            <Text style={[styles.body, { color: colors.text.secondary }]}>{i18n.t('auto.components__OtaUpdateBanner.body')}</Text>
          )}
        </View>

        {installing ? (
          <Animated.View entering={FadeIn.duration(200)} style={styles.installWrap}>
            <View style={[styles.track, { backgroundColor: colors.background.tertiary }]}>
              <Animated.View
                style={[styles.fill, { backgroundColor: colors.primary.main }, reduceMotion ? { width: '100%' } : barStyle]}
              />
            </View>
            <View style={styles.statusRow}>
              {phase === 'done' ? (
                <Animated.View entering={FadeIn.duration(200)}>
                  <Ionicons name="checkmark-circle" size={18} color={colors.text.primary} />
                </Animated.View>
              ) : null}
              <Text style={[styles.status, { color: colors.text.secondary }]}>
                {phase === 'done'
                  ? i18n.t('auto.components__OtaUpdateBanner.restarting')
                  : i18n.t('auto.components__OtaUpdateBanner.installingSub')}
              </Text>
            </View>
          </Animated.View>
        ) : (
          <View style={styles.actions}>
            <UIButton
              title={i18n.t('auto.components__OtaUpdateBanner.restart')}
              variant="primary"
              size="lg"
              fullWidth
              onPress={startInstall}
            />
            <UIButton
              title={i18n.t('auto.components__OtaUpdateBanner.later')}
              variant="ghost"
              size="lg"
              fullWidth
              textStyle={{ color: colors.text.secondary }}
              onPress={() => setDismissed(true)}
            />
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  stage: { alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  logo: { width: LOGO, height: LOGO },
  title: { ...APP_TYPE.pageTitle, textAlign: 'center', writingDirection: TEXT_DIR },
  body: { ...APP_TYPE.body, textAlign: 'center', writingDirection: TEXT_DIR, maxWidth: 320 },
  actions: { gap: 8 },
  // אותו גובה כמו שני הכפתורים — המסך לא קופץ כשהם מתחלפים בפס
  installWrap: { minHeight: 112, justifyContent: 'center', gap: 12, paddingHorizontal: 8 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  status: { ...APP_TYPE.caption, textAlign: 'center', writingDirection: TEXT_DIR },
});
