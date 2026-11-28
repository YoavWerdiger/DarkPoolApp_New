import { UI_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { legacyAlert } from '../../utils/appDialog';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import UICard from '../../components/ui/UICard';
import type { PortfoliosStackParamList } from '../../navigation/PortfoliosStack';
import { ChatSessionBackdrop } from '../../components/chat/ChatSessionBackdrop';
import { PortfolioScreenHeader } from './components/PortfolioScreenHeader';
import {
  parsePortfolioCsv,
  RECOMMENDED_CSV_HEADERS,
  type ParseResult,
} from '../../services/portfolios/portfolioImport';
import { bulkCreateTransactions } from '../../services/portfolios';
import { TRANSACTION_LABELS } from './portfolioConstants';
import {
  JOURNAL_LAYOUT,
  journalCardBodyStyle,
  journalCardTitleStyle,
  journalPhysicalRightText,
} from '../Journal/journalLayout';
import { PORTFOLIO_FORM } from './portfolioLayout';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { blackAlpha, whiteAlpha, brandGreenAlpha } from '../../components/ui/designTokensStatic';

type Nav = NativeStackNavigationProp<PortfoliosStackParamList, 'ImportTransactions'>;
type Route = RouteProp<PortfoliosStackParamList, 'ImportTransactions'>;

export default function ImportTransactionsScreen() {
  const tokens = useDesignTokens();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { portfolioId } = route.params;

  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handlePickFile = useCallback(async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setFileName(asset.name);
      const content = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: 'utf8',
      });
      const parsed = parsePortfolioCsv(content, portfolioId);
      setParseResult(parsed);
    } catch (err) {
      legacyAlert(i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s1'), i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s2'));
    }
  }, [portfolioId]);

  const handleImport = useCallback(async () => {
    if (!parseResult || parseResult.validRows.length === 0) return;
    try {
      setSubmitting(true);
      const inputs = parseResult.validRows
        .map((r) => r.transaction!)
        .filter(Boolean);
      const inserted = await bulkCreateTransactions(inputs);
      legacyAlert(
        i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s3'),
        i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s4', { v0: inserted, v1: parseResult.invalidRows.length > 0
            ? `\n${parseResult.invalidRows.length} שורות נדחו.`
            : '' }),
        [
          {
            text: i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s5'),
            onPress: () => {
              navigation.replace('PortfolioDetail', { portfolioId });
            },
          },
        ]
      );
    } catch (err) {
      legacyAlert(i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s1'), i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s6'));
    } finally {
      setSubmitting(false);
    }
  }, [parseResult, portfolioId, navigation]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: 'transparent', direction: UI_DIR },
        scroll: { flex: 1, backgroundColor: 'transparent' },
        scrollContent: {
          paddingHorizontal: PORTFOLIO_FORM.screenPadH,
          paddingTop: 4,
          paddingBottom: 80,
        },
        section: {
          marginBottom: JOURNAL_LAYOUT.cardStackGap,
        },
        sectionCard: {
          padding: JOURNAL_LAYOUT.cardPadding,
        },
        sectionTitle: {
          ...journalCardTitleStyle,
          color: tokens.colors.text.primary,
          marginBottom: JOURNAL_LAYOUT.cardTitleToBodyGap,
          alignSelf: 'stretch',
        },
        sectionText: {
          ...journalCardBodyStyle,
          color: tokens.colors.text.secondary,
          alignSelf: 'stretch',
        },
        codeBox: {
          backgroundColor: blackAlpha(0.3),
          borderRadius: 16,
          padding: 12,
          marginTop: 10,
          borderWidth: 1,
          borderColor: tokens.colors.border.subtle,
        },
        codeText: {
          fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
          fontSize: 11,
          color: tokens.colors.text.secondary,
          writingDirection: 'ltr',
          textAlign: 'left',
        },
        pickBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingVertical: 14,
          backgroundColor: tokens.colors.primary.main,
          borderRadius: 28,
          marginTop: 8,
        },
        pickBtnText: {
          fontSize: 15,
          fontWeight: '700',
          color: tokens.colors.text.inverse,
          ...journalPhysicalRightText,
        },
        previewSummary: {
          flexDirection: 'row',
          gap: 12,
          marginBottom: 12,
        },
        summaryCard: {
          flex: 1,
          padding: 12,
          borderRadius: 20,
          alignItems: 'center',
          borderWidth: 1,
        },
        summaryNumber: {
          fontSize: 22,
          fontWeight: '700',
          writingDirection: 'ltr',
        },
        summaryLabel: {
          fontSize: 11,
          color: tokens.colors.text.tertiary,
          marginTop: 4,
          ...journalPhysicalRightText,
          textAlign: 'center',
        },
        previewRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 8,
          gap: 8,
          borderTopWidth: 1,
          borderTopColor: tokens.colors.border.subtle,
        },
        previewSymbol: {
          width: 60,
          fontSize: 12,
          fontWeight: '700',
          color: tokens.colors.text.primary,
          writingDirection: 'ltr',
          textAlign: 'left',
        },
        previewType: {
          width: 70,
          fontSize: 11,
          color: tokens.colors.text.secondary,
          ...journalPhysicalRightText,
        },
        previewAmount: {
          flex: 1,
          fontSize: 12,
          color: tokens.colors.text.primary,
          textAlign: 'left',
          writingDirection: 'ltr',
        },
        invalidRow: {
          padding: 8,
          backgroundColor: 'rgba(255, 68, 68, 0.06)',
          borderRadius: 16,
          marginVertical: 4,
          borderWidth: 1,
          borderColor: 'rgba(255, 68, 68, 0.20)',
        },
        invalidText: {
          fontSize: 12,
          color: tokens.colors.text.danger,
          ...journalPhysicalRightText,
        },
        importBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingVertical: 16,
          backgroundColor: tokens.colors.primary.main,
          borderRadius: 28,
          marginTop: 16,
        },
        importBtnText: {
          fontSize: 16,
          fontWeight: '700',
          color: tokens.colors.text.inverse,
          ...journalPhysicalRightText,
        },
        fileNameRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          padding: 12,
          backgroundColor: tokens.colors.background.tertiary,
          borderWidth: 0,
          borderRadius: 18,
          marginTop: 12,
        },
        fileNameText: {
          flex: 1,
          fontSize: 13,
          color: tokens.colors.primary.main,
          fontWeight: '600',
          writingDirection: 'ltr',
          textAlign: 'left',
        },
      }),
    [tokens]
  );

  return (
    <View style={styles.root}>
      <ChatSessionBackdrop />
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top']}>
        <PortfolioScreenHeader
          title={i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s7')}
          onBack={() => navigation.goBack()}
        />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {/* Instructions */}
          <View style={styles.section}>
            <UICard variant="soft" padding="none" disableBlur contentContainerStyle={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s8')}</Text>
            <Text style={styles.sectionText}>
              {i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s9')}{' '}
              <Text style={{ fontWeight: '700' }}>BUY, SELL, DEPOSIT, WITHDRAWAL, FEE, DIVIDEND</Text>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s10')}
            </Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>
                {i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s11', { v0: RECOMMENDED_CSV_HEADERS.join(','), v1: '\n', v2: '\n', v3: '\n' })}</Text>
            </View>

            <TouchableOpacity
              style={styles.pickBtn}
              onPress={() => {
                void HapticFeedback.impactLight();
                void handlePickFile();
              }}
              activeOpacity={0.85}
            >
              <Ionicons
                name="cloud-upload"
                size={20}
                color={tokens.colors.text.inverse}
              />
              <Text style={styles.pickBtnText}>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s12')}</Text>
            </TouchableOpacity>

            {fileName ? (
              <View style={styles.fileNameRow}>
                <Ionicons
                  name="document"
                  size={18}
                  color={tokens.colors.primary.main}
                />
                <Text style={styles.fileNameText} numberOfLines={1}>
                  {fileName}
                </Text>
              </View>
            ) : null}
            </UICard>
          </View>

          {/* Preview */}
          {parseResult ? (
            <View style={styles.section}>
              <UICard variant="soft" padding="none" disableBlur contentContainerStyle={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s13')}</Text>
              <View style={styles.previewSummary}>
                <View
                  style={[
                    styles.summaryCard,
                    {
                      borderColor: brandGreenAlpha(0.30),
                      backgroundColor: brandGreenAlpha(0.06),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.summaryNumber,
                      { color: tokens.colors.primary.main },
                    ]}
                  >
                    {parseResult.validRows.length}
                  </Text>
                  <Text style={styles.summaryLabel}>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s14')}</Text>
                </View>
                <View
                  style={[
                    styles.summaryCard,
                    {
                      borderColor: 'rgba(255, 68, 68, 0.30)',
                      backgroundColor: 'rgba(255, 68, 68, 0.06)',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.summaryNumber,
                      { color: tokens.colors.text.danger },
                    ]}
                  >
                    {parseResult.invalidRows.length}
                  </Text>
                  <Text style={styles.summaryLabel}>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s15')}</Text>
                </View>
                <View
                  style={[
                    styles.summaryCard,
                    {
                      borderColor: tokens.colors.border.subtle,
                      backgroundColor: whiteAlpha(0.04),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.summaryNumber,
                      { color: tokens.colors.text.primary },
                    ]}
                  >
                    {parseResult.totalRows}
                  </Text>
                  <Text style={styles.summaryLabel}>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s16')}</Text>
                </View>
              </View>

              {parseResult.validRows.slice(0, 10).map((r) => {
                const t = r.transaction!;
                const amount =
                  t.type === 'buy' || t.type === 'sell'
                    ? `${t.quantity} × ${t.price}`
                    : `${(t as any).amount}`;
                return (
                  <View key={r.rowIndex} style={styles.previewRow}>
                    <Text style={styles.previewSymbol}>
                      {(t as any).symbol ?? '—'}
                    </Text>
                    <Text style={styles.previewType}>
                      {TRANSACTION_LABELS[t.type]}
                    </Text>
                    <Text style={styles.previewAmount} numberOfLines={1}>
                      {amount}
                    </Text>
                  </View>
                );
              })}

              {parseResult.validRows.length > 10 ? (
                <Text
                  style={[styles.sectionText, { textAlign: 'center', marginTop: 8 }]}
                >{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s17', { v0: parseResult.validRows.length - 10 })}</Text>
              ) : null}

              {parseResult.invalidRows.length > 0 ? (
                <View style={{ marginTop: 12 }}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: tokens.colors.text.danger },
                    ]}
                  >{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s18', { v0: parseResult.invalidRows.length })}</Text>
                  {parseResult.invalidRows.slice(0, 5).map((r) => (
                    <View key={r.rowIndex} style={styles.invalidRow}>
                      <Text style={styles.invalidText}>{i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s19', { v0: r.rowIndex, v1: r.error })}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <TouchableOpacity
                style={[
                  styles.importBtn,
                  (parseResult.validRows.length === 0 || submitting) && {
                    opacity: 0.5,
                  },
                ]}
                onPress={() => {
                  void HapticFeedback.medium();
                  void handleImport();
                }}
                disabled={parseResult.validRows.length === 0 || submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator color={tokens.colors.text.inverse} />
                ) : (
                  <Ionicons
                    name="checkmark"
                    size={22}
                    color={tokens.colors.text.inverse}
                  />
                )}
                <Text style={styles.importBtnText}>
                  {submitting
                    ? i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s20')
                    : i18n.t('auto.screens__Portfolios__ImportTransactionsScreen.s21', { v0: parseResult.validRows.length })}
                </Text>
              </TouchableOpacity>
              </UICard>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
