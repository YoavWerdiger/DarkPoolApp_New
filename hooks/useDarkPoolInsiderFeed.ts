/**
 * useDarkPoolInsiderFeed.ts
 * -----------------------------------------------------------------------------
 * הוק לפיד "LATEST TRADES" של ה-Dark Pool — מציג רכישות בכירים אחרונות
 * מ-`dark_pool_insider_buys` (סנכרון `sync-insider-buys`, מקור ראשי Quiver `/beta/live/insiders`).
 *
 * לכל עסקה מצרפים quote נוכחי (Finnhub/Yahoo דרך `portfolioPriceFeed`) כדי
 * להציג "Since trade +X%" כמו במסך InsiderWave.
 *
 * תומך ב-2 מצבי טאב:
 *   - 'all'        – כל הבכירים האחרונים
 *   - 'watchlist'  – רק טיקרים שהמשתמש עוקב אחריהם דרך dark_pool_watchlists
 *
 * Premium gating:
 *   - free   – top 3 רשומות, השהייה של 15 דקות
 *   - premium – ללא הגבלה
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { hydrateFeedFromDisk, persistFeedToDisk } from '../services/darkpool/feedDiskCache';
import { appQueryKeys } from '../lib/appQueryKeys';
import { queryClient } from '../lib/queryClient';
import {
  listRecentInsiderTrades,
  listWatchlist,
} from '../services/darkpool/darkPoolService';
import {
  buildFeedItem,
  type InsiderTradeFeedItem,
} from '../screens/DarkPool/utils/insiderFeedCalc';
import { seedFeedQuoteMap } from '../screens/DarkPool/utils/feedQuoteCache';
import { fetchAndCacheFeedQuotes } from '../screens/DarkPool/utils/feedQuotes';
import {
  DARK_POOL_INSIDER_UW_ONLY,
  DARK_POOL_PREMIUM_GATING_ENABLED,
  DARK_POOL_FEED_ENRICH_QUOTES,
  DARK_POOL_FEED_STALE_MS,
  DARK_POOL_SEC_PRODUCTION,
} from '../types/darkpool.types';
import { triggerInsiderSync } from '../services/darkpool/uwSignalsService';
import { fetchUwLiveInsiderFeed } from '../services/darkpool/uwInsiderFeedService';
import { usePremiumAccess } from './usePremiumAccess';

export type DarkPoolFeedTab = 'congress' | 'all' | 'watchlist' | 'following';
export type { InsiderTradeFeedItem };

export interface UseDarkPoolInsiderFeedOptions {
  tab: DarkPoolFeedTab;
  /** אופציונלי — מגביל את גודל ה-fetch. */
  limit?: number;
  /** כבה fetch (למשל כשמציגים רק פיד מעקב בכירים). */
  enabled?: boolean;
}

function insiderQuoteSeed(
  queryKey?: readonly unknown[]
): ReturnType<typeof seedFeedQuoteMap> {
  const previous = queryKey
    ? queryClient.getQueryData<InsiderTradeFeedItem[]>(queryKey)
    : undefined;
  return seedFeedQuoteMap({ previousItems: previous ?? [] });
}

async function enrichInsiderQuotes(
  trades: Awaited<ReturnType<typeof listRecentInsiderTrades>>,
  queryKey?: readonly unknown[]
): Promise<InsiderTradeFeedItem[]> {
  const seeded = insiderQuoteSeed(queryKey);
  if (!DARK_POOL_FEED_ENRICH_QUOTES) {
    return trades.map((trade) => buildFeedItem(trade, seeded));
  }
  const quotes = await fetchAndCacheFeedQuotes(
    trades.map((t) => t.ticker),
    seeded
  );
  return trades.map((trade) => buildFeedItem(trade, quotes));
}

export async function loadInsider(
  tab: DarkPoolFeedTab,
  limit: number | undefined,
  isPremium: boolean,
  refresh: boolean,
  opts?: { deferQuotes?: boolean; queryKey?: readonly unknown[] }
): Promise<InsiderTradeFeedItem[]> {
  let watchedTickers: string[] | undefined;
  if (tab === 'watchlist') {
    const wl = await listWatchlist().catch(() => []);
    watchedTickers = wl.map((r) => r.ticker);
    if (watchedTickers.length === 0) return [];
  }

  let trades = await listRecentInsiderTrades({
    isPremium,
    watchedTickers,
    limit: limit ?? (isPremium ? 30 : 3),
  });

  if (trades.length === 0 && DARK_POOL_INSIDER_UW_ONLY && tab !== 'watchlist') {
    try {
      trades = await fetchUwLiveInsiderFeed(limit ?? 40, refresh);
    } catch (e) {
      console.warn('uw live insider feed fallback', e);
    }
  }

  const deferQuotes = opts?.deferQuotes !== false && DARK_POOL_FEED_ENRICH_QUOTES;
  const key = opts?.queryKey;
  if (!deferQuotes) {
    return enrichInsiderQuotes(trades, key);
  }

  // First paint: DB + quotes מהקאש; fetch חי ברקע בלי לקרוס את השורות
  const firstPaint = trades.map((trade) =>
    buildFeedItem(trade, insiderQuoteSeed(key))
  );
  if (key && trades.length > 0) {
    void enrichInsiderQuotes(trades, key)
      .then((enriched) => {
        queryClient.setQueryData(key, enriched);
      })
      .catch(() => undefined);
  }
  return firstPaint;
}

export function useDarkPoolInsiderFeed({
  tab,
  limit,
  enabled = true,
}: UseDarkPoolInsiderFeedOptions) {
  const { hasAccess: subscriptionIsPremium } = usePremiumAccess();
  // כש-Premium gating כבוי — כולם מקבלים גישה מלאה (ללא השהייה / מגבלת כמות).
  const isPremium = DARK_POOL_PREMIUM_GATING_ENABLED ? subscriptionIsPremium : true;
  const forceRef = useRef(false);
  const queryKey = appQueryKeys.insiderFeed(tab, isPremium, limit);

  const query = useQuery<InsiderTradeFeedItem[]>({
    queryKey,
    queryFn: () => {
      const refresh = forceRef.current;
      forceRef.current = false;
      return loadInsider(tab, limit, isPremium, refresh, {
        deferQuotes: true,
        queryKey,
      });
    },
    enabled,
    staleTime: DARK_POOL_FEED_STALE_MS,
    placeholderData: (previous) => previous ?? [],
  });

  const keyStr = JSON.stringify(queryKey);
  // כניסה אופטימיסטית: הפיד האחרון מהדיסק מיד; הרשת מרעננת ברקע בשקט
  useEffect(() => {
    if (enabled) void hydrateFeedFromDisk(queryKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyStr, enabled]);
  useEffect(() => {
    if (!query.isPlaceholderData && query.isSuccess) persistFeedToDisk(queryKey, query.data, query.dataUpdatedAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, query.dataUpdatedAt, query.isPlaceholderData, query.isSuccess, keyStr]);

  // ספינר רק במשיכה של המשתמש — לא ברענון רקע בכניסה למסך
  const [pulling, setPulling] = useState(false);

  const refetch = useCallback(async () => {
    setPulling(true);
    try {
      forceRef.current = true;
      // SEC production: pull-to-refresh = DB only; Quiver/Form4 sync is pg_cron.
      // Docs: docs/DARK_POOL_DATA_SYNC.md
      if (!DARK_POOL_SEC_PRODUCTION) {
        try {
          await triggerInsiderSync();
        } catch (e) {
          console.warn('insider sync on refresh', e);
        }
      }
      await query.refetch();
    } finally {
      setPulling(false);
    }
  }, [query]);

  return {
    trades: query.data ?? [],
    // אין עדיין נתונים אמיתיים (גם placeholder ריק) — שלד, לא «אין עסקאות»
    loading: !(query.data && query.data.length > 0) && (query.isLoading || query.isPlaceholderData || query.isFetching),
    refreshing: pulling,
    error: query.error ? (query.error as Error).message : null,
    isPremium,
    refetch,
  };
}
