import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { useCollapsingPage } from '../../components/ui/CollapsingTitleBar';
import { getJournalSnapshot, loadJournalSnapshot, saveJournalSnapshot } from '../../services/portfolios/journalSnapshotCache';
import { UI_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { JournalSkeleton } from './components/JournalSkeleton';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { legacyAlert } from '../../utils/appDialog';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import type { PortfoliosStackParamList } from '../../navigation/PortfoliosStack';
import { supabase } from '../../lib/supabase';
import { ChatSessionBackdrop } from '../../components/chat/ChatSessionBackdrop';
import { PortfolioScreenHeader } from './components/PortfolioScreenHeader';
import PortfolioActionsBottomSheet from './components/PortfolioActionsBottomSheet';
import {
  PORTFOLIO_DETAIL_TABS,
  type PortfolioDetailTab,
} from './portfolioConstants';
import {
  getPortfolio,
  loadPortfolioHoldings,
  loadPortfolioDisplaySummary,
} from '../../services/portfolios';
import type {
  Portfolio,
  PortfolioHolding,
  PortfolioSummary,
} from './portfolioTypes';
import OverviewTab from './tabs/OverviewTab';
import TransactionsTab from './tabs/TransactionsTab';
import OpenTradesTab from './tabs/OpenTradesTab';
import HistoryTab from './tabs/HistoryTab';
import CalendarTab from './tabs/CalendarTab';
import { useRealtimeHoldings } from './hooks/useRealtimeHoldings';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { useMainTabsHeight } from '../../hooks/useMainTabsHeight';
import { useAuth } from '../../context/AuthContext';
import { useColmexSync } from '../../hooks/useColmexSync';
import { DayNavBlurButton, DRAWER_MENU_BUTTON_SIZE, drawerMenuFaceColor } from '../../components/ui/DayNavBlurButton';
import { DayDividerPill, SlidingPillGroup } from '../../components/ui/DayDividerPill';
import { MainDrawerScreenHeader } from '../../components/ui/MainDrawerScreenHeader';
import { PortfolioSwitcher } from './components/PortfolioSwitcher';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import {
  JOURNAL_TYPE,
  journalPhysicalRightText,
  journalRtlRoot,
} from '../Journal/journalLayout';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';
import InvestmentDisclaimer from '../../components/legal/InvestmentDisclaimer';

type Nav = NativeStackNavigationProp<PortfoliosStackParamList, 'PortfolioDetail'>;
type Route = RouteProp<PortfoliosStackParamList, 'PortfolioDetail'>;

/** מצב מוטמע במסך היומן הראשי: כותרת עם תפריט + מחליף תיקים במקום כפתור חזרה */
export interface PortfolioDetailEmbedded {
  portfolioId: string;
  portfolios: Portfolio[];
  onSelect: (portfolioId: string) => void;
  onCreate: () => void;
  onMenuPress: () => void;
  /** התיק נמחק/לא נמצא — ההורה טוען מחדש את הרשימה */
  onMissing: () => void;
}

/** שם התיק קרוב לכותרת הדף: 8 במקום 16+12 (ריפוד תחתון של הכותרת + ריפוד ה-section). משותף לשלד הטעינה ב-Hub */
export const JOURNAL_HEADER_SECTION_STYLE = {
  paddingTop: 0,
  marginTop: APP_LAYOUT.stackGapSmall - APP_LAYOUT.cardPadding,
};

export default function PortfolioDetailScreen({ embedded }: { embedded?: PortfolioDetailEmbedded } = {}) {
  const refreshRing = useRefreshRing();
  const tokens = useDesignTokens();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const portfolioId = embedded?.portfolioId ?? route.params?.portfolioId ?? '';
  const { user: authUser } = useAuth();

  // כניסה אופטימיסטית: המצב האחרון של התיק מהזיכרון (סינכרוני) — בלי שלד בכניסה חוזרת
  const initialSnap = React.useMemo(() => getJournalSnapshot(portfolioId), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [portfolio, setPortfolio] = useState<Portfolio | null>(initialSnap?.portfolio ?? null);
  const [summary, setSummary] = useState<PortfolioSummary | null>(initialSnap?.summary ?? null);
  const [holdings, setHoldings] = useState<PortfolioHolding[]>(initialSnap?.holdings ?? []);
  const [loading, setLoading] = useState(!initialSnap?.portfolio);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<PortfolioDetailTab>('overview');
  const [historyHasTrades, setHistoryHasTrades] = useState(false);
  // פוזיציה שנבחרה מהסקירה — מוצגת ראשונה ומודגשת בטאב הפוזיציות
  const [focusSymbol, setFocusSymbol] = useState<string | null>(null);
  const [portfolioActionsOpen, setPortfolioActionsOpen] = useState(false);
  const [viewerUserId, setViewerUserId] = useState<string | null>(null);
  /** מפתח שמשתנה בכל פעם שנסגרת פוזיציה — מאלץ את OverviewTab לרענן מדדים/סדרת שווי */
  const [chartRefreshKey, setChartRefreshKey] = useState(0);
  /** מפתח שמשתנה בכל טעינה של נתוני התיק — מאלץ טאבים לרענן את הנתונים שלהם */
  const [dataVersion, setDataVersion] = useState(0);

  const viewerAvatarUrl = authUser?.profile_picture ?? null;
  const viewerInitial = (authUser?.display_name ?? authUser?.full_name ?? authUser?.email ?? '').charAt(0).toUpperCase();

  const mainTabsHeight = useMainTabsHeight();
  const insets = useSafeAreaInsets();

  const isOwner = useMemo(
    () =>
      !!(portfolio && viewerUserId && portfolio.user_id === viewerUserId),
    [portfolio, viewerUserId]
  );
  const isBrokerSynced = portfolio?.source === 'colmex_pro';
  const canAddTransaction = isOwner && !isBrokerSynced;

  const { lastSync, syncNow, isSyncing } = useColmexSync(portfolioId, isBrokerSynced);

  const { holdings: liveHoldings, summary: liveSummary } = useRealtimeHoldings({
    baseHoldings: holdings,
    baseSummary: summary,
    // תיקי Colmex + מודל trades: אל תדרוס עם מחירים חיים מ-holdings ישנים.
    enabled:
      !loading &&
      !isBrokerSynced &&
      holdings.length > 0 &&
      portfolio?.available_cash == null,
  });

  const displaySummary = isBrokerSynced ? summary : (liveSummary ?? summary);
  const displayHoldings = isBrokerSynced
    ? []
    : liveHoldings.length
      ? liveHoldings
      : holdings;

  const handleLiveSummaryUpdate = useCallback((patch: Partial<PortfolioSummary>) => {
    setSummary((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const load = useCallback(async () => {
    let isMounted = true;
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!isMounted) return;
      setViewerUserId(auth?.user?.id ?? null);

      const p = await getPortfolio(portfolioId);
      if (!isMounted) return;
      if (!p) {
        if (embedded) {
          embedded.onMissing();
          return;
        }
        legacyAlert(i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s1'), i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s2'));
        navigation.goBack();
        return;
      }
      setPortfolio(p);

      // Colmex: equity/trades בלבד. ידני: holdings + transactions.
      const display = await loadPortfolioDisplaySummary(p);
      if (!isMounted) return;
      setSummary(display);
      let h: PortfolioHolding[] = [];
      if (p.source !== 'colmex_pro') {
        h = await loadPortfolioHoldings(portfolioId).catch(() => []);
        if (!isMounted) return;
      }
      setHoldings(h);
      saveJournalSnapshot(portfolioId, { portfolio: p, summary: display, holdings: h });
      setDataVersion((v) => v + 1);
      // OverviewTab נשען על chartRefreshKey לטעינת trades — חובה אחרי פוזיציה חדשה
      setChartRefreshKey((k) => k + 1);
    } catch (err) {
      console.error('load portfolio error:', err);
    } finally {
      if (isMounted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
    return () => { isMounted = false; };
  }, [portfolioId, navigation, embedded?.onMissing]);

  // מעבר תיק במחליף — מציגים טעינה במקום נתוני התיק הקודם
  const shownPortfolioIdRef = React.useRef(portfolioId);
  useEffect(() => {
    if (shownPortfolioIdRef.current === portfolioId) return;
    shownPortfolioIdRef.current = portfolioId;
    // תיק אחר — המצב האחרון שלו אם יש, אחרת שלד
    const snap = getJournalSnapshot(portfolioId);
    setLoading(!snap?.portfolio);
    setPortfolio(snap?.portfolio ?? null);
    setSummary(snap?.summary ?? null);
    setHoldings(snap?.holdings ?? []);
  }, [portfolioId]);

  // הפעלה חדשה (אין בזיכרון) — המצב השמור מהדיסק, לפני שהרשת עונה
  useEffect(() => {
    if (getJournalSnapshot(portfolioId)) return;
    let alive = true;
    void loadJournalSnapshot(portfolioId).then((snap) => {
      if (!alive || !snap?.portfolio) return;
      setPortfolio((cur) => cur ?? snap.portfolio ?? null);
      setSummary((cur) => cur ?? snap.summary ?? null);
      setHoldings((cur) => (cur.length ? cur : snap.holdings ?? []));
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [portfolioId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  // אחרי sync מוצלח של Colmex — רענון נתוני התיק + גרף + טאבים
  useEffect(() => {
    if (!isBrokerSynced || !lastSync) return;
    setChartRefreshKey((k) => k + 1);
    void load();
  }, [isBrokerSynced, lastSync, load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    if (isBrokerSynced) {
      void syncNow().finally(() => {
        void load();
      });
      return;
    }
    void load();
  }, [load, isBrokerSynced, syncNow]);

  const handleAddTransaction = useCallback(() => {
    navigation.navigate('AddTransaction', { portfolioId, initialMode: 'asset' });
  }, [navigation, portfolioId]);

  const handleImport = useCallback(() => {
    navigation.navigate('ImportTransactions', { portfolioId });
  }, [navigation, portfolioId]);

  const openPortfolioActions = useCallback(() => {
    setPortfolioActionsOpen(true);
  }, []);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { ...journalRtlRoot, backgroundColor: 'transparent' },
        loading: {
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
        },
        segmentedTabs: { marginHorizontal: 16, marginTop: 6, marginBottom: 2 },
  tabsScroll: {
          marginTop: 6,
          marginBottom: 2,
        },
        tabsScrollContent: {
          direction: UI_DIR,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          gap: 8,
        },
        tabBtn: {
          borderRadius: 999,
          overflow: 'hidden',
        },
        // שורת הבורר ביומן — LTR פיזי: הכפתור בשמאל, השם ממורכז
        journalSectionRow: {
          direction: 'ltr',
          minHeight: 40,
          justifyContent: 'center',
          alignItems: 'flex-end',
        },
        headerActions: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: APP_LAYOUT.stackGapSmall,
        },
        journalSwitcherCenter: {
          alignItems: 'flex-end',
        },
        // מקום לכפתור «פוזיציה חדשה» משמאל — השם לא עובר מתחתיו
        journalSwitcherInset: {
          paddingLeft: 136,
        },
        addPositionPill: {
          position: 'absolute',
          left: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          height: 36,
          paddingHorizontal: 12,
          borderRadius: 18,
          backgroundColor: tokens.colors.primary.lightCta,
        },
        addPositionText: {
          fontSize: 13,
          fontWeight: '600',
          color: tokens.colors.text.inverse,
          writingDirection: TEXT_DIR,
        },
        fabWrap: {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: 'center',
          paddingBottom: mainTabsHeight + 8,
          zIndex: 40,
          pointerEvents: 'box-none',
        },
        fabBtn: {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 22,
          paddingVertical: 14,
          borderRadius: tokens.borderRadius.search,
          backgroundColor: tokens.colors.primary.lightCta,
          borderWidth: 0,
        },
        fabBtnText: {
          ...JOURNAL_TYPE.body,
          fontWeight: JOURNAL_TYPE.cardTitle.fontWeight,
          lineHeight: JOURNAL_TYPE.body.lineHeight,
          color: tokens.colors.text.inverse,
          ...journalPhysicalRightText,
          textAlign: 'center',
        },
      }),
    [tokens, mainTabsHeight]
  );

  const moreFace = drawerMenuFaceColor(tokens.colors.background.cardSolid);
  const moreAction = isOwner ? (
    <DayNavBlurButton
      onPress={() => {
        void HapticFeedback.impactLight();
        openPortfolioActions();
      }}
      // כמו כפתור התפריט הראשי: אותו גודל, גלס/מילוי ואייקון 24
      size={DRAWER_MENU_BUTTON_SIZE}
      glass={!moreFace}
      glassIntensity="subtle"
      style={moreFace ? { backgroundColor: moreFace } : undefined}
      accessibilityLabel={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s3')}
    >
      <Ionicons
        name="ellipsis-horizontal"
        size={24}
        color={tokens.colors.text.primary}
      />
    </DayNavBlurButton>
  ) : undefined;

  const PURE_WHITE_ADD = '#FFFFFF';
  const headerActions = (
    <View style={styles.headerActions}>
      {moreAction}
      {canAddTransaction ? (
        <DayNavBlurButton
          onPress={() => {
            void HapticFeedback.selection();
            handleAddTransaction();
          }}
          size={DRAWER_MENU_BUTTON_SIZE}
          style={{ backgroundColor: tokens.colors.primary.main }}
          accessibilityLabel={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s8')}
        >
          <Ionicons name="add" size={26} color={PURE_WHITE_ADD} />
        </DayNavBlurButton>
      ) : null}
    </View>
  );
  // Collapsing large title (community pattern) for the journal tab
  const collapse = useCollapsingPage(i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s4'), {
    actions: headerActions,
    listener: refreshRing.onScroll,
  });

  const embeddedHeader = embedded ? (
    <MainDrawerScreenHeader
      title={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s4')}
      onMenuPress={embedded.onMenuPress}
      inRtlTree
      sectionContainerStyle={JOURNAL_HEADER_SECTION_STYLE}
      section={
        // Portfolio switcher as a small pill under the title; «new position» sits with ⋯ in the title row
        <View style={styles.journalSectionRow}>
          <PortfolioSwitcher
            portfolios={embedded.portfolios}
            selectedId={embedded.portfolioId}
            onSelect={embedded.onSelect}
            onCreate={embedded.onCreate}
            compact
          />
        </View>
      }
      rightAccessory={
        loading ? undefined : (
          <View style={styles.headerActions}>
            {moreAction}
            {canAddTransaction ? (
              <DayNavBlurButton
                onPress={() => {
                  void HapticFeedback.selection();
                  handleAddTransaction();
                }}
                size={DRAWER_MENU_BUTTON_SIZE}
                style={{ backgroundColor: tokens.colors.primary.main }}
                accessibilityLabel={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s8')}
              >
                <Ionicons name="add" size={26} color={PURE_WHITE_ADD} />
              </DayNavBlurButton>
            ) : null}
          </View>
        )
      }
    />
  ) : null;

  if (loading) {
    return (
      <View style={styles.root}>
        <ChatSessionBackdrop />
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          {embeddedHeader ?? (
            <PortfolioScreenHeader
              title={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s5')}
              onBack={() => navigation.goBack()}
            />
          )}
          <JournalSkeleton />
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ChatSessionBackdrop />
      <SafeAreaView style={{ flex: 1 }} edges={embedded ? [] : ['top']}>
        {embedded ? null : (
          <PortfolioScreenHeader
            title={portfolio?.name ?? ''}
            subtitle={portfolio && !isOwner ? i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s6') : undefined}
            onBack={() => navigation.goBack()}
            moreAction={moreAction}
          />
        )}

        <ScrollView onScroll={embedded ? collapse.onScroll : refreshRing.onScroll} onLayout={refreshRing.onLayout} scrollEventThrottle={16}
          // התוכן נחתך מעל ה-safe area התחתון ולא נגלל מתחתיו
          style={{ flex: 1, marginBottom: insets.bottom }}
          refreshControl={
            <RefreshControl hideNative
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tokens.colors.primary.main}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {embedded ? (
            <>
              {collapse.header}
              <View style={[styles.journalSectionRow, { paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal, marginBottom: APP_LAYOUT.stackGapSmall }]}>
                <PortfolioSwitcher
                  portfolios={embedded.portfolios}
                  selectedId={embedded.portfolioId}
                  onSelect={embedded.onSelect}
                  onCreate={embedded.onCreate}
                  compact
                />
              </View>
            </>
          ) : null}
          {/* סרגל הטאבים האחיד — רקע מחליק כמו בדף המסלול */}
          <SegmentedTabs
            options={PORTFOLIO_DETAIL_TABS}
            value={activeTab}
            onChange={setActiveTab}
            style={styles.segmentedTabs}
          />

          <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, direction: UI_DIR }}>
            {activeTab === 'overview' && portfolio && (
              <OverviewTab
                portfolio={portfolio}
                summary={displaySummary}
                holdings={displayHoldings}
                avatarUrl={viewerAvatarUrl}
                userInitial={viewerInitial}
                chartRefreshKey={chartRefreshKey}
                onLiveSummaryUpdate={handleLiveSummaryUpdate}
                onOpenPosition={(symbol) => {
                  setFocusSymbol(symbol);
                  setActiveTab('open_trades');
                }}
              />
            )}
            {activeTab === 'open_trades' && portfolio && (
              <OpenTradesTab
                portfolioId={portfolio.id}
                holdings={displayHoldings}
                onChanged={() => {
                  void load();
                  setChartRefreshKey((k) => k + 1);
                }}
                readOnly={!canAddTransaction}
                refreshKey={dataVersion}
                focusSymbol={focusSymbol}
                onFocusConsumed={() => setFocusSymbol(null)}
              />
            )}
            {activeTab === 'calendar' && portfolio && (
              <CalendarTab
                portfolioId={portfolio.id}
                currency={portfolio.currency}
                refreshKey={dataVersion}
              />
            )}
            {activeTab === 'transactions' && portfolio && (
              <View>
                {/* עסקאות מסחר סגורות — עם רווח/הפסד ממומש */}
                <HistoryTab
                  portfolioId={portfolio.id}
                  holdings={displayHoldings}
                  refreshKey={dataVersion}
                  hideEmpty
                  onHasTradesChange={setHistoryHasTrades}
                />
                {/* הפקדות, משיכות, דיבידנדים, עמלות */}
                <TransactionsTab
                  portfolio={portfolio}
                  onAddPress={handleAddTransaction}
                  readOnly={!canAddTransaction}
                  typeFilter={['deposit', 'withdrawal', 'dividend', 'fee']}
                  sectionTitle={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s7')}
                  refreshKey={dataVersion}
                  // מצב ריק אחד בלבד: כשיש טריידים סגורים לא מציגים «אין טרנזקציות» מתחתם
                  hideEmpty={historyHasTrades}
                />
              </View>
            )}
          </View>
          <InvestmentDisclaimer />
          {/* room under the disclosure for the tab bar / the add button — it stays readable at the bottom */}
          <View style={{ height: embedded ? mainTabsHeight - insets.bottom + 24 : canAddTransaction ? mainTabsHeight - insets.bottom + 90 : 32 }} />
        </ScrollView>
<RefreshRing ring={refreshRing} />
      </SafeAreaView>
      {embedded ? collapse.bar : null}

      {canAddTransaction && !embedded ? (
        <View style={styles.fabWrap} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.fabBtn}
            onPress={() => {
              void HapticFeedback.selection();
              handleAddTransaction();
            }}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s8')}
          >
            <Ionicons name="add" size={26} color={tokens.colors.text.inverse} />
            <Text style={styles.fabBtnText}>{i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s8')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {portfolio && isOwner ? (
        <PortfolioActionsBottomSheet
          visible={portfolioActionsOpen}
          onClose={() => setPortfolioActionsOpen(false)}
          portfolioId={portfolioId}
          portfolioName={portfolio.name}
          portfolio={portfolio}
          navigation={navigation}
          onPortfolioUpdated={() => {
            setChartRefreshKey((k) => k + 1);
            void load();
          }}
          onSyncBroker={
            isBrokerSynced
              ? async () => {
                  await syncNow({ full: true });
                  setChartRefreshKey((k) => k + 1);
                  void load();
                }
              : undefined
          }
          lastSyncAt={lastSync}
          isSyncing={isSyncing}
        />
      ) : null}
    </View>
  );
}
