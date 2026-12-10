import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';

/** t ticker · s sector · m market cap · p last price · c % change today (24h for crypto) · i logo url · v chart symbol */
export type HeatmapRow = { t: string; s: string; m: number; p: number; c: number; i?: string; v?: string };
export type HeatmapUniverse = 'us_top500' | 'ndx' | 'crypto';
export type HeatmapSnapshot = { asOf: number; rows: HeatmapRow[] };

const REFRESH_MS = 60_000;
const cache: Partial<Record<HeatmapUniverse, HeatmapSnapshot>> = {};

export async function fetchLiveHeatmap(universe: HeatmapUniverse): Promise<HeatmapSnapshot | null> {
  const prev = cache[universe] ?? null;
  const { data, error } = await supabase.functions.invoke('market-heatmap', { body: { universe, since: prev?.asOf ?? null } });
  if (error || !data || !Array.isArray((data as HeatmapSnapshot).rows)) return prev; // incl. { same: true }
  cache[universe] = data as HeatmapSnapshot;
  return cache[universe]!;
}

/** live snapshot of a map (US top 500 / Nasdaq-100 / top crypto) — refreshes every minute while the screen is open */
export function useLiveHeatmap(universe: HeatmapUniverse) {
  const focused = useIsFocused();
  const [snap, setSnap] = useState<HeatmapSnapshot | null>(cache[universe] ?? null);
  useEffect(() => {
    setSnap(cache[universe] ?? null);
    if (!focused) return;
    let alive = true;
    let active = AppState.currentState === 'active';
    const load = () => {
      if (!active) return;
      void fetchLiveHeatmap(universe).then((s) => alive && s && setSnap(s));
    };
    load();
    const tick = setInterval(load, REFRESH_MS);
    const sub = AppState.addEventListener('change', (st) => {
      const was = active;
      active = st === 'active';
      if (active && !was) load();
    });
    return () => {
      alive = false;
      clearInterval(tick);
      sub.remove();
    };
  }, [universe, focused]);
  return snap;
}
