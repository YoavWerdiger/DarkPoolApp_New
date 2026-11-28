import i18n from '../../lib/i18n';
import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { SettingsActionRow, SettingsGlassCard } from '../../components/profile/ProfileSettingsUI';
import { settingsBodyType, settingsCaptionType, settingsHebrewText, settingsRowType } from '../../components/profile/settingsType';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { UI_DIR } from '../../lib/i18n/direction';
import { TEXT_DIR } from '../../lib/i18n/language';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { FileText, Trash2, Mail } from '../../components/ui/icons';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** מה נאסף ולמה — תואם ל-PrivacyInfo.xcprivacy ולטפסי Data Safety / Privacy Label */
const SECTIONS: { key: string; icon: IconName }[] = [
  { key: 'account', icon: 'person-circle-outline' },
  { key: 'trading', icon: 'stats-chart-outline' },
  { key: 'content', icon: 'chatbubbles-outline' },
  { key: 'purchases', icon: 'card-outline' },
  { key: 'broker', icon: 'link-outline' },
  { key: 'device', icon: 'phone-portrait-outline' },
  { key: 'diagnostics', icon: 'pulse-outline' },
];

const t = (k: string) => i18n.t(`auto.screens__Profile__PrivacyDataScreen.${k}`);

/**
 * «הפרטיות שלך»: איזה מידע האפליקציה שומרת, למה, ומה אפשר לעשות איתו —
 * בשפת העיצוב של מסכי הפרופיל (SettingsGlassCard, טוקנים, כיוון לפי השפה).
 */
export default function PrivacyDataScreen({ navigation }: { navigation: any }) {
  const tokens = useDesignTokens();
  const c = tokens.colors;

  const title = { ...settingsHebrewText, ...settingsRowType, color: c.text.primary, writingDirection: TEXT_DIR } as const;
  const body = { ...settingsHebrewText, ...settingsBodyType, color: c.text.secondary, writingDirection: TEXT_DIR } as const;
  const caption = { ...settingsHebrewText, ...settingsCaptionType, color: c.text.tertiary, writingDirection: TEXT_DIR } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background.primary }} edges={['top', 'bottom']}>
      <ChatSubScreenHeader title={t('title')} onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          paddingTop: APP_LAYOUT.sectionHeaderToContent,
          paddingBottom: 48,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* הבטחות בשורה אחת — מה אנחנו לא עושים */}
        <SettingsGlassCard style={{ padding: APP_LAYOUT.cardPadding }}>
          <View style={[styles.heroIcon, { backgroundColor: c.background.tertiary }]}>
            <Ionicons name="shield-checkmark-outline" size={26} color={c.primary.main} />
          </View>
          <Text style={[title, { marginTop: 12 }]}>{t('heroTitle')}</Text>
          <Text style={[body, { marginTop: APP_LAYOUT.titleSubtitleGap }]}>{t('heroBody')}</Text>
          <View style={{ gap: 8, marginTop: 14 }}>
            {(['promise1', 'promise2', 'promise3'] as const).map((k) => (
              <View key={k} style={[styles.promiseRow, { direction: UI_DIR }]}>
                <Ionicons name="checkmark-circle" size={18} color={c.primary.main} />
                <Text style={[body, { flex: 1, color: c.text.primary }]}>{t(k)}</Text>
              </View>
            ))}
          </View>
        </SettingsGlassCard>

        <Text style={[caption, styles.groupLabel]}>{t('collectedLabel')}</Text>
        <SettingsGlassCard>
          {SECTIONS.map((s, i) => (
            <View
              key={s.key}
              style={[
                styles.dataRow,
                { direction: UI_DIR },
                i < SECTIONS.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border.divider },
              ]}
            >
              <View style={[styles.rowIcon, { backgroundColor: c.background.tertiary }]}>
                <Ionicons name={s.icon} size={20} color={c.text.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={title}>{t(`${s.key}Title`)}</Text>
                <Text style={[body, { marginTop: 2 }]}>{t(`${s.key}Items`)}</Text>
                <View style={[styles.purposePill, { backgroundColor: c.background.tertiary }]}>
                  <Text style={[caption, { color: c.text.secondary }]}>{t(`${s.key}Why`)}</Text>
                </View>
              </View>
            </View>
          ))}
        </SettingsGlassCard>

        <Text style={[caption, styles.groupLabel]}>{t('controlLabel')}</Text>
        <SettingsGlassCard>
          <SettingsActionRow
            title={t('fullPolicy')}
            icon={FileText}
            onPress={() => {
              void HapticFeedback.selection();
              navigation.navigate('LegalWebView', { kind: 'privacy' });
            }}
          />
          <SettingsActionRow
            title={t('contactPrivacy')}
            subtitle="support@darkpool.co.il"
            icon={Mail}
            onPress={() => {
              void HapticFeedback.selection();
              void Linking.openURL('mailto:support@darkpool.co.il').catch(() => undefined);
            }}
          />
          <SettingsActionRow
            title={t('deleteAccount')}
            subtitle={t('deleteAccountSub')}
            icon={Trash2}
            danger
            showDivider={false}
            onPress={() => {
              void HapticFeedback.impactLight();
              navigation.navigate('DeleteAccount');
            }}
          />
        </SettingsGlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  heroIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  promiseRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  groupLabel: { marginTop: 8, marginBottom: 8, paddingHorizontal: 4 },
  dataRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: APP_LAYOUT.cardPadding },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  purposePill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 8 },
});
