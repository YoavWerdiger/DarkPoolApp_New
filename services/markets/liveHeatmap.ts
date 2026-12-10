import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';

/** t ticker · s sector · m market cap · p last price · c % change vs yesterday's close */
export type HeatmapRow = { t: string; s: string; m: number; p: number; c: number };
export type HeatmapSnapshot = { asOf: number; rows: HeatmapRow[] };

const REFRESH_MS = 60_000;
let cache: HeatmapSnapshot | null = null;

export async function fetchLiveHeatmap(): Promise<HeatmapSnapshot | null> {
  const { data, error } = await supabase.functions.invoke('market-heatmap', { body: { since: cache?.asOf ?? null } });
  if (error || !data || !Array.isArray((data as HeatmapSnapshot).rows)) return cache; // incl. { same: true }
  cache = data as HeatmapSnapshot;
  return cache;
}

/** live snapshot of the 500 largest US stocks — refreshes every minute while the screen is open and the app is up */
export function useLiveHeatmap(enabled = true) {
  const focused = useIsFocused();
  const [snap, setSnap] = useState<HeatmapSnapshot | null>(cache);
  useEffect(() => {
    if (!enabled || !focused) return;
    let alive = true;
    let active = AppState.currentState === 'active';
    const load = () => {
      if (!active) return;
      void fetchLiveHeatmap().then((s) => alive && s && setSnap(s));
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
  }, [enabled, focused]);
  return snap;
}
