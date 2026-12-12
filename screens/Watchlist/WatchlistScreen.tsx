import i18n from '../../lib/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
} from 'react-native';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import ChatListSwipeRow from '../../components/chat/ChatListSwipeRow';
import { WatchlistAddSheet } from './components/WatchlistAddSheet';
import { SafeAreaView as RNSafeAreaView } from 'react-native-safe-area-context';
import ReorderableList, {
  reorderItems,
  useIsActive,
  useReorderableDrag,
  type ReorderableListReorderEvent,
} from 'react-native-reorderable-list';
import { runOnJS, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { ScreenChrome } from '../../components/ui/ScreenChrome';
import { MainDrawerScreenHeader } from '../../components/ui/MainDrawerScreenHeader';
import { DayNavBlurButton, DRAWER_MENU_BUTTON_SIZE } from '../../components/ui/DayNavBlurButton';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { ROW_PAD_H } from './watchlistTheme';
import { appCaptionStyle } from '../../components/ui/appType';
import { WatchlistRow } from './components/WatchlistRow';
import { WatchlistRowSkeleton } from './components/WatchlistRowSkeleton';
import { useMainTabsHeight } from '../../hooks/useMainTabsHeight';
import { dispatchOpenMainDrawer, type DrawerParentNavigation } from '../../navigation/mainDrawerNav';
import { triggerDrawerMenuHaptic, HapticFeedback } from '../../utils/hapticFeedback';
import { legacyAlert, showAppConfirm, showAppDialog } from '../../utils/appDialog';
import { getQuote } from '../../services/portfolios/portfolioPriceFeed';
import { useWatchlist } from '../../hooks/useWatchlist';
import { SUGGESTED_WATCHLIST_SYMBOLS, type WatchlistRowData } from '../../services/watchlist/watchlistTypes';
import { WatchlistColumnHeader } from './components/WatchlistColumnHeader';
import { WatchlistEmpty } from './components/WatchlistEmpty';
import { WatchlistListNameSheet } from './components/WatchlistFormSheet';
import { WatchlistSymbolSheet } from './components/WatchlistSymbolSheet';
import { MarketsErrorBoundary } from '../Markets/MarketsErrorBoundary';
import { PortfolioSwitcher } from '../Portfolios/components/PortfolioSwitcher';
import UIButton from '../../components/ui/UIButton';
import { RefreshRing, useRefreshRing, chainRing } from '../../components/ui/RefreshRing';

import { PURE_WHITE } from '../../components/ui/designTokensStatic';
function hapticDragStart() {
  void HapticFeedback.medium();
}

function hapticDragStep() {
  void HapticFeedback.selection();
}

const ReorderableWatchlistRow = React.memo(function ReorderableWatchlistRow({
  row,
  index,
  onPress,
  onRemove,
}: {
  row: WatchlistRowData;
  index: number;
  onPress: (row: WatchlistRowData) => void;
  onRemove?: (row: WatchlistRowData) => void;
}) {
  const drag = useReorderableDrag();
  const isActive = useIsActive();
  const tokens = useDesignTokens();
  // QA 16.2: החלקה על השורה → כפתור פח → הסרה
  return (
    // אותו מנגנון כמו ברשימת הקבוצות: הכפתור נחשף רק בגרירה, עיגול + תווית, שורה אחת פתוחה בכל פעם
    <ChatListSwipeRow
      enabled={!!onRemove && !isActive}
      // אזור אדום מלא מאחורי השורה (כמו מחיקה ב-iOS), נחשף רק ברוחב הגרירה
      revealBackgroundColor={tokens.colors.danger.main}
      revealInset={0}
      actions={[
        {
          key: 'remove',
          // תווית קצרה שנכנסת ברוחב הכפתור; האייקון ישר על האדום (בלי עיגול)
          label: i18n.t('auto.screens__Watchlist__WatchlistScreen.s29'),
          icon: <Ionicons name="trash-outline" size={22} color={PURE_WHITE} />,
          backgroundColor: 'transparent',
          color: PURE_WHITE,
          onPress: () => {
            void HapticFeedback.medium();
            onRemove?.(row);
          },
        },
      ]}
    >
      <WatchlistRow
        row={row}
        index={index}
        isActive={isActive}
        onDrag={drag}
        onPress={() => onPress(row)}
      />
    </ChatListSwipeRow>
  );
});

function RowDivider() {
  const tokens = useDesignTokens();
  return (
    <View
      style={{
        height: 1,
        marginHorizontal: ROW_PAD_H,
        backgroundColor: tokens.colors.border.divider,
      }}
    />
  );
}

export default function WatchlistScreen() {
  const refreshRing = useRefreshRing();
  // ReorderableList מקבל רק onScroll של reanimated
  const setRingPull = refreshRing.setPull;
  // only cross to JS while pulling past the top (and once on the way back) — not on every scroll frame
  const ringPulling = useSharedValue(false);
  const ringScrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y + (e.contentInset?.top ?? 0);
      if (y < 0 || ringPulling.value) {
        ringPulling.value = y < 0;
        runOnJS(setRingPull)(y);
      }
    },
  });
  const navigation = useNavigation();
  const tokens = useDesignTokens();
  const mainTabsHeight = useMainTabsHeight();
  // QA 16.3: שיט «הוספת מניות» (רשימה ארוכה עם לוגו + שם) — נגיש תמיד מה-+ ומתחתית הרשימה
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [createListOpen, setCreateListOpen] = useState(false);
  // הוספה מהירה (רשימה ריקה): בחירה מרובה + כפתור אישור צף בתחתית
  const [quickPicked, setQuickPicked] = useState<string[]>([]);
  const [quickAdding, setQuickAdding] = useState(false);
  const toggleQuickPick = useCallback((symbol: string) => {
    void HapticFeedback.selection();
    setQuickPicked((prev) => (prev.includes(symbol) ? prev.filter((x) => x !== symbol) : [...prev, symbol]));
  }, []);
  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(
    null
  );
  const [newListName, setNewListName] = useState('');
  const [notesTarget, setNotesTarget] = useState<WatchlistRowData | null>(null);
  // search: a ticker that isn't in the list opens the same sheet as a preview (chart + data)
  const [searchOpen, setSearchOpen] = useState(false);
  const [previewRow, setPreviewRow] = useState<WatchlistRowData | null>(null);
  const [pendingAdd, setPendingAdd] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const notesDraftRef = useRef('');
  notesDraftRef.current = notesDraft;

  const {
    watchlists,
    activeWatchlistId,
    setActiveWatchlistId,
    rows,
    sortMode,
    setSortMode,
    isLoading,
    isFetchingQuotes,
    isRefreshing,
    refreshAll,
    addSymbol,
    addSymbols,
    removeSymbol,
    setNotes,
    patchItem,
    reorderSymbols,
    addList,
    renameList,
    removeList,
    setLiveUpdatesPaused,
  } = useWatchlist();

  // גלילה חלקה: עוצרים עדכוני מחיר חיים בזמן גלילה וממשיכים כשהיא נעצרת
  const momentumRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleScrollBeginDrag = useCallback(() => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    momentumRef.current = false;
    setLiveUpdatesPaused(true);
  }, [setLiveUpdatesPaused]);
  const handleScrollEndDrag = useCallback(() => {
    // אם אין תנופה — ממשיכים; אם יש, onMomentumScrollEnd ימשיך
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      if (!momentumRef.current) setLiveUpdatesPaused(false);
    }, 120);
  }, [setLiveUpdatesPaused]);
  const handleMomentumBegin = useCallback(() => {
    momentumRef.current = true;
  }, []);
  const handleMomentumEnd = useCallback(() => {
    momentumRef.current = false;
    setLiveUpdatesPaused(false);
  }, [setLiveUpdatesPaused]);
  useEffect(
    () => () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    },
    []
  );

  // מעבר רשימה מאפס את הבחירה המהירה
  useEffect(() => {
    setQuickPicked([]);
  }, [activeWatchlistId]);

  const finishQuickAdd = useCallback(async () => {
    if (!quickPicked.length || quickAdding) return;
    setQuickAdding(true);
    try {
      const items = quickPicked
        .map((sym) => SUGGESTED_WATCHLIST_SYMBOLS.find((x) => x.symbol === sym))
        .filter((x): x is (typeof SUGGESTED_WATCHLIST_SYMBOLS)[number] => !!x);
      await addSymbols(items.map((i) => ({ symbol: i.symbol, companyName: i.name })));
      void HapticFeedback.success();
      setQuickPicked([]);
    } catch {
      legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s2'));
    } finally {
      setQuickAdding(false);
    }
  }, [quickPicked, quickAdding, addSymbols]);

  const openMainDrawer = useCallback(() => {
    void triggerDrawerMenuHaptic();
    try {
      dispatchOpenMainDrawer(navigation as unknown as DrawerParentNavigation);
    } catch {
      /* noop */
    }
  }, [navigation]);

  const existingSymbols = useMemo(
    () => new Set(rows.map((r) => String(r?.item?.symbol ?? '').toUpperCase()).filter(Boolean)),
    [rows],
  );


  const handleRemove = useCallback(
    async (symbol: string) => {
      const ok = await showAppConfirm(i18n.t('auto.screens__Watchlist__WatchlistScreen.s4'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s5', { v0: symbol }), {
        confirmText: i18n.t('auto.screens__Watchlist__WatchlistScreen.s6'),
        cancelText: i18n.t('auto.screens__Watchlist__WatchlistScreen.s7'),
        destructive: true,
      });
      if (!ok) return;
      try {
        await removeSymbol(symbol);
        void HapticFeedback.success();
      } catch {
        legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s8'));
      }
    },
    [removeSymbol]
  );

  const openSearchResult = useCallback(
    async (pick: { symbol: string; name: string }) => {
      const sym = pick.symbol.toUpperCase();
      const inList = rows.find((r) => r.item.symbol.toUpperCase() === sym);
      if (inList) {
        await new Promise((r) => setTimeout(r, 380));
        setNotesTarget(inList);
        setNotesDraft(inList.item.notes ?? '');
        return;
      }
      // let the search sheet finish closing first — two native sheets mid-swap don't present
      const [q] = await Promise.all([getQuote(sym).catch(() => null), new Promise((r) => setTimeout(r, 380))]);
      const prev = q?.previous_close ?? null;
      const price = q?.price ?? null;
      setPreviewRow({
        item: {
          id: `preview-${sym}`, watchlist_id: activeWatchlistId ?? '', user_id: '', symbol: sym, company_name: pick.name ?? null,
          notes: null, sort_order: 0, created_at: new Date().toISOString(), entry_price: null, target_price: null,
          alert_above: null, alert_below: null, alert_change_pct: null, alert_above_prices: [], alert_below_prices: [], alert_change_pcts: [],
          alerts_enabled: false, alert_day_high: false, alert_week_high: false, alert_week_low: false, alert_52w_high: false, alert_52w_low: false,
          alert_entry_gain_pct: null, alert_entry_loss_pct: null, alert_entry_gain_pcts: [], alert_entry_loss_pcts: [],
          alert_target_hit: false, alert_earnings: false,
        } as WatchlistRowData['item'],
        price,
        previousClose: prev,
        open: q?.open ?? null,
        dayHigh: q?.day_high ?? null,
        dayLow: q?.day_low ?? null,
        volume: q?.volume ?? null,
        change: price != null && prev ? price - prev : null,
        changePct: price != null && prev ? ((price - prev) / prev) * 100 : null,
        currency: q?.currency ?? 'USD',
        asOf: q?.as_of ?? null,
        isLive: false,
        vsEntryPct: null,
        vsTargetPct: null,
        earningsDate: null,
        earningsSession: null,
        weekHigh: null,
        weekLow: null,
        high52: null,
        low52: null,
      });
    },
    [rows, activeWatchlistId],
  );

  // add the previewed ticker (from the button, or — asked — when the user reaches for its alerts)
  const addPreview = useCallback(
    async (ask: boolean) => {
      const row = previewRow;
      if (!row) return;
      const sym = row.item.symbol;
      if (ask) {
        const choice = await showAppDialog({
          title: i18n.t('auto.screens__Watchlist__WatchlistScreen.addAskTitle', { v0: sym }),
          message: i18n.t('auto.screens__Watchlist__WatchlistScreen.addAskBody'),
          type: 'info',
          buttons: [
            { text: i18n.t('auto.screens__Watchlist__WatchlistScreen.addAskYes'), style: 'default' },
            { text: i18n.t('auto.screens__Watchlist__WatchlistScreen.addAskNo'), style: 'cancel' },
          ],
        });
        if (choice !== 0) return;
      }
      try {
        await addSymbol(sym, row.item.company_name);
        // the sheet switches to the real list item once it's in (alerts / notes then save on it)
        setPendingAdd(sym);
      } catch {
        legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s3'));
      }
    },
    [previewRow, addSymbol],
  );
  useEffect(() => {
    if (!pendingAdd) return;
    const real = rows.find((r) => r.item.symbol.toUpperCase() === pendingAdd && !r.item.id.startsWith('temp-'));
    if (!real) return;
    setPendingAdd(null);
    setPreviewRow(null);
    setNotesTarget(real);
    setNotesDraft(real.item.notes ?? '');
  }, [pendingAdd, rows]);

  const handleRowPress = useCallback((row: WatchlistRowData) => {
    setNotesTarget(row);
    setNotesDraft(row.item.notes ?? '');
  }, []);

  // רענון מחיר בשיט הפתוח בלי לולאת setState
  const notesTargetId = notesTarget?.item?.id;
  useEffect(() => {
    if (!notesTargetId) return;
    const live = rows.find((r) => r.item.id === notesTargetId);
    if (!live) return;
    setNotesTarget((prev) => {
      if (!prev || prev.item.id !== live.item.id) return prev;
      if (
        prev.price === live.price &&
        prev.changePct === live.changePct &&
        prev.item === live.item
      ) {
        return prev;
      }
      // הערה שהתעדכנה בשרת (cache ישן → רענון) — רק אם המשתמש עוד לא ערך אותה
      if (
        prev.item.notes !== live.item.notes &&
        notesDraftRef.current === (prev.item.notes ?? '')
      ) {
        setNotesDraft(live.item.notes ?? '');
      }
      return live;
    });
  }, [rows, notesTargetId]);

  const saveNotes = useCallback(async () => {
    const itemId = notesTarget?.item?.id;
    if (!itemId) return;
    // בלי שינוי — לא כותבים (לא לדרוס הערה עדכנית יותר בשרת)
    if ((notesTarget?.item?.notes ?? '').trim() === notesDraft.trim()) return;
    try {
      await setNotes(itemId, notesDraft);
    } catch {
      legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s9'));
      throw new Error('notes_save_failed');
    }
  }, [notesDraft, notesTarget, setNotes]);

  const removeFromSheet = useCallback(() => {
    const symbol = notesTarget?.item?.symbol;
    if (!symbol) return;
    setNotesTarget(null);
    void handleRemove(symbol);
  }, [handleRemove, notesTarget]);

  const goAddTrade = useCallback(
    (payload: {
      symbol: string;
      entryPrice?: number | null;
      notes?: string | null;
    }) => {
      setNotesTarget(null);
      try {
        navigation.dispatch(
          CommonActions.navigate({
            name: 'Journal',
            params: {
              screen: 'AddTrade',
              params: {
                initialSymbol: payload.symbol,
                ...(payload.entryPrice != null && Number.isFinite(payload.entryPrice)
                  ? { initialEntryPrice: payload.entryPrice }
                  : {}),
                ...(payload.notes?.trim()
                  ? { initialNotes: payload.notes.trim() }
                  : {}),
              },
            },
          })
        );
      } catch {
        legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s10'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s11'));
      }
    },
    [navigation]
  );

  const closeListNameSheet = useCallback(() => {
    setCreateListOpen(false);
    setRenameTarget(null);
    setNewListName('');
  }, []);

  const handleCreateList = useCallback(async () => {
    try {
      await addList(newListName.trim() || i18n.t('auto.screens__Watchlist__WatchlistScreen.s12'));
      closeListNameSheet();
      void HapticFeedback.success();
    } catch {
      legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s13'));
    }
  }, [addList, newListName, closeListNameSheet]);

  const handleRenameList = useCallback(async () => {
    if (!renameTarget) return;
    try {
      await renameList(renameTarget.id, newListName.trim() || renameTarget.name);
      closeListNameSheet();
      void HapticFeedback.success();
    } catch {
      legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s14'));
    }
  }, [renameList, renameTarget, newListName, closeListNameSheet]);

  const activeList = watchlists.find((w) => w.id === activeWatchlistId);

  const liveListData = useMemo(
    () => rows.filter((r) => !!r?.item?.symbol),
    [rows]
  );

  // בזמן גרירה הרשימה «קפואה»: מחירים חיים (כל ~250ms) ומיון לפי שינוי היו מחליפים
  // את data מתחת לאצבע — והגרירה נשברה / קפצה למקום אחר. משחררים אחרי השמירה.
  const [dragFrozen, setDragFrozen] = useState(false);
  const frozenDataRef = useRef<WatchlistRowData[]>(liveListData);
  if (!dragFrozen) frozenDataRef.current = liveListData;
  const listData = dragFrozen ? frozenDataRef.current : liveListData;
  const unfreezeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const freezeForDrag = useCallback(() => {
    if (unfreezeTimerRef.current) clearTimeout(unfreezeTimerRef.current);
    unfreezeTimerRef.current = null;
    hapticDragStart();
    setDragFrozen(true);
  }, []);

  const releaseAfterDrag = useCallback((from: number, to: number) => {
    if (unfreezeTimerRef.current) clearTimeout(unfreezeTimerRef.current);
    // בלי שינוי מקום אין onReorder — משחררים מיד; אחרת onReorder משחרר (גיבוי בטיימר)
    unfreezeTimerRef.current = setTimeout(
      () => {
        unfreezeTimerRef.current = null;
        setDragFrozen(false);
      },
      from === to ? 0 : 1500
    );
  }, []);

  useEffect(
    () => () => {
      if (unfreezeTimerRef.current) clearTimeout(unfreezeTimerRef.current);
    },
    []
  );

  const handleReorder = useCallback(
    ({ from, to }: ReorderableListReorderEvent) => {
      if (from === to) {
        setDragFrozen(false);
        return;
      }
      void HapticFeedback.impactLight();
      const data = reorderItems(frozenDataRef.current, from, to);
      // העדכון האופטימיסטי ב-cache נכנס לפני השחרור — בלי הבהוב לסדר הישן
      reorderSymbols(data.map((r) => r.item.symbol))
        .catch(() => {
          legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s15'));
        });
      if (unfreezeTimerRef.current) clearTimeout(unfreezeTimerRef.current);
      unfreezeTimerRef.current = null;
      setDragFrozen(false);
    },
    [reorderSymbols]
  );

  const handleDragStart = useCallback(() => {
    'worklet';
    runOnJS(freezeForDrag)();
  }, [freezeForDrag]);

  const handleDragEnd = useCallback(
    ({ from, to }: { from: number; to: number }) => {
      'worklet';
      runOnJS(releaseAfterDrag)(from, to);
    },
    [releaseAfterDrag]
  );

  const handleIndexChange = useCallback(() => {
    'worklet';
    runOnJS(hapticDragStep)();
  }, []);

  const handleSwipeRemove = useCallback(
    (row: WatchlistRowData) => {
      const sym = row?.item?.symbol;
      if (!sym) return;
      void removeSymbol(sym).catch(() => legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1')));
    },
    [removeSymbol],
  );

  const renderWatchlistItem = useCallback(
    ({ item, index }: { item: WatchlistRowData; index: number }) => {
      if (!item?.item?.symbol) return null;
      return (
        <ReorderableWatchlistRow
          row={item}
          index={index}
          onPress={handleRowPress}
          onRemove={handleSwipeRemove}
        />
      );
    },
    [handleRowPress, handleSwipeRemove]
  );

  const openListActions = useCallback(
    (id: string, name: string, isDefault: boolean) => {
      void HapticFeedback.medium();
      const buttons = [
        {
          text: i18n.t('auto.screens__Watchlist__WatchlistScreen.s16'),
          style: 'default' as const,
          onPress: () => {
            setNewListName(name);
            setRenameTarget({ id, name });
          },
        },
        ...(!isDefault
          ? [
              {
                text: i18n.t('auto.screens__Watchlist__WatchlistScreen.s17'),
                style: 'destructive' as const,
                onPress: () => {
                  void (async () => {
                    const ok = await showAppConfirm(
                      i18n.t('auto.screens__Watchlist__WatchlistScreen.s18'),
                      i18n.t('auto.screens__Watchlist__WatchlistScreen.s19', { v0: name }),
                      {
                        confirmText: i18n.t('auto.screens__Watchlist__WatchlistScreen.s20'),
                        cancelText: i18n.t('auto.screens__Watchlist__WatchlistScreen.s7'),
                        destructive: true,
                      }
                    );
                    if (ok) {
                      try {
                        await removeList(id);
                      } catch {
                        legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s21'));
                      }
                    }
                  })();
                },
              },
            ]
          : []),
        { text: i18n.t('auto.screens__Watchlist__WatchlistScreen.s7'), style: 'cancel' as const },
      ];
      void showAppDialog({
        title: name,
        message: i18n.t('auto.screens__Watchlist__WatchlistScreen.s22'),
        type: 'info',
        buttons,
      });
    },
    [removeList]
  );



  const styles = useMemo(
    () =>
      StyleSheet.create({
        delayedNote: { fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 10, paddingHorizontal: 16 },
  addMoreBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          height: 44,
          borderRadius: 22,
          marginHorizontal: 16,
          marginTop: 12,
          marginBottom: 8,
        },
        addMoreText: {
          fontSize: 15,
          fontWeight: '600',
        },
        safe: { flex: 1 },
        // הרשימה על המסך עצמו (בלי כרטיס) — ריפוד אופקי בשורות (ROW_PAD_H = ריפוד מסך)
        body: {
          flex: 1,
          minHeight: 0,
          paddingTop: APP_LAYOUT.stackGapSmall,
        },
        panel: {
          flex: 1,
          minHeight: 0,
          width: '100%',
          alignSelf: 'stretch',
        },
        skeletonList: { width: '100%' },
        listWrap: { flex: 1, minHeight: 0, width: '100%' },
        list: { flex: 1 },
        listContent: { flexGrow: 1, paddingBottom: APP_LAYOUT.stackGapSmall },
        // מקום לכפתור האישור הצף
        listContentEmpty: { flexGrow: 1, paddingBottom: 88 },
        quickAddBar: {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: APP_LAYOUT.stackGapSmall,
          paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
        },
        updatingRow: {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          justifyContent: 'center',
          gap: APP_LAYOUT.stackGapSmall,
          paddingVertical: APP_LAYOUT.stackGapSmall,
          borderBottomWidth: 1,
          borderBottomColor: tokens.colors.border.divider,
        },
        updatingText: {
          ...appCaptionStyle,
          width: undefined,
          color: tokens.colors.text.secondary,
        },
      }),
    [tokens]
  );

  return (
    <ScreenChrome>
      <RNSafeAreaView style={styles.safe} edges={['top']}>
        <MainDrawerScreenHeader
          title={i18n.t('auto.screens__Watchlist__WatchlistScreen.s23')}
          onMenuPress={openMainDrawer}
          // בורר רשימות — כמו בורר התיקים ביומן המסחר
          sectionContainerStyle={{
            paddingTop: 0,
            marginTop: APP_LAYOUT.stackGapSmall - APP_LAYOUT.cardPadding,
          }}
          section={
            watchlists.length > 0 ? (
              <PortfolioSwitcher
                portfolios={watchlists}
                selectedId={activeWatchlistId ?? ''}
                onSelect={(id) => setActiveWatchlistId(id)}
                onCreate={() => {
                  setNewListName('');
                  setCreateListOpen(true);
                }}
                onActivePress={(id) => {
                  const list = watchlists.find((w) => w.id === id);
                  if (list) openListActions(list.id, list.name, list.is_default);
                }}
                sheetTitle={i18n.t('auto.screens__Watchlist__WatchlistScreen.s24')}
                createLabel={i18n.t('auto.screens__Watchlist__WatchlistScreen.s12')}
              />
            ) : undefined
          }
          rightAccessory={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {/* search any ticker — opens its sheet (a preview if it isn't in the list) */}
            <DayNavBlurButton
              onPress={() => {
                void HapticFeedback.selection();
                setSearchOpen(true);
              }}
              size={DRAWER_MENU_BUTTON_SIZE}
              accessibilityLabel={i18n.t('auto.screens__Watchlist__WatchlistScreen.searchTicker')}
            >
              <Ionicons name="search" size={22} color={tokens.colors.text.primary} />
            </DayNavBlurButton>
            <DayNavBlurButton
              onPress={() => {
                void HapticFeedback.selection();
                setAddSheetOpen(true);
              }}
              size={DRAWER_MENU_BUTTON_SIZE}
              // the shared green + (same as Tweets / News / the journal)
              style={{ backgroundColor: tokens.colors.primary.main }}
              accessibilityLabel={i18n.t('auto.screens__Watchlist__WatchlistScreen.s25')}
            >
              <Ionicons name="add" size={26} color="#FFFFFF" />
            </DayNavBlurButton>
            </View>
          }
        />
        <View style={[styles.body, { marginBottom: Math.max(0, mainTabsHeight - 12) }]}>
          <MarketsErrorBoundary>
            {isLoading && rows.length === 0 ? (
              <View style={styles.panel}>
                {/* אותה כותרת עמודות כמו ברשימה האמיתית — השלד נראה כמו המסך */}
                <View pointerEvents="none">
                  <WatchlistColumnHeader sortMode={sortMode} onSortChange={setSortMode} />
                </View>
                <View style={styles.skeletonList}>
                  {Array.from({ length: 8 }).map((_, i) => (
                    <React.Fragment key={i}>
                      {i > 0 ? <RowDivider /> : null}
                      <WatchlistRowSkeleton delay={i * 50} index={i} />
                    </React.Fragment>
                  ))}
                </View>
              </View>
            ) : (
              <>
                <View style={styles.panel}>
                  {isFetchingQuotes && listData.length === 0 ? (
                    <View style={styles.updatingRow}>
                      <ActivityIndicator
                        size="small"
                        color={tokens.colors.primary.main}
                      />
                      <Text style={styles.updatingText}>{i18n.t('auto.screens__Watchlist__WatchlistScreen.s26')}</Text>
                    </View>
                  ) : null}
                  {rows.length > 0 ? (
                    <WatchlistColumnHeader
                      sortMode={sortMode}
                      onSortChange={setSortMode}
                    />
                  ) : null}

                  <View style={styles.listWrap}>
                    <ReorderableList onScroll={ringScrollHandler} onLayout={refreshRing.onLayout}
                      data={listData}
                      onReorder={handleReorder}
                      onDragStart={handleDragStart}
                      onDragEnd={handleDragEnd}
                      onIndexChange={handleIndexChange}
                      shouldUpdateActiveItem
                      keyExtractor={(item) =>
                        item?.item?.id ?? String(item?.item?.symbol)
                      }
                      style={styles.list}
                      contentContainerStyle={
                        listData.length === 0
                          ? styles.listContentEmpty
                          : styles.listContent
                      }
                      showsVerticalScrollIndicator={false}
                      onScrollBeginDrag={handleScrollBeginDrag}
                      onScrollEndDrag={handleScrollEndDrag}
                      onMomentumScrollBegin={handleMomentumBegin}
                      onMomentumScrollEnd={handleMomentumEnd}
                      ItemSeparatorComponent={RowDivider}
                      refreshControl={
                        <RefreshControl hideNative
                          refreshing={isRefreshing}
                          onRefresh={() => {
                            void refreshAll();
                          }}
                          tintColor={tokens.colors.primary.main}
                        />
                      }
                      ListEmptyComponent={
                        <WatchlistEmpty
                          onAddPress={() => setAddSheetOpen(true)}
                          picked={quickPicked}
                          onTogglePick={toggleQuickPick}
                        />
                      }
                      renderItem={renderWatchlistItem}
                      ListFooterComponent={
                        listData.length > 0 ? (
                          <View>
                          <Pressable
                            onPress={() => {
                              void HapticFeedback.selection();
                              setAddSheetOpen(true);
                            }}
                            style={[styles.addMoreBtn, { backgroundColor: tokens.colors.background.tertiary }]}
                            accessibilityRole="button"
                          >
                            <Ionicons name="add" size={20} color={tokens.colors.text.primary} />
                            <Text style={[styles.addMoreText, { color: tokens.colors.text.primary }]}>
                              {i18n.t('auto.screens__Watchlist__components__WatchlistAddSheet.s20')}
                            </Text>
                          </Pressable>
                          {/* פריט 33: מחירים שאינם בזמן אמת */}
                          <Text style={[styles.delayedNote, { color: tokens.colors.text.tertiary }]}>
                            המחירים עשויים להיות מושהים. מחוץ לשעות המסחר (Pre / After) מוצג מחיר הסגירה האחרון.
                          </Text>
                          </View>
                        ) : undefined
                      }
                    />
<RefreshRing ring={refreshRing} />
                  </View>
                </View>
                {/* אישור ההוספה המהירה — צף בתחתית כל עוד יש בחירה */}
                {listData.length === 0 && quickPicked.length > 0 ? (
                  <View style={styles.quickAddBar} pointerEvents="box-none">
                    <UIButton
                      title={quickPicked.length === 1 ? i18n.t('auto.screens__Watchlist__WatchlistScreen.s27') : i18n.t('auto.screens__Watchlist__WatchlistScreen.s28', { v0: quickPicked.length })}
                      variant="primary"
                      size="lg"
                      fullWidth
                      loading={quickAdding}
                      onPress={() => void finishQuickAdd()}
                    />
                  </View>
                ) : null}
              </>
            )}
          </MarketsErrorBoundary>
        </View>
      </RNSafeAreaView>

      <WatchlistAddSheet
        visible={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        existingSymbols={existingSymbols}
        onAdd={async (symbol, name) => {
          try {
            await addSymbol(symbol, name);
          } catch {
            legacyAlert(i18n.t('auto.screens__Watchlist__WatchlistScreen.s1'), i18n.t('auto.screens__Watchlist__WatchlistScreen.s3'));
          }
        }}
      />

      <WatchlistListNameSheet
        visible={createListOpen || !!renameTarget}
        mode={renameTarget ? 'rename' : 'create'}
        value={newListName}
        onChangeValue={setNewListName}
        onClose={closeListNameSheet}
        onSubmit={() => {
          if (renameTarget) void handleRenameList();
          else void handleCreateList();
        }}
      />

      <WatchlistAddSheet
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        existingSymbols={existingSymbols}
        onAdd={() => {}}
        title={i18n.t('auto.screens__Watchlist__WatchlistScreen.searchTicker')}
        onSelect={(pick) => {
          void openSearchResult(pick);
        }}
      />

      <WatchlistSymbolSheet
        visible={!!notesTarget || !!previewRow}
        row={notesTarget ?? previewRow}
        previewOnly={!notesTarget && !!previewRow}
        onRequestAdd={addPreview}
        notes={notesDraft}
        onChangeNotes={setNotesDraft}
        onClose={() => {
          setNotesTarget(null);
          setPreviewRow(null);
        }}
        onSaveNotes={() => {
          void saveNotes();
        }}
        onRemove={removeFromSheet}
        onPatch={async (itemId, patch) => {
          await patchItem(itemId, patch);
        }}
        onAddToJournal={goAddTrade}
      />
    </ScreenChrome>
  );
}
