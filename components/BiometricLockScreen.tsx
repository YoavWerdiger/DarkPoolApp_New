import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Fingerprint } from 'lucide-react-native';
import i18n from '../lib/i18n';
import { TEXT_DIR } from '../lib/i18n/language';
import { useDesignTokens } from './ui/DesignTokens';
import { APP_TYPE } from './ui/appType';
import { APP_LAYOUT } from './ui/appLayout';
import UIButton from './ui/UIButton';

const BADGE = 120;

/**
 * App locked behind Face ID / Touch ID — same full-screen placeholder language as the update screen.
 * It lives in its own native Modal window: a fresh SafeAreaProvider seeded with the window's metrics gives
 * the right insets on the very first frame (the parent's came in as 0 first → the button jumped / sat low).
 */
export default function BiometricLockScreen({ onUnlock }: { onUnlock: () => void }) {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <LockContent onUnlock={onUnlock} />
    </SafeAreaProvider>
  );
}

function LockContent({ onUnlock }: { onUnlock: () => void }) {
  const { colors } = useDesignTokens();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { backgroundColor: colors.background.primary, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
      <View style={styles.center}>
        <View style={[styles.badge, { backgroundColor: colors.background.cardSolid, borderColor: colors.border.divider }]}>
          <Fingerprint size={52} color={colors.text.primary} strokeWidth={1.75} />
        </View>
        <Text style={[styles.title, { color: colors.text.primary }]}>{i18n.t('auto.App.s3')}</Text>
        <Text style={[styles.body, { color: colors.text.secondary }]}>{i18n.t('auto.App.s4')}</Text>
      </View>
      <UIButton title={i18n.t('auto.App.s5')} variant="primary" size="lg" fullWidth onPress={onUnlock} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { ...APP_TYPE.pageTitle, textAlign: 'center', writingDirection: TEXT_DIR },
  body: { ...APP_TYPE.body, textAlign: 'center', writingDirection: TEXT_DIR, maxWidth: 320 },
});
