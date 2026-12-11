import { UI_DIR } from '../../../lib/i18n/direction';
import { ChatSheetTopoHeader } from '../../../components/chat/ChatBottomSheet';
import { GlassBackdrop, glassBg, useGlassBrand } from '../../../components/ui/GlassBackdrop';
import { SoftUI } from '../../../components/ui/softUiPalette';
import i18n from '../../../lib/i18n';
import { appLocale } from '../../../lib/i18n/locale';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Platform,
} from 'react-native';
import { ActivityIndicator } from '../../../components/ui/AppSpinner';
import { legacyAlert } from '../../../utils/appDialog';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { PortfoliosStackParamList } from '../../../navigation/PortfoliosStack';
import BottomSheet, {
  BOTTOM_SHEET_EDGE_HANDLE_HEIGHT,
  resolveFitContentSnapPoint,
} from '../../../components/ui/BottomSheet/BottomSheet';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import ExportTradeImage, {
  portfolioTradeToExportable,
  type ExportableTrade,
} from '../../../components/Journal/ExportTradeImage';
import {
  SHEET_BACKDROP_OPACITY,
  sheetContentBottomPadding,
} from '../../../components/ui/BottomSheet/sheetGlass';
import UIButton from '../../../components/ui/UIButton';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../../components/ui/appLayout';
import {
  appCardMetricLabelStyle,
  appFormFieldLabelStyle,
} from '../../../components/ui/appType';
import {
  formFieldInputStyle,
  formFieldNumericInputStyle,
  formFieldPlaceholderColor,
  formFieldShellStyle,
} from '../../../components/ui/formControl';
import { useTheme } from '../../../context/ThemeContext';
import {
  loadTrades,
  closeTrade,
  closeTradePartial,
  deleteTrade,
} from '../../../services/portfolios/portfolioTradeDerive';
import { getQuotes } from '../../../services/portfolios/portfolioPriceFeed';
import { clearHistoricalSeriesCache } from '../../../services/portfolios';
import type {
  Trade,
  PortfolioHolding,
} from '../portfolioTypes';
import { formatCurrency, formatPercent } from '../utils/format';
import { TickerLogo } from '../components/TickerLogo';
import { PositionCard } from '../components/PositionCard';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import {
  JOURNAL_TYPE,
  journalPhysicalRightText,
  journalSectionSubtitleStyle,
  journalSectionTitleStyle,
} from '../../Journal/journalLayout';
// סכומים עם פסיקי אלפים (QA 9.4): פורמט בהקלדה, פענוח על המספר הנקי
import { formatThousandsInput, parseFormattedNumber } from '../../../utils/numberInput';
import { EmptyState } from '../../../components/ui/EmptyState';
import { APP_TYPE } from '../../../components/ui/appType';
import { FloatingLabelField, FieldGroupLabel } from '../../../components/ui/FloatingLabelField';
import { useScreenActiveRef } from '../../../hooks/useScreenActiveRef';
import StaticDesignTokens from '../../../components/ui/DesignTokens';

const T = (k: string, v?: Record<string, unknown>) => i18n.t(`auto.screens__Portfolios__tabs__OpenTradesTab.${k}`, v);

const SCREEN_HEIGHT = Dimensions.get('window').height;
/** גובה תוכן שיט הסגירה האחרון — הפתיחה הבאה עולה ישר בגובה הנכון */
let lastCloseSheetHeight = 0;

interface Props {
  portfolioId: string;
  holdings: PortfolioHolding[];
  onChanged?: () => void;
  /** מסך לקריאה בלבד (תיק של מישהו אחר / Colmex) — לא להציג סגירה/עריכה */
  readOnly?: boolean;
  /** מפתח שמשתנה כל פעם שהמסך האב מרענן נתונים — גורם לטעינה מחדש של הטריידים */
  refreshKey?: number;
  /** הגיע מלחיצה בסקירה — הפוזיציה עולה ראשונה ומודגשת לרגע */
  focusSymbol?: string | null;
  onFocusConsumed?: () => void;
}

type Nav = NativeStackNavigationProp<PortfoliosStackParamList, 'PortfolioDetail'>;

export default function OpenTradesTab({
  portfolioId,
  holdings,
  onChanged,
  focusSymbol,
  onFocusConsumed,
  readOnly = false,
  refreshKey,
}: Props) {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [closeSheetH, setCloseSheetH] = useState(lastCloseSheetHeight);
  const closeSheetSnap = useMemo(
    () => [
      resolveFitContentSnapPoint({
        contentHeight: closeSheetH,
        screenHeight: SCREEN_HEIGHT,
        handlePx: BOTTOM_SHEET_EDGE_HANDLE_HEIGHT,
        initialEstimate: 0.62,
        maxSnap: 0.92,
      }),
    ],
    [closeSheetH],
  );
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [closingTrade, setClosingTrade] = useState<Trade | null>(null);
  const greenGlass = useGlassBrand();
  const [exitPriceText, setExitPriceText] = useState('');
  // כמות לסגירה — ברירת מחדל: הכל; פחות = סגירה חלקית (QA 9.2)
  const [closeQtyText, setCloseQtyText] = useState('');
  const [exitDate, setExitDate] = useState<Date>(new Date());
  const [showExitDatePicker, setShowExitDatePicker] = useState(false);
  const [showExitTimePicker, setShowExitTimePicker] = useState(false);
  const [tempExitDate, setTempExitDate] = useState<Date>(new Date());
  const [busy, setBusy] = useState(false);
  /** מחירים שנטענו ישירות מ-Finnhub/Yahoo עבור סימבולים שאינם ב-holdings */
  const [fetchedPrices, setFetchedPrices] = useState<Record<string, number>>({});
  const [exportTrade, setExportTrade] = useState<ExportableTrade | null>(null);

  // priceMap = holdings (מגיע מ-WebSocket realtime) + fetchedPrices (REST fallback)
  const priceMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const [sym, price] of Object.entries(fetchedPrices)) {
      if (price > 0) m[sym] = price;
    }
    for (const h of holdings) {
      if (h.last_price && h.symbol) m[h.symbol] = h.last_price;
    }
    return m;
  }, [holdings, fetchedPrices]);

  const load = useCallback(async () => {
    try {
      const data = await loadTrades(portfolioId, 'OPEN');
      setTrades(data);

      const symbols = Array.from(new Set(data.map((t) => t.symbol)));
      if (symbols.length > 0) {
        void getQuotes(symbols).then((quotesMap) => {
          const prices: Record<string, number> = {};
          for (const [sym, q] of quotesMap) {
            if (q.price > 0) prices[sym] = q.price;
          }
          setFetchedPrices(prices);
        });
      }
    } catch (err) {
      console.error('loadTrades (OPEN):', err);
    } finally {
      setLoading(false);
    }
  }, [portfolioId]);

  useEffect(() => {
    void load();
  }, [load]);

  // רענון מחירים חי כל 30ש — קריטי לתיקי Colmex (holdings ריקים, בלי WS)
  const screenActiveRef = useScreenActiveRef();
  useEffect(() => {
    if (trades.length === 0) return;
    const symbols = Array.from(new Set(trades.map((t) => t.symbol)));
    if (symbols.length === 0) return;

    const refreshPrices = () => {
      // מסך מוסתר / אפליקציה ברקע — לא מושכים מחירים
      if (!screenActiveRef.current) return;
      void getQuotes(symbols).then((quotesMap) => {
        const prices: Record<string, number> = {};
        for (const [sym, q] of quotesMap) {
          if (q.price > 0) prices[sym] = q.price;
        }
        if (Object.keys(prices).length > 0) setFetchedPrices(prices);
      });
    };

    const id = setInterval(refreshPrices, 30_000);
    return () => clearInterval(id);
  }, [trades, screenActiveRef]);

  const refreshKeyInitialized = useRef(false);
  useEffect(() => {
    if (!refreshKeyInitialized.current) {
      refreshKeyInitialized.current = true;
      return;
    }
    void load();
  }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const openCloseModal = useCallback(
    (trade: Trade) => {
      const guess = priceMap[trade.symbol];
      const now = new Date();
      setExitPriceText(guess ? guess.toFixed(2) : '');
      setCloseQtyText(String(trade.quantity));
      setExitDate(now);
      setTempExitDate(now);
      setShowExitDatePicker(false);
      setShowExitTimePicker(false);
      setClosingTrade(trade);
    },
    [priceMap]
  );

  const handleEditTrade = useCallback(
    (trade: Trade) => {
      void HapticFeedback.impactLight();
      navigation.navigate('AddTransaction', {
        portfolioId: trade.portfolio_id,
        initialMode: 'asset',
        editTradeId: trade.id,
      });
    },
    [navigation]
  );

  const handleDeleteTrade = useCallback(
    (trade: Trade) => {
      void HapticFeedback.impactLight();
      legacyAlert(
        i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s1'),
        i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s2', { v0: trade.symbol }),
        [
          { text: i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s3'), style: 'cancel' },
          {
            text: i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s4'),
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteTrade(trade.id);
                await load();
                onChanged?.();
              } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : String(err);
                legacyAlert(i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s5'), i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s6', { v0: msg }));
              }
            },
          },
        ]
      );
    },
    [load, onChanged]
  );

  const openShareImage = useCallback(
    (trade: Trade) => {
      void HapticFeedback.impactLight();
      const mapped = portfolioTradeToExportable(trade, {
        currentPrice: priceMap[trade.symbol],
      });
      if (!mapped) {
        legacyAlert(i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s7'), i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s8'));
        return;
      }
      setExportTrade(mapped);
    },
    [priceMap]
  );

  function formatDateForInput(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  const handleConfirmClose = useCallback(async () => {
    if (!closingTrade) return;
    const px = parseFormattedNumber(exitPriceText);
    if (!px || px <= 0) {
      legacyAlert(i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s5'), i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s9'));
      return;
    }
    const closeQty = parseFormattedNumber(closeQtyText.replace(/,/g, ''));
    if (!Number.isFinite(closeQty) || closeQty <= 0 || closeQty > closingTrade.quantity + 1e-9) {
      legacyAlert(
        i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s5'),
        i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s35', { v0: closingTrade.quantity }),
      );
      return;
    }
    const isPartial = closeQty < closingTrade.quantity - 1e-9;
    const finalDate = exitDate;

    const openedAt = new Date(closingTrade.entry_date);
    if (finalDate < openedAt) {
      legacyAlert(
        i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s10'),
        i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s11', { v0: formatDateForInput(openedAt) })
      );
      return;
    }
    if (finalDate > new Date()) {
      legacyAlert(i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s10'), i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s12'));
      return;
    }

    try {
      setBusy(true);
      if (isPartial) {
        await closeTradePartial(closingTrade.id, closeQty, px, finalDate.toISOString());
      } else {
        await closeTrade(closingTrade.id, px, finalDate.toISOString());
      }
      clearHistoricalSeriesCache(closingTrade.portfolio_id);
      setClosingTrade(null);
      setExitPriceText('');
      await new Promise((r) => setTimeout(r, 400));
      await load();
      onChanged?.();
    } catch (err: any) {
      console.error('quickCloseTrade error:', JSON.stringify(err), err?.message, err?.code);
      const msg =
        err?.message === 'not_authenticated'
          ? i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s13')
          : err?.message === 'trade_not_open'
            ? i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s14')
            : err?.message === 'trade_not_found'
              ? i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s15')
              : err?.message === 'trade_update_failed'
                ? i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s16')
                : i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s17', { v0: err?.message ?? err?.code ?? 'לא ידוע' });
      legacyAlert(i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s18'), msg);
    } finally {
      setBusy(false);
    }
  }, [closingTrade, closeQtyText, exitDate, exitPriceText, load, onChanged]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          paddingTop: 4,
          direction: UI_DIR,
        },
        cardsList: {
          gap: APP_LAYOUT.cardStackGap,
        },
        loading: { paddingVertical: 60, alignItems: 'center' },
        empty: {
          alignItems: 'center',
          paddingVertical: 60,
          gap: 8,
          direction: UI_DIR,
        },
        emptyTitle: {
          ...journalSectionTitleStyle,
          color: tokens.colors.text.primary,
          alignSelf: 'stretch',
          textAlign: 'center',
        },
        emptyText: {
          ...journalSectionSubtitleStyle,
          color: tokens.colors.text.tertiary,
          alignSelf: 'stretch',
          textAlign: 'center',
          paddingHorizontal: 30,
        },
        dirPill: {
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 999,
          borderWidth: 0,
          flexShrink: 0,
        },
        dirPillText: {
          ...appCardMetricLabelStyle,
          textAlign: 'center',
        },
        sheetTopo: {
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          direction: UI_DIR,
        },
        sheetBody: {
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          paddingTop: APP_LAYOUT.componentGap,
          gap: APP_LAYOUT.componentGap,
          direction: UI_DIR,
        },
        sheetHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        },
        sheetHeaderText: {
          flex: 1,
          minWidth: 0,
        },
        sheetHeaderRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        },
        sheetTitle: {
          ...journalSectionTitleStyle,
          color: tokens.colors.text.primary,
        },
        sheetSub: {
          ...journalSectionSubtitleStyle,
          marginTop: 2,
          color: tokens.colors.text.tertiary,
        },
        sheetInputBlock: {
          gap: APP_LAYOUT.stackGapSmall,
        },
        posCard: {
          backgroundColor: tokens.colors.background.cardSolid,
          borderRadius: UI_CARD_RADIUS,
          padding: APP_LAYOUT.cardPadding,
          gap: 14,
        },
        posStats: { flexDirection: 'row', justifyContent: 'space-between' },
        posStat: { flex: 1, gap: 2 },
        posStatLabel: { fontSize: 12, color: tokens.colors.text.secondary, textAlign: 'left' },
        posStatValue: { fontSize: 16, fontWeight: '600', color: tokens.colors.text.primary, fontVariant: ['tabular-nums'], textAlign: 'left' },
        marketChip: {
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          height: 32,
          paddingHorizontal: 12,
          borderRadius: 16,
          overflow: 'hidden',
        },
        marketChipText: { fontSize: 13, fontWeight: '600', color: tokens.colors.text.primary },
        resultCard: {
          backgroundColor: tokens.colors.background.cardSolid,
          borderRadius: UI_CARD_RADIUS,
          padding: APP_LAYOUT.cardPadding,
          gap: 4,
          alignItems: 'center',
        },
        resultLabel: { fontSize: 13, color: tokens.colors.text.secondary },
        resultValue: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
        resultFormula: { fontSize: 12, color: tokens.colors.text.tertiary, fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
        sheetLabel: {
          ...appFormFieldLabelStyle,
          color: tokens.colors.text.secondary,
        },
        sheetInputWrap: {
          ...formFieldShellStyle({ tokens, focused: false }),
          flexDirection: 'row',
          gap: 8,
          borderRadius: tokens.borderRadius.search,
          paddingHorizontal: 16,
          minHeight: 52,
          direction: 'ltr',
        },
        sheetInputPrefix: {
          ...formFieldInputStyle(tokens),
          color: tokens.colors.text.secondary,
          writingDirection: 'ltr',
        },
        sheetInput: {
          ...formFieldNumericInputStyle(tokens),
          flex: 1,
          minHeight: 52,
          textAlign: 'left',
          color: tokens.colors.text.primary,
        },
        pnlPreview: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: APP_LAYOUT.cardPadding,
          backgroundColor: tokens.colors.background.cardSolid,
          borderRadius: UI_CARD_RADIUS,
        },
        pnlPreviewLabel: {
          ...appCardMetricLabelStyle,
          color: tokens.colors.text.secondary,
        },
        pnlPreviewValue: {
          fontSize: JOURNAL_TYPE.cardMetricValueSecondary.fontSize,
          fontWeight: JOURNAL_TYPE.cardMetricValueSecondary.fontWeight,
          lineHeight: JOURNAL_TYPE.cardMetricValueSecondary.lineHeight,
          writingDirection: 'ltr',
          textAlign: 'right',
          fontVariant: ['tabular-nums'],
        },
        sheetActions: {
          gap: APP_LAYOUT.stackGapSmall,
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          paddingTop: APP_LAYOUT.componentGap,
        },
        dateRow: {
          flexDirection: 'row',
          gap: 8,
        },
        qtyChip: {
          flex: 1,
          height: 40,
          borderRadius: 20,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        },
        qtyChipText: {
          ...APP_TYPE.cardSubtitle,
          fontWeight: '600',
          color: tokens.colors.text.primary,
        },
        // אותו גובה ורדיוס כמו FloatingLabelField (60 / 26)
        datePill: {
          ...formFieldShellStyle({ tokens, focused: false }),
          borderWidth: 0,
          overflow: 'hidden',
          flex: 1,
          flexDirection: 'row',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 26,
          paddingHorizontal: 18,
          minHeight: 60,
        },
        datePillText: {
          ...formFieldInputStyle(tokens),
          color: tokens.colors.text.primary,
          textAlign: 'center',
          writingDirection: 'ltr',
        },
        qtyRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        qtyInputWrap: {
          flex: 1,
        },
        qtyHint: {
          marginTop: 6,
          fontSize: 13,
          color: tokens.colors.text.secondary,
          textAlign: 'right',
        },
        exitPickerOverlay: {
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          top: 0,
          backgroundColor: StaticDesignTokens.colors.onMedia.scrimMedium,
          justifyContent: 'flex-end',
          zIndex: 100,
        },
        exitPickerSheet: {
          backgroundColor: tokens.colors.background.primary,
          borderTopLeftRadius: tokens.borderRadius.xl,
          borderTopRightRadius: tokens.borderRadius.xl,
          paddingTop: APP_LAYOUT.componentGap,
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
          // safe area — הבורר יושב על קצה המסך
          paddingBottom: sheetContentBottomPadding(insets.bottom),
          direction: UI_DIR,
        },
        exitPickerTitle: {
          ...journalSectionTitleStyle,
          color: tokens.colors.text.primary,
          textAlign: 'center',
          marginBottom: 8,
        },
      }),
    [tokens, insets.bottom]
  );

  // פוזיציה שנבחרה בסקירה: ראשונה ברשימה ומודגשת לשתי שניות
  const [highlightSymbol, setHighlightSymbol] = useState<string | null>(null);
  useEffect(() => {
    if (!focusSymbol || loading) return;
    setHighlightSymbol(focusSymbol);
    onFocusConsumed?.();
    const id = setTimeout(() => setHighlightSymbol(null), 2000);
    return () => clearTimeout(id);
  }, [focusSymbol, loading, onFocusConsumed]);
  const [pinnedSymbol, setPinnedSymbol] = useState<string | null>(null);
  useEffect(() => {
    if (focusSymbol) setPinnedSymbol(focusSymbol);
  }, [focusSymbol]);
  const orderedTrades = useMemo(() => {
    if (!pinnedSymbol) return trades;
    return [...trades.filter((t) => t.symbol === pinnedSymbol), ...trades.filter((t) => t.symbol !== pinnedSymbol)];
  }, [trades, pinnedSymbol]);

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={tokens.colors.primary.main} />
      </View>
    );
  }

  if (trades.length === 0) {
    return (
      <EmptyState
        icon="document-text-outline"
        title={i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s19')}
        subtitle={i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s20')}
      />
    );
  }

  return (
    <View style={styles.root}>
      {/* כרטיס לכל פוזיציה (במקום טבלה) — סגירה ושיתוף מובנים */}
      <View style={styles.cardsList}>
        {orderedTrades.map((t) => (
          <PositionCard
            key={t.id}
            highlighted={highlightSymbol === t.symbol}
            trade={t}
            lastPrice={priceMap[t.symbol]}
            readOnly={readOnly}
            onClose={readOnly ? undefined : openCloseModal}
            onDelete={readOnly ? undefined : handleDeleteTrade}
            onShare={openShareImage}
            onEdit={readOnly ? undefined : handleEditTrade}
          />
        ))}
      </View>

      <ExportTradeImage
        trade={exportTrade}
        visible={!!exportTrade}
        onClose={() => setExportTrade(null)}
      />

      <BottomSheet
        isOpen={!!closingTrade}
        onClose={() => {
          setClosingTrade(null);
        }}
        snapPoints={closeSheetSnap}
        fitContent
        showHandle
        enablePanDownToClose
        topCornerRadius={tokens.borderRadius.xl}
        useModal
        edgeToEdge
        backgroundColor={tokens.colors.background.primary}
        backdropOpacity={SHEET_BACKDROP_OPACITY}
        showBrandBackground={false}
        showBrandWatermark={false}
        avoidKeyboard
        contentPaddingBottom={0}
      >
        {closingTrade ? (
          <View
            style={{
              position: 'relative',
              // safe area בתוך התוכן הנמדד — הגובה כולל אותו, הכפתורים לא נדחפים מתחת לקצה
              paddingBottom: sheetContentBottomPadding(insets.bottom),
            }}
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              if (!(h > 0)) return;
              lastCloseSheetHeight = h;
              setCloseSheetH((prev) => (Math.abs(prev - h) < 1 ? prev : h));
            }}
          >
            <View style={styles.sheetTopo}>
              {/* the shared sheet header: theme-glass close + title (the separate «Cancel» button is gone) */}
              <ChatSheetTopoHeader title={i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s28')} onClose={() => setClosingTrade(null)} />
            </View>
            <View style={styles.sheetBody}>
              {(() => {
                const t = closingTrade;
                const live = priceMap[t.symbol];
                const typedQty = parseFormattedNumber(closeQtyText.replace(/,/g, ''));
                const qty = Number.isFinite(typedQty) && typedQty > 0 ? Math.min(typedQty, t.quantity) : t.quantity;
                const px = parseFormattedNumber(exitPriceText);
                const hasPx = !!px && px > 0;
                const pnl = hasPx
                  ? (t.direction === 'long' ? px - t.entry_price : t.entry_price - px) * qty * t.leverage
                  : 0;
                const pnlPct = hasPx && t.entry_price > 0 ? (pnl / (t.entry_price * qty)) * 100 : 0;
                const pnlColor = pnl > 0 ? tokens.colors.primary.main : pnl < 0 ? tokens.colors.text.danger : tokens.colors.text.secondary;
                const remaining = +(t.quantity - qty).toFixed(6);
                const fmtQty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(4).replace(/0+$/, ''));
                const isLong = t.direction === 'long';
                return (
                  <>
                    {/* the position as it stands — what you hold, what you paid, where it is now */}
                    <View style={styles.posCard}>
                      <View style={styles.sheetHeader}>
                        <TickerLogo symbol={t.symbol} size={40} />
                        <Text style={styles.sheetTitle}>{t.symbol}</Text>
                        <View
                          style={[
                            styles.dirPill,
                            {
                              borderColor: isLong ? `${tokens.colors.primary.main}66` : `${tokens.colors.text.danger}66`,
                              backgroundColor: isLong ? `${tokens.colors.primary.main}1F` : `${tokens.colors.text.danger}1F`,
                            },
                          ]}
                        >
                          <Text style={[styles.dirPillText, { color: isLong ? tokens.colors.primary.main : tokens.colors.text.danger }]}>
                            {isLong ? i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s21') : i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s22')}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.posStats}>
                        <View style={styles.posStat}>
                          <Text style={styles.posStatLabel}>{T('statQty')}</Text>
                          <Text style={styles.posStatValue}>{fmtQty(t.quantity)}</Text>
                        </View>
                        <View style={styles.posStat}>
                          <Text style={styles.posStatLabel}>{T('statEntry')}</Text>
                          <Text style={styles.posStatValue}>{formatCurrency(t.entry_price, t.currency)}</Text>
                        </View>
                        <View style={styles.posStat}>
                          <Text style={styles.posStatLabel}>{T('statNow')}</Text>
                          <Text style={styles.posStatValue}>{live ? formatCurrency(live, t.currency) : '—'}</Text>
                        </View>
                      </View>
                    </View>

                    {/* 1 · how much */}
                    <View style={styles.sheetInputBlock}>
                      <FieldGroupLabel>{`1 · ${T('stepQty')}`}</FieldGroupLabel>
                      <View style={styles.qtyRow}>
                        {[
                          { key: 'half', label: i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s34'), qty: t.quantity / 2 },
                          { key: 'all', label: i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s33'), qty: t.quantity },
                        ].map((chip) => {
                          const val = fmtQty(chip.qty);
                          const active = closeQtyText === val;
                          return (
                            <TouchableOpacity
                              key={chip.key}
                              style={[styles.qtyChip, { backgroundColor: active ? glassBg(SoftUI.brand) : glassBg(tokens.colors.background.cardSolid) }]}
                              activeOpacity={0.8}
                              onPress={() => {
                                void HapticFeedback.selection();
                                setCloseQtyText(val);
                              }}
                            >
                              <GlassBackdrop interactive tint={active ? greenGlass : undefined} />
                              <Text pointerEvents="none" style={[styles.qtyChipText, active && { color: '#FFFFFF' }]}>{chip.label}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <FloatingLabelField
                        label={i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s32')}
                        hint={fmtQty(t.quantity)}
                        value={closeQtyText}
                        onChangeText={(v) => setCloseQtyText(formatThousandsInput(v))}
                        keyboardType="decimal-pad"
                        ltr
                      />
                      <Text style={styles.qtyHint}>
                        {remaining > 0 ? T('remainOpen', { v0: fmtQty(remaining) }) : T('closesAll')}
                      </Text>
                    </View>

                    {/* 2 · at what price — one tap for the market price */}
                    <View style={styles.sheetInputBlock}>
                      <FieldGroupLabel>{`2 · ${T('stepPrice')}`}</FieldGroupLabel>
                      <FloatingLabelField
                        label={`${i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s24')} (${t.currency === 'USD' ? '$' : t.currency === 'ILS' ? '₪' : t.currency})`}
                        hint="0.00"
                        value={exitPriceText}
                        onChangeText={(v) => setExitPriceText(formatThousandsInput(v))}
                        keyboardType="decimal-pad"
                        ltr
                      />
                      {live ? (
                        <TouchableOpacity
                          style={[styles.marketChip, { backgroundColor: glassBg(tokens.colors.background.cardSolid) }]}
                          activeOpacity={0.8}
                          onPress={() => {
                            void HapticFeedback.selection();
                            setExitPriceText(live.toFixed(2));
                          }}
                        >
                          <GlassBackdrop interactive radius={16} />
                          <Ionicons pointerEvents="none" name="flash-outline" size={14} color={tokens.colors.text.secondary} />
                          <Text pointerEvents="none" style={styles.marketChipText}>
                            {T('useMarket', { v0: formatCurrency(live, t.currency) })}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

              <View style={styles.sheetInputBlock}>
                <FieldGroupLabel>{`3 · ${T('stepWhen')}`}</FieldGroupLabel>
                <View style={styles.dateRow}>
                  <TouchableOpacity
                    style={[styles.datePill, { backgroundColor: glassBg(tokens.colors.background.cardSolid) }]}
                    activeOpacity={0.8}
                    onPress={() => {
                      void HapticFeedback.impactLight();
                      setTempExitDate(exitDate);
                      setShowExitDatePicker(true);
                    }}
                  >
                    <GlassBackdrop interactive radius={26} />
                    <Ionicons pointerEvents="none" name="calendar-outline" size={18} color={tokens.colors.text.tertiary} />
                    <Text style={styles.datePillText}>
                      {exitDate.toLocaleDateString(appLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.datePill, { backgroundColor: glassBg(tokens.colors.background.cardSolid) }]}
                    activeOpacity={0.8}
                    onPress={() => {
                      void HapticFeedback.impactLight();
                      setTempExitDate(exitDate);
                      setShowExitTimePicker(true);
                    }}
                  >
                    <GlassBackdrop interactive radius={26} />
                    <Ionicons pointerEvents="none" name="time-outline" size={18} color={tokens.colors.text.tertiary} />
                    <Text style={styles.datePillText}>
                      {exitDate.toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </TouchableOpacity>
                </View>
                {Platform.OS === 'android' && showExitDatePicker && (
                  <DateTimePicker
                    value={exitDate}
                    mode="date"
                    display="default"
                    maximumDate={new Date()}
                    minimumDate={(() => { const d = closingTrade ? new Date(closingTrade.entry_date) : null; return d && d.getFullYear() > 2000 ? d : undefined; })()}
                    onChange={(_, d) => {
                      setShowExitDatePicker(false);
                      if (d && d.getFullYear() > 2000) {
                        const combined = new Date(exitDate);
                        combined.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
                        setExitDate(combined);
                      }
                    }}
                  />
                )}
                {Platform.OS === 'android' && showExitTimePicker && (
                  <DateTimePicker
                    value={exitDate}
                    mode="time"
                    display="default"
                    is24Hour
                    onChange={(_, d) => {
                      setShowExitTimePicker(false);
                      if (d) {
                        const combined = new Date(exitDate);
                        combined.setHours(d.getHours(), d.getMinutes(), 0, 0);
                        setExitDate(combined);
                      }
                    }}
                  />
                )}
              </View>


                    {/* the outcome, before you commit */}
                    <View style={styles.resultCard}>
                      <Text style={styles.resultLabel}>
                        {!hasPx ? T('resultEmpty') : pnl >= 0 ? T('expectedGain') : T('expectedLoss')}
                      </Text>
                      {hasPx ? (
                        <>
                          <Text style={[styles.resultValue, { color: pnlColor }]}>
                            {formatCurrency(pnl, t.currency)}  ·  {formatPercent(pnlPct)}
                          </Text>
                          <Text style={styles.resultFormula}>
                            {`${fmtQty(qty)} × (${formatCurrency(isLong ? px : t.entry_price, t.currency)} − ${formatCurrency(isLong ? t.entry_price : px, t.currency)})${t.leverage > 1 ? ` × ${t.leverage}` : ''}`}
                          </Text>
                        </>
                      ) : null}
                    </View>
                  </>
                );
              })()}
            </View>

            <View style={styles.sheetActions}>
              <UIButton
                title={
                  busy
                    ? i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s27')
                    : (() => {
                        const q = parseFormattedNumber(closeQtyText.replace(/,/g, ''));
                        const n = Number.isFinite(q) && q > 0 ? Math.min(q, closingTrade.quantity) : closingTrade.quantity;
                        return n >= closingTrade.quantity
                          ? T('ctaAll')
                          : T('ctaPart', { v0: Number.isInteger(n) ? n : +n.toFixed(4) });
                      })()
                }
                variant="primary"
                fullWidth
                loading={busy}
                disabled={busy}
                onPress={() => {
                  void HapticFeedback.medium();
                  void handleConfirmClose();
                }}
              />
            </View>

            {Platform.OS === 'ios' && showExitDatePicker && (
              <View style={styles.exitPickerOverlay}>
                <View style={styles.exitPickerSheet}>
                  <Text style={styles.exitPickerTitle}>{i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s29')}</Text>
                  <DateTimePicker
                    value={tempExitDate}
                    mode="date"
                    display="spinner"
                    locale="he-IL"
                    themeVariant={isDarkMode ? 'dark' : 'light'}
                    maximumDate={new Date()}
                    minimumDate={(() => { const d = closingTrade ? new Date(closingTrade.entry_date) : null; return d && d.getFullYear() > 2000 ? d : undefined; })()}
                    onChange={(_, d) => {
                      if (d && d.getFullYear() > 2000) {
                        const combined = new Date(tempExitDate);
                        combined.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
                        setTempExitDate(combined);
                      }
                    }}
                    style={{ alignSelf: 'stretch' }}
                  />
                  <UIButton
                    title={i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s30')}
                    variant="primary"
                    fullWidth
                    style={{ marginTop: APP_LAYOUT.cardTitleToBodyGap }}
                    onPress={() => {
                      setExitDate(tempExitDate);
                      setShowExitDatePicker(false);
                    }}
                  />
                </View>
              </View>
            )}

            {Platform.OS === 'ios' && showExitTimePicker && (
              <View style={styles.exitPickerOverlay}>
                <View style={styles.exitPickerSheet}>
                  <Text style={styles.exitPickerTitle}>{i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s31')}</Text>
                  <DateTimePicker
                    value={tempExitDate}
                    mode="time"
                    display="spinner"
                    locale="he-IL"
                    themeVariant={isDarkMode ? 'dark' : 'light'}
                    is24Hour
                    onChange={(_, d) => {
                      if (d && d.getFullYear() > 1971) {
                        const combined = new Date(tempExitDate);
                        combined.setHours(d.getHours(), d.getMinutes(), 0, 0);
                        setTempExitDate(combined);
                      }
                    }}
                    style={{ alignSelf: 'stretch' }}
                  />
                  <UIButton
                    title={i18n.t('auto.screens__Portfolios__tabs__OpenTradesTab.s30')}
                    variant="primary"
                    fullWidth
                    style={{ marginTop: APP_LAYOUT.cardTitleToBodyGap }}
                    onPress={() => {
                      setExitDate(tempExitDate);
                      setShowExitTimePicker(false);
                    }}
                  />
                </View>
              </View>
            )}
          </View>
        ) : null}
      </BottomSheet>
    </View>
  );
}
