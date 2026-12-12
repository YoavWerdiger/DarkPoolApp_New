import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from '@react-navigation/native';
import { appQueryKeys } from '../lib/appQueryKeys';
import {
  addWatchlistItem,
  createWatchlist,
  deleteWatchlist,
  listWatchlistItems,
  listWatchlists,
  removeWatchlistItem,
  renameWatchlist,
  reorderWatchlistItems,
  updateWatchlistItem,
  buildWatchlistItemPayload,
} from '../services/watchlist/watchlistService';
import {
  computeVsEntry,
  computeVsTarget,
  loadWatchlistInsights,
} from '../services/watchlist/watchlistInsights';
import type {
  StockWatchlist,
  WatchlistDaySummary,
  WatchlistFilterMode,
  WatchlistItemPatch,
  WatchlistRowData,
  WatchlistSortMode,
} from '../services/watchlist/watchlistTypes';
import {
  clearPriceCaches,
  getQuotes,
  getSymbolsRangeStats,
  type SymbolRangeStats,
} from '../services/portfolios/portfolioPriceFeed';
import { realtimeQuotes } from '../services/portfolios/realtimeQuotes';
import type { PriceQuote } from '../screens/Portfolios/portfolioTypes';
import { HapticFeedback } from '../utils/hapticFeedback';
import type { StockWatchlistItem } from '../services/watchlist/watchlistTypes';

const EMPTY_QUOTES: Record<string, PriceQuote> = Object.freeze({});
const EMPTY_RANGE_STATS: Record<string, SymbolRangeStats> = Object.freeze({});
const EMPTY_WATCHLISTS: StockWatchlist[] = Object.freeze([]) as unknown as StockWatchlist[];
const EMPTY_ITEMS: Awaited<ReturnType<typeof listWatchlistItems>> = Object.freeze(
  []
) as unknown as Awaited<ReturnType<typeof listWatchlistItems>>;

function computeChange(quote: PriceQuote | undefined): {
  change: number | null;
  changePct: number | null;
} {
  if (!quote || quote.previous_close == null || quote.previous_close === 0) {
    return { change: null, changePct: null };
  }
  const change = quote.price - quote.previous_close;
  const changePct = (change / quote.previous_close) * 100;
  return { change, changePct };
}

function summarize(rows: WatchlistRowData[]): WatchlistDaySummary {
  let up = 0;
  let down = 0;
  let flat = 0;
  let sumPct = 0;
  let pctCount = 0;
  for (const r of rows) {
    if (r.changePct == null) continue;
    if (r.changePct > 0.01) up += 1;
    else if (r.changePct < -0.01) down += 1;
    else flat += 1;
    sumPct += r.changePct;
    pctCount += 1;
  }
  return {
    total: rows.length,
    up,
    down,
    flat,
    avgChangePct: pctCount > 0 ? sumPct / pctCount : null,
  };
}

function sortRows(rows: WatchlistRowData[], mode: WatchlistSortMode): WatchlistRowData[] {
  const copy = [...rows];
  switch (mode) {
    case 'change_desc':
      return copy.sort((a, b) => (b.changePct ?? -Infinity) - (a.changePct ?? -Infinity));
    case 'change_asc':
      return copy.sort((a, b) => (a.changePct ?? Infinity) - (b.changePct ?? Infinity));
    case 'change_abs_desc':
      return copy.sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
    case 'change_abs_asc':
      return copy.sort((a, b) => (a.change ?? Infinity) - (b.change ?? Infinity));
    case 'volume_desc':
      return copy.sort((a, b) => (b.volume ?? -Infinity) - (a.volume ?? -Infinity));
    case 'volume_asc':
      return copy.sort((a, b) => (a.volume ?? Infinity) - (b.volume ?? Infinity));
    case 'name':
      return copy.sort((a, b) => a.item.symbol.localeCompare(b.item.symbol));
    case 'price_desc':
      return copy.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
    case 'custom':
    default:
      return copy.sort((a, b) => a.item.sort_order - b.item.sort_order);
  }
}

function filterRows(
  rows: WatchlistRowData[],
  mode: WatchlistFilterMode
): WatchlistRowData[] {
  switch (mode) {
    case 'up':
      return rows.filter((r) => (r.changePct ?? 0) > 0.01);
    case 'down':
      return rows.filter((r) => (r.changePct ?? 0) < -0.01);
    case 'volume': {
      const vols = rows.map((r) => r.volume).filter((v): v is number => v != null);
      if (vols.length === 0) return rows;
      const sorted = [...vols].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      return rows.filter((r) => (r.volume ?? 0) >= median * 1.5 && (r.volume ?? 0) > 0);
    }
    case 'events':
      return rows.filter((r) => !!r.earningsDate);
    case 'alerts':
      return rows.filter((r) => r.item.alerts_enabled);
    case 'all':
    default:
      return rows;
  }
}

function shallowEqualRow(a: WatchlistRowData, b: WatchlistRowData): boolean {
  const ka = Object.keys(a) as (keyof WatchlistRowData)[];
  for (const k of ka) {
    if (a[k] !== b[k]) return false;
  }
  return ka.length === Object.keys(b).length;
}

export function useWatchlist() {
  const queryClient = useQueryClient();
  // עם detachInactiveScreens=false המסך נשאר mounted — polling/WS רק כשבאמת בפרונט
  const isFocused = useIsFocused();
  const [activeWatchlistId, setActiveWatchlistId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<WatchlistSortMode>('custom');
  const [filterMode, setFilterMode] = useState<WatchlistFilterMode>('all');
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const [isStreaming, setIsStreaming] = useState(false);
  const [quotesRefreshing, setQuotesRefreshing] = useState(false);

  const listsQuery = useQuery({
    queryKey: appQueryKeys.watchlists,
    queryFn: listWatchlists,
    staleTime: 60_000,
  });

  const watchlists: StockWatchlist[] = listsQuery.data ?? EMPTY_WATCHLISTS;

  useEffect(() => {
    if (!activeWatchlistId && watchlists.length > 0) {
      const def = watchlists.find((w) => w.is_default) ?? watchlists[0];
      setActiveWatchlistId(def.id);
    }
  }, [activeWatchlistId, watchlists]);

  const itemsQuery = useQuery({
    queryKey: appQueryKeys.watchlistItems(activeWatchlistId ?? ''),
    queryFn: () => listWatchlistItems(activeWatchlistId!),
    enabled: !!activeWatchlistId,
    staleTime: 30_000,
  });

  // טעינה מראש של שאר הרשימות (מניות + מחירים) — מעבר בין רשימות מיידי, בלי סקלטון
  useEffect(() => {
    if (!isFocused || watchlists.length < 2) return;
    let cancelled = false;
    void (async () => {
      for (const list of watchlists) {
        if (cancelled || list.id === activeWatchlistId) continue;
        try {
          const listItems = await queryClient.fetchQuery({
            queryKey: appQueryKeys.watchlistItems(list.id),
            queryFn: () => listWatchlistItems(list.id),
            staleTime: 30_000,
          });
          const syms = listItems.map((i) => i.symbol);
          if (cancelled || syms.length === 0) continue;
          const key = [...syms].sort().join('|');
          await queryClient.prefetchQuery({
            queryKey: appQueryKeys.watchlistQuotes(key),
            queryFn: async () => {
              const map = await getQuotes(syms);
              const obj: Record<string, PriceQuote> = {};
              map.forEach((q, sym) => {
                obj[sym] = q;
              });
              return obj;
            },
            staleTime: 60_000,
          });
        } catch {
          /* best effort */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isFocused, watchlists, activeWatchlistId, queryClient]);

  const items = itemsQuery.data ?? EMPTY_ITEMS;
  const symbols = useMemo(() => items.map((i) => i.symbol), [items]);
  const symbolsKey = useMemo(() => [...symbols].sort().join('|'), [symbols]);

  const quotesQuery = useQuery({
    queryKey: appQueryKeys.watchlistQuotes(symbolsKey),
    queryFn: async () => {
      if (symbols.length === 0) return {} as Record<string, PriceQuote>;
      // full quotes — volume / open / high / low (the DB price cache has none; volume showed 0)
      const map = await getQuotes(symbols, { full: true });
      const obj: Record<string, PriceQuote> = {};
      map.forEach((q, sym) => {
        obj[sym] = q;
      });
      return obj;
    },
    enabled: symbols.length > 0 && isFocused,
    staleTime: 60_000,
    refetchInterval: isFocused ? 60_000 : false,
  });

  const insightsQuery = useQuery({
    queryKey: appQueryKeys.watchlistInsights(symbolsKey),
    queryFn: () => loadWatchlistInsights(symbols),
    enabled: symbols.length > 0 && isFocused,
    staleTime: 5 * 60_000,
  });

  // אחרי מחירים — כדי לא לחסום את הטעינה הראשונית בבקשות Yahoo
  const rangeStatsQuery = useQuery({
    queryKey: appQueryKeys.watchlistRangeStats(symbolsKey),
    queryFn: () => getSymbolsRangeStats(symbols),
    enabled: symbols.length > 0 && isFocused && !!quotesQuery.data,
    staleTime: 15 * 60_000,
  });

  const quotes = quotesQuery.data ?? EMPTY_QUOTES;
  const insights = insightsQuery.data;
  const rangeStats = rangeStatsQuery.data ?? EMPTY_RANGE_STATS;

  const pendingRef = useRef<Record<string, number>>({});
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // בזמן גלילה לא מעדכנים מחירים חיים (כל עדכון מרנדר שורות) — נאסף ומוחל כשהגלילה נעצרת
  const liveUpdatesPausedRef = useRef(false);
  const flushPending = useCallback(() => {
    flushTimerRef.current = null;
    if (liveUpdatesPausedRef.current) return;
    const batch = pendingRef.current;
    if (Object.keys(batch).length === 0) return;
    pendingRef.current = {};
    setLivePrices((prev) => ({ ...prev, ...batch }));
  }, []);
  const setLiveUpdatesPaused = useCallback(
    (paused: boolean) => {
      liveUpdatesPausedRef.current = paused;
      if (!paused && !flushTimerRef.current) {
        flushTimerRef.current = setTimeout(flushPending, 120);
      }
    },
    [flushPending]
  );

  useEffect(() => {
    if (!isFocused || symbols.length === 0) {
      setIsStreaming(false);
      if (!isFocused) setLivePrices({});
      return;
    }
    setIsStreaming(true);
    const release = realtimeQuotes.subscribeMany(symbols);
    const unsub = realtimeQuotes.on((symbol, price) => {
      pendingRef.current[symbol] = price;
      if (flushTimerRef.current || liveUpdatesPausedRef.current) return;
      // ~1/s: live enough, and the list isn't re-rendered four times a second under the finger
      flushTimerRef.current = setTimeout(flushPending, 1000);
    });
    return () => {
      release();
      unsub();
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      setIsStreaming(false);
    };
  }, [isFocused, symbolsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // שורה שלא השתנתה שומרת על אותו אובייקט — כך React.memo בשורה עובד ורק המניה שהמחיר שלה זז מתרנדרת
  const rowCacheRef = useRef<Map<string, WatchlistRowData>>(new Map());
  const rowsAll: WatchlistRowData[] = useMemo(() => {
    const prevCache = rowCacheRef.current;
    const nextCache = new Map<string, WatchlistRowData>();
    const built = items.map((item) => {
      const base = quotes[item.symbol];
      const live = livePrices[item.symbol];
      const price = live ?? base?.price ?? null;
      const previousClose = base?.previous_close ?? null;
      let change: number | null = null;
      let changePct: number | null = null;
      if (price != null && previousClose != null && previousClose !== 0) {
        change = price - previousClose;
        changePct = (change / previousClose) * 100;
      } else if (base) {
        const c = computeChange(base);
        change = c.change;
        changePct = c.changePct;
      }
      const earn = insights?.earningsBySymbol[item.symbol];
      const range = rangeStats[item.symbol];
      const next: WatchlistRowData = {
        item,
        price,
        previousClose,
        open: base?.open ?? null,
        dayHigh: base?.day_high ?? null,
        dayLow: base?.day_low ?? null,
        volume: base?.volume ?? null,
        change,
        changePct,
        currency: base?.currency ?? 'USD',
        asOf: base?.as_of ?? null,
        isLive: live != null,
        vsEntryPct: computeVsEntry(price, item.entry_price),
        vsTargetPct: computeVsTarget(price, item.target_price),
        earningsDate: earn?.date ?? null,
        earningsSession: earn?.session ?? null,
        weekHigh: range?.weekHigh ?? null,
        weekLow: range?.weekLow ?? null,
        high52: range?.high52 ?? null,
        low52: range?.low52 ?? null,
      };
      const key = item.id ?? item.symbol;
      const prev = prevCache.get(key);
      const row = prev && shallowEqualRow(prev, next) ? prev : next;
      nextCache.set(key, row);
      return row;
    });
    rowCacheRef.current = nextCache;
    return sortRows(built, sortMode);
  }, [items, quotes, livePrices, sortMode, insights, rangeStats]);

  // התראות אישיות נבדקות בשרת (Edge Function watchlist-alerts מ-pg_cron) ונשלחות כפוש —
  // לא כאן. בדיקה בצד הלקוח ירתה רק כשהמסך פתוח, וחזרה על עצמה בכל כניסה.

  const rows = useMemo(
    () => filterRows(rowsAll, filterMode),
    [rowsAll, filterMode]
  );

  const summary = useMemo(() => summarize(rowsAll), [rowsAll]);

  const refreshQuotes = useCallback(async () => {
    setQuotesRefreshing(true);
    try {
      clearPriceCaches();
      await queryClient.invalidateQueries({
        queryKey: appQueryKeys.watchlistQuotes(symbolsKey),
      });
      await quotesQuery.refetch();
    } finally {
      setQuotesRefreshing(false);
    }
  }, [queryClient, quotesQuery, symbolsKey]);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      listsQuery.refetch(),
      itemsQuery.refetch(),
      refreshQuotes(),
      insightsQuery.refetch(),
      rangeStatsQuery.refetch(),
    ]);
  }, [listsQuery, itemsQuery, refreshQuotes, insightsQuery, rangeStatsQuery]);

  const invalidateItems = useCallback(async () => {
    if (!activeWatchlistId) return;
    await queryClient.invalidateQueries({
      queryKey: appQueryKeys.watchlistItems(activeWatchlistId),
    });
  }, [activeWatchlistId, queryClient]);

  const addSymbol = useCallback(
    async (symbol: string, companyName?: string | null) => {
      if (!activeWatchlistId) return;
      // אופטימי: השורה נכנסת לרשימה מיד; כשל בשרת — מוציאים אותה (rollback)
      const key = appQueryKeys.watchlistItems(activeWatchlistId);
      void queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<typeof items>(key);
      const sym = symbol.toUpperCase();
      if (previous && !previous.some((it) => it.symbol.toUpperCase() === sym)) {
        const temp: StockWatchlistItem = {
          id: `temp-${sym}`,
          watchlist_id: activeWatchlistId,
          user_id: '',
          symbol: sym,
          company_name: companyName ?? null,
          notes: null,
          sort_order: previous.length,
          created_at: new Date().toISOString(),
          entry_price: null,
          target_price: null,
          alert_above: null,
          alert_below: null,
          alert_change_pct: null,
          alert_above_prices: [],
          alert_below_prices: [],
          alert_change_pcts: [],
          alerts_enabled: false,
          alert_day_high: false,
          alert_week_high: false,
          alert_week_low: false,
          alert_52w_high: false,
          alert_52w_low: false,
          alert_entry_gain_pct: null,
          alert_entry_loss_pct: null,
          alert_entry_gain_pcts: [],
          alert_entry_loss_pcts: [],
          alert_target_hit: false,
          alert_earnings: false,
        };
        queryClient.setQueryData<typeof items>(key, [...previous, temp]);
      }
      try {
        await addWatchlistItem({
          watchlistId: activeWatchlistId,
          symbol,
          companyName,
        });
        void HapticFeedback.success();
      } catch (e) {
        if (previous) queryClient.setQueryData(key, previous);
        void HapticFeedback.error();
        throw e;
      }
      await invalidateItems();
      await queryClient.invalidateQueries({
        queryKey: appQueryKeys.watchlistInsights(symbolsKey),
      });
    },
    [activeWatchlistId, invalidateItems, items, queryClient, symbolsKey]
  );

  /** הוספה של כמה סימבולים יחד (הוספה מהירה) — רענון אחד בסוף */
  const addSymbols = useCallback(
    async (items: Array<{ symbol: string; companyName?: string | null }>) => {
      if (!activeWatchlistId || items.length === 0) return;
      for (const it of items) {
        await addWatchlistItem({
          watchlistId: activeWatchlistId,
          symbol: it.symbol,
          companyName: it.companyName,
        });
      }
      await invalidateItems();
      await queryClient.invalidateQueries({
        queryKey: appQueryKeys.watchlistInsights(symbolsKey),
      });
    },
    [activeWatchlistId, invalidateItems, queryClient, symbolsKey]
  );

  // אופטימי: השורה יוצאת מהרשימה מיד; כשל בשרת — מחזירים אותה
  const removeSymbol = useCallback(
    async (symbol: string) => {
      if (!activeWatchlistId) return;
      const key = appQueryKeys.watchlistItems(activeWatchlistId);
      void queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<typeof items>(key);
      if (previous) {
        const sym = symbol.toUpperCase();
        queryClient.setQueryData<typeof items>(
          key,
          previous.filter((it) => it.symbol.toUpperCase() !== sym)
        );
      }
      try {
        await removeWatchlistItem(activeWatchlistId, symbol);
      } catch (e) {
        if (previous) queryClient.setQueryData(key, previous);
        throw e;
      }
      void invalidateItems();
    },
    [activeWatchlistId, invalidateItems, queryClient]
  );

  // אופטימי: הערות / מחיר כניסה / יעד / התראות מתעדכנים בשורה מיד; כשל בשרת — חוזרים לערך הקודם
  const patchItem = useCallback(
    async (itemId: string, patch: WatchlistItemPatch) => {
      const key = activeWatchlistId ? appQueryKeys.watchlistItems(activeWatchlistId) : null;
      const previous = key ? queryClient.getQueryData<typeof items>(key) : undefined;
      if (key && previous) {
        void queryClient.cancelQueries({ queryKey: key });
        const row = buildWatchlistItemPayload(patch);
        queryClient.setQueryData<typeof items>(
          key,
          previous.map((it) => (it.id === itemId ? ({ ...it, ...row } as typeof it) : it))
        );
      }
      try {
        await updateWatchlistItem(itemId, patch);
      } catch (e) {
        if (key && previous) queryClient.setQueryData(key, previous);
        throw e;
      }
      void invalidateItems();
    },
    [activeWatchlistId, invalidateItems, queryClient]
  );

  const setNotes = useCallback(
    (itemId: string, notes: string | null) => patchItem(itemId, { notes }),
    [patchItem]
  );

  const reorderSymbols = useCallback(
    async (orderedSymbols: string[]) => {
      if (!activeWatchlistId) return;
      const key = appQueryKeys.watchlistItems(activeWatchlistId);
      void queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<typeof items>(key);
      if (previous) {
        const orderBySymbol = new Map(
          orderedSymbols.map((symbol, index) => [symbol.toUpperCase(), index])
        );
        queryClient.setQueryData<typeof items>(
          key,
          previous
            .map((it) => ({
              ...it,
              sort_order: orderBySymbol.get(it.symbol.toUpperCase()) ?? it.sort_order,
            }))
            .sort((a, b) => a.sort_order - b.sort_order)
        );
      }
      setSortMode('custom');
      try {
        await reorderWatchlistItems(activeWatchlistId, orderedSymbols);
      } catch (e) {
        if (previous) queryClient.setQueryData(key, previous);
        throw e;
      }
    },
    [activeWatchlistId, queryClient]
  );

  const moveSymbol = useCallback(
    async (symbol: string, direction: -1 | 1) => {
      const ordered = [...rowsAll]
        .sort((a, b) => a.item.sort_order - b.item.sort_order)
        .map((r) => r.item.symbol);
      const idx = ordered.indexOf(symbol.toUpperCase());
      if (idx < 0) return;
      const next = idx + direction;
      if (next < 0 || next >= ordered.length) return;
      const copy = [...ordered];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      await reorderSymbols(copy);
    },
    [rowsAll, reorderSymbols]
  );

  const addList = useCallback(
    async (name: string) => {
      const created = await createWatchlist(name);
      await queryClient.invalidateQueries({ queryKey: appQueryKeys.watchlists });
      setActiveWatchlistId(created.id);
      return created;
    },
    [queryClient]
  );

  // אופטימי: השם החדש מופיע מיד; כשל — חוזר לשם הקודם
  const renameList = useCallback(
    async (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const key = appQueryKeys.watchlists;
      void queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<StockWatchlist[]>(key);
      if (previous) {
        queryClient.setQueryData<StockWatchlist[]>(
          key,
          previous.map((w) => (w.id === id ? { ...w, name: trimmed } : w))
        );
      }
      try {
        await renameWatchlist(id, name);
      } catch (e) {
        if (previous) queryClient.setQueryData(key, previous);
        throw e;
      }
      void queryClient.invalidateQueries({ queryKey: key });
    },
    [queryClient]
  );

  // אופטימי: הרשימה יוצאת מיד; כשל — חוזרת (והבחירה חוזרת אליה)
  const removeList = useCallback(
    async (id: string) => {
      const key = appQueryKeys.watchlists;
      void queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<StockWatchlist[]>(key);
      const wasActive = activeWatchlistId === id;
      if (previous) queryClient.setQueryData<StockWatchlist[]>(key, previous.filter((w) => w.id !== id));
      if (wasActive) setActiveWatchlistId(null);
      try {
        await deleteWatchlist(id);
      } catch (e) {
        if (previous) queryClient.setQueryData(key, previous);
        if (wasActive) setActiveWatchlistId(id);
        throw e;
      }
      void queryClient.invalidateQueries({ queryKey: key });
    },
    [activeWatchlistId, queryClient]
  );

  return {
    watchlists,
    activeWatchlistId,
    setActiveWatchlistId,
    rows,
    rowsAll,
    summary,
    sortMode,
    setSortMode,
    filterMode,
    setFilterMode,
    isStreaming,
    setLiveUpdatesPaused,
    isLoading: listsQuery.isLoading || itemsQuery.isLoading,
    isFetchingQuotes: quotesQuery.isFetching || quotesRefreshing,
    isRefreshing:
      listsQuery.isFetching ||
      itemsQuery.isFetching ||
      quotesRefreshing ||
      insightsQuery.isFetching,
    error: listsQuery.error || itemsQuery.error,
    refreshAll,
    refreshQuotes,
    addSymbol,
    addSymbols,
    removeSymbol,
    setNotes,
    patchItem,
    reorderSymbols,
    moveSymbol,
    addList,
    renameList,
    removeList,
  };
}
