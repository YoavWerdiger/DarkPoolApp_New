import { useEffect, useState } from 'react';
import { IAP_ENABLED } from '../lib/iapProducts';
import { loadStorePrices, type StorePrice } from '../services/iapService';

/** remembered for the session — reopening the plans shows the store prices at once (no ₪ → $ jump) */
let memo: Record<string, StorePrice> | null = null;
/** how long the plans wait for the store before falling back to the app's own ₪ prices */
const STORE_WAIT_MS = 2500;

/** מחירים מקומיים מהחנות (מובייל בלבד). בווב / לפני טעינה — אובייקט ריק. */
export function useStorePrices(): Record<string, StorePrice> {
  return useStorePriceState().prices;
}

/** store prices + whether they're settled (loaded, or the wait ran out) — show prices only once ready */
export function useStorePriceState(): { prices: Record<string, StorePrice>; ready: boolean } {
  const [prices, setPrices] = useState<Record<string, StorePrice>>(memo ?? {});
  const [ready, setReady] = useState(!IAP_ENABLED || memo != null);
  useEffect(() => {
    if (!IAP_ENABLED) return;
    let alive = true;
    const timer = setTimeout(() => alive && setReady(true), STORE_WAIT_MS);
    void loadStorePrices().then((p) => {
      if (Object.keys(p).length) memo = p;
      if (alive) {
        setPrices(p);
        setReady(true);
      }
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  return { prices, ready };
}
