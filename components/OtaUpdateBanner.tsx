import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { BellRing } from 'lucide-react-native';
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
const BADGE = 120;
const SPLASH_LIGHT = require('../assets/splash-icon-light.png');
const SPLASH_DARK = require('../assets/splash-icon.png');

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
  const busy = useRef(false);
  const lastCheck = useRef(0);

  // The update is already downloaded — reload straight away, no spinner or re-render in between,
  // so the screen goes directly to the splash
  const reloading = useRef(false);
  const restart = useCallback(() => {
    if (reloading.current) return;
    reloading.current = true;
    void HapticFeedback.impactLight();
    // Without options expo-updates shows its own white screen with a spinner. Instead: the splash
    // itself (same background and logo as app.json's splash, per theme), no spinner, fading out.
    const splash = Image.resolveAssetSource(isDarkMode ? SPLASH_DARK : SPLASH_LIGHT);
    void Updates.reloadAsync({
      reloadScreenOptions: {
        backgroundColor: isDarkMode ? '#000000' : '#F4F2F1',
        ...(splash?.uri ? { image: { url: splash.uri, width: 200, height: 200 } } : {}),
        imageResizeMode: 'contain',
        spinner: { enabled: false },
        fade: true,
      },
    }).catch((e) => {
      logger.warn(TAG, 'reload failed', e);
      reloading.current = false;
    });
  }, [isDarkMode]);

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

  return (
    <Modal
      visible
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!reloading.current) setDismissed(true);
      }}
    >
      <View style={[styles.root, { backgroundColor: colors.background.primary, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.center}>
          <Animated.View entering={FadeIn.duration(400)} style={styles.stage}>
            <View style={[styles.badge, { backgroundColor: colors.background.cardSolid, borderColor: colors.border.divider }]}>
              <BellRing size={52} color={colors.text.primary} strokeWidth={1.75} />
            </View>
          </Animated.View>
          <Text style={[styles.title, { color: colors.text.primary }]}>{i18n.t('auto.components__OtaUpdateBanner.title')}</Text>
          <Text style={[styles.body, { color: colors.text.secondary }]}>{i18n.t('auto.components__OtaUpdateBanner.body')}</Text>
        </View>

        <View style={styles.actions}>
          <UIButton
            title={i18n.t('auto.components__OtaUpdateBanner.restart')}
            variant="primary"
            size="lg"
            fullWidth
            onPress={restart}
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
  stage: { alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  badge: { width: BADGE, height: BADGE, borderRadius: BADGE / 2, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  title: { ...APP_TYPE.pageTitle, textAlign: 'center', writingDirection: TEXT_DIR },
  body: { ...APP_TYPE.body, textAlign: 'center', writingDirection: TEXT_DIR, maxWidth: 320 },
  actions: { gap: 8 },
});
