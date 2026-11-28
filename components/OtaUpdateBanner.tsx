import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeIn,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import * as Updates from 'expo-updates';
import i18n from '../lib/i18n';
import { TEXT_DIR } from '../lib/i18n/language';
import { useDesignTokens } from './ui/DesignTokens';
import { useTheme } from '../context/ThemeContext';
import { APP_TYPE } from './ui/appType';
import { APP_LAYOUT } from './ui/appLayout';
import UIButton from './ui/UIButton';
import { logger } from '../utils/logger';

const TAG = 'ota';
/** Don't ask the update server more than once in this window when the app comes back to the foreground */
const MIN_CHECK_GAP_MS = 10 * 60 * 1000;
const LOGO_DARK = { uri: 'https://wpmrtczbfcijoocguime.supabase.co/storage/v1/object/public/app-media/image%20(3).png' };
const LOGO_LIGHT = require('../assets/branding/welcome-logo-light.png');
const RING = 220;

/** Slow concentric pulses behind the logo — something is ready, calmly */
function Pulse({ delay, color }: { delay: number; color: string }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => {
      t.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1, false);
    }, delay);
    return () => {
      clearTimeout(id);
      cancelAnimation(t);
    };
  }, [delay, reduce, t]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.5 * (1 - t.value),
    transform: [{ scale: 0.6 + t.value * 0.6 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.pulse, { borderColor: color }, style]} />;
}

/**
 * OTA updates without the store: on launch and whenever the app returns to the foreground, check
 * the update server and download a new JS bundle in the background. When one is ready, a full-screen
 * page offers the restart (or later). Does nothing in Expo Go / dev, where expo-updates is disabled.
 */
export default function OtaUpdateBanner() {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [restarting, setRestarting] = useState(false);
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
  const accent = colors.text.accent;

  return (
    <Modal visible transparent={false} animationType="fade" statusBarTranslucent onRequestClose={() => setDismissed(true)}>
      <View style={[styles.root, { backgroundColor: colors.background.primary, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.center}>
          <View style={styles.stage}>
            <Pulse delay={0} color={accent} />
            <Pulse delay={800} color={accent} />
            <Pulse delay={1600} color={accent} />
            <Animated.View entering={FadeIn.duration(400)}>
              <Image source={isDarkMode ? LOGO_DARK : LOGO_LIGHT} style={styles.logo} contentFit="contain" />
            </Animated.View>
          </View>
          <Text style={[styles.title, { color: colors.text.primary }]}>{i18n.t('auto.components__OtaUpdateBanner.title')}</Text>
          <Text style={[styles.body, { color: colors.text.secondary }]}>{i18n.t('auto.components__OtaUpdateBanner.body')}</Text>
        </View>

        <View style={styles.actions}>
          <UIButton
            title={i18n.t('auto.components__OtaUpdateBanner.restart')}
            variant="primary"
            size="lg"
            fullWidth
            loading={restarting}
            onPress={() => {
              setRestarting(true);
              void Updates.reloadAsync();
            }}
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
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  stage: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  pulse: { position: 'absolute', width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2 },
  logo: { width: RING * 0.62, height: RING * 0.62 },
  title: { ...APP_TYPE.pageTitle, textAlign: 'center', writingDirection: TEXT_DIR },
  body: { ...APP_TYPE.body, textAlign: 'center', writingDirection: TEXT_DIR, maxWidth: 320 },
  actions: { gap: 8 },
});
