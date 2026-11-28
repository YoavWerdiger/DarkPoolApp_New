import i18n from '../../lib/i18n';
import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Platform,
  Share,
} from 'react-native';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { ExternalLink, Share2 } from '../../components/ui/icons';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_TYPE } from '../../components/ui/appType';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import { settingsButtonLabelStyle, settingsHebrewText } from '../../components/profile/settingsType';
import { DayNavBlurButton, DRAWER_MENU_BUTTON_SIZE } from '../../components/ui/DayNavBlurButton';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { cardcomDocumentTypeLabelHe } from '../../utils/cardcomDocumentLabels';

type PreviewParams = {
  url: string;
  documentType?: string | null;
  documentNumber?: number | null;
  title?: string;
};

function looksLikePdf(url: string): boolean {
  const path = url.split('?')[0]?.toLowerCase() ?? '';
  return path.endsWith('.pdf') || /[?&](?:type|format)=pdf\b/i.test(url);
}

/** Android WebView often won't inline PDFs; Google Docs viewer is a pragmatic fallback. */
function webViewSourceUri(url: string): string {
  if (Platform.OS === 'android' && looksLikePdf(url)) {
    return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`;
  }
  return url;
}

export default function InvoiceDocumentPreviewScreen({ navigation, route }: any) {
  const tokens = useDesignTokens();
  const params = (route?.params || {}) as PreviewParams;
  const url = typeof params.url === 'string' ? params.url.trim() : '';
  const typeLabel = cardcomDocumentTypeLabelHe(params.documentType);
  const title =
    (typeof params.title === 'string' && params.title.trim()) ||
    typeLabel ||
    i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s1');

  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const sourceUri = useMemo(() => (url ? webViewSourceUri(url) : ''), [url]);

  const openExternal = async () => {
    void HapticFeedback.impactLight();
    if (!url) return;
    const can = await Linking.canOpenURL(url);
    if (can) await Linking.openURL(url);
  };

  const shareDocument = async () => {
    void HapticFeedback.selection();
    if (!url) return;
    try {
      await Share.share(
        Platform.OS === 'ios'
          ? { url, message: title }
          : { message: `${title}\n${url}` },
      );
    } catch {
      // user dismissed share sheet
    }
  };

  if (!url.startsWith('http')) {
    return (
      <SafeAreaView
        style={[styles.root, { backgroundColor: tokens.colors.background.primary }]}
        edges={['top', 'bottom']}
      >
        <ChatSubScreenHeader title={title} onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Text style={[styles.errorTitle, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s2')}</Text>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.secondaryBtn}>
            <Text style={[settingsHebrewText, settingsButtonLabelStyle, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s3')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: tokens.colors.background.primary }]}
      edges={['top', 'bottom']}
    >
      <ChatSubScreenHeader
        title={title}
        onBack={() => {
          void HapticFeedback.impactLight();
          navigation.goBack();
        }}
        rightSlot={
          <DayNavBlurButton
            onPress={() => void shareDocument()}
            size={DRAWER_MENU_BUTTON_SIZE}
            glassIntensity="subtle"
            accessibilityLabel={i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s4')}
          >
            <Share2 size={18} color={tokens.colors.text.primary} strokeWidth={2.2} />
          </DayNavBlurButton>
        }
      />

      {params.documentNumber != null ? (
        <Text style={[styles.meta, { color: tokens.colors.text.tertiary }]}>
          {i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s5')} {params.documentNumber}
          {typeLabel ? ` · ${typeLabel}` : ''}
        </Text>
      ) : null}

      <View style={[styles.webWrap, { backgroundColor: tokens.colors.background.cardSolid }]}>
        {failed ? (
          <View style={styles.center}>
            <Text style={[styles.errorTitle, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s6')}</Text>
            <Text style={[styles.errorBody, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s7')}</Text>
            <TouchableOpacity
              onPress={() => void openExternal()}
              activeOpacity={0.8}
              style={[
                styles.primaryBtn,
                { backgroundColor: tokens.colors.primary.main },
              ]}
            >
              <ExternalLink size={16} color={tokens.colors.text.inverse} strokeWidth={2.4} />
              <Text style={[styles.primaryBtnText, { color: tokens.colors.text.inverse }]}>{i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s8')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <WebView
            source={{ uri: sourceUri }}
            style={[styles.webView, { backgroundColor: tokens.colors.background.cardSolid }]}
            startInLoadingState
            onLoadStart={() => {
              setLoading(true);
              setFailed(false);
            }}
            onLoadEnd={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setFailed(true);
            }}
            onHttpError={() => {
              setLoading(false);
              setFailed(true);
            }}
            renderLoading={() => (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator color={tokens.colors.primary.main} />
              </View>
            )}
            allowsInlineMediaPlayback
            setSupportMultipleWindows={false}
            originWhitelist={['*']}
          />
        )}
        {loading && !failed ? (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator color={tokens.colors.primary.main} />
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.footer,
          {
            borderTopColor: tokens.colors.border.divider,
            backgroundColor: tokens.colors.background.primary,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => void openExternal()}
          activeOpacity={0.8}
          style={[
            styles.footerBtn,
            {
              backgroundColor: tokens.colors.background.navChrome,
            },
          ]}
        >
          <ExternalLink size={16} color={tokens.colors.text.primary} strokeWidth={2.4} />
          <Text style={[settingsHebrewText, settingsButtonLabelStyle, { color: tokens.colors.text.primary }]}>{i18n.t('auto.screens__Profile__InvoiceDocumentPreviewScreen.s8')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  meta: {
    ...settingsHebrewText,
    ...APP_TYPE.caption,
    textAlign: 'center',
    marginBottom: 6,
    paddingHorizontal: APP_LAYOUT.cardPadding,
  },
  webWrap: {
    flex: 1,
    overflow: 'hidden',
    marginHorizontal: APP_LAYOUT.cardStackGap,
    borderRadius: UI_CARD_RADIUS,
    borderWidth: 0,
  },
  webView: {
    flex: 1,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  errorTitle: {
    ...settingsHebrewText,
    ...APP_TYPE.body,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorBody: {
    ...settingsHebrewText,
    ...APP_TYPE.footnote,
    textAlign: 'center',
    marginBottom: 6,
  },
  primaryBtn: {
    marginTop: 8,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 14,
  },
  primaryBtnText: {
    ...settingsButtonLabelStyle,
  },
  secondaryBtn: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: UI_CARD_RADIUS,
    borderWidth: 0,
  },
});
