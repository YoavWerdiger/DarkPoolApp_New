import i18n from '../../../lib/i18n';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { blackAlpha, whiteAlpha } from '../../../components/ui/designTokensStatic';

export type MarketsTokens = ReturnType<typeof useDesignTokens>;

export type HeatmapKind = 'sp500' | 'crypto' | 'nasdaq';

const hexToRgba = (hex: string, alpha: number) => {
  const normalized = (hex || '').trim();
  const match = /^#?([0-9a-f]{6})$/i.exec(normalized);
  if (!match) return `rgba(41, 98, 255, ${alpha})`;
  const intVal = parseInt(match[1], 16);
  const r = (intVal >> 16) & 255;
  const g = (intVal >> 8) & 255;
  const b = intVal & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

/**
 * תבנית HTML אחידה לווידג'טים של TradingView.
 *
 * הזרקה ידנית של תג <script> חיוניות ב-iOS WKWebView: סקריפטי ה-embed
 * החיצוניים של TradingView קוראים את ה-config מתוך textContent של ה-script
 * שהם מצורפים אליו. כשמשתמשים ב-<script src async> עם תוכן inline ישירות
 * ב-HTML הראשוני, document.currentScript עלול להיות null ב-WebKit וה-config
 * לא נטען — וכתוצאה מכך הווידג'ט לא מאותחל. הזרקה דרך appendChild מבטיחה
 * שגם ב-iOS, גם ב-Android וגם בדפדפנים רגילים ה-script ייטען עם ה-config.
 */
export const tvWidgetHtml = (
  widgetSrc: string,
  config: Record<string, unknown>,
  clipBottom: number = 0
) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    html, body {
      margin: 0;
      padding: 0;
      height: 100%;
      width: 100%;
      background-color: transparent;
      overflow: hidden;
      -webkit-overflow-scrolling: touch;
    }
    .tradingview-widget-container {
      height: 100%;
      width: 100%;
      display: flex;
      flex-direction: column;
    }
    .tradingview-widget-container__widget {
      flex: 1;
      min-height: 0;
      overflow: hidden;
      position: relative;
    }
    .tradingview-widget-container__widget iframe,
    .tradingview-widget-container__widget > div {
      width: 100% !important;
      height: ${clipBottom > 0 ? `calc(100% + ${clipBottom}px)` : '100%'} !important;
      border: none !important;
    }
    .tradingview-widget-copyright {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      overflow: hidden !important;
      flex-shrink: 0;
    }
  </style>
</head>
<body>
  <div class="tradingview-widget-container">
    <div class="tradingview-widget-container__widget"></div>
    <script type="application/json" id="tv-config">${JSON.stringify(config).replace(/</g, '\\u003c')}</script>
    <script>
      (function () {
        try {
          var cfg = document.getElementById('tv-config').textContent;
          var s = document.createElement('script');
          s.type = 'text/javascript';
          s.src = ${JSON.stringify(widgetSrc)};
          s.async = true;
          s.text = cfg;
          var container = document.querySelector('.tradingview-widget-container');
          container.appendChild(s);
        } catch (err) {
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage('tv-init-error: ' + (err && err.message ? err.message : err));
          }
        }
      })();
    </script>
</body>
</html>
`;

/**
 * Ticker Tape — רצועת סמלים נעה דקה ומינימלית בראש דף השווקים.
 * גובה מומלץ: ~44px במצב compact.
 */
export function getTradingViewTickerTapeHTML(tokens: MarketsTokens) {
  const config = {
    symbols: [
      { proName: 'FOREXCOM:SPXUSD', title: 'S&P 500' },
      { proName: 'FOREXCOM:NSXUSD', title: 'Nasdaq 100' },
      { proName: 'FOREXCOM:DJI', title: 'Dow Jones' },
      { proName: 'CAPITALCOM:RTY', title: 'Russell 2000' },
      { proName: 'CBOE:VIX', title: 'VIX' },
      { proName: 'BINANCE:BTCUSDT', title: 'Bitcoin' },
      { proName: 'BINANCE:ETHUSDT', title: 'Ethereum' },
      { proName: 'OANDA:XAUUSD', title: 'Gold' },
      { proName: 'TVC:SILVER', title: 'Silver' },
      { proName: 'MATBAROFEX:WTI1!', title: 'WTI Oil' },
      { proName: 'OANDA:EURUSD', title: 'EUR/USD' },
      { proName: 'OANDA:USDJPY', title: 'USD/JPY' },
      { proName: 'TVC:US10Y', title: 'US 10Y' },
      { proName: 'TVC:DXY', title: 'DXY' },
    ],
    showSymbolLogo: true,
    isTransparent: true,
    displayMode: 'compact',
    colorTheme: 'dark',
    locale: 'he_IL',
  };

  return tvWidgetHtml(
    'https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js',
    config,
    32
  );
}

export function getTradingViewMarketOverviewHTML(tokens: MarketsTokens) {
  const growing = tokens.colors.primary.main;
  const falling = tokens.colors.danger?.main || tokens.colors.text.danger;

  const config = {
    colorTheme: 'dark',
    dateRange: '3M',
    locale: 'he_IL',
    largeChartUrl: '',
    isTransparent: true,
    showFloatingTooltip: false,
    plotLineColorGrowing: hexToRgba(growing, 1),
    plotLineColorFalling: hexToRgba(falling, 1),
    gridLineColor: 'rgba(240, 243, 250, 0)',
    scaleFontColor: tokens.colors.text.secondary,
    belowLineFillColorGrowing: hexToRgba(growing, 0.12),
    belowLineFillColorFalling: hexToRgba(falling, 0.12),
    belowLineFillColorGrowingBottom: hexToRgba(growing, 0),
    belowLineFillColorFallingBottom: hexToRgba(falling, 0),
    symbolActiveColor: hexToRgba(growing, 0.12),
    tabs: [
      {
        title: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s1'),
        symbols: [
          { s: 'FOREXCOM:SPXUSD', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s2') },
          { s: 'FOREXCOM:NSXUSD', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s3') },
          { s: 'FOREXCOM:DJI', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s4') },
          {
            s: 'CAPITALCOM:RTY',
            d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s5'),
            logoid: 'indices/russell-2000',
            'currency-logoid': 'country/US',
          },
          { s: 'AMEX:SPY', d: 'SPY ETF (S&P 500)' },
        ],
        originalTitle: 'Bonds',
      },
      {
        title: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s6'),
        symbols: [
          { s: 'CME_MINI:ES1!', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s7') },
          { s: 'CME_MINI:NQ1!', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s8') },
          { s: 'CBOT_MINI:YM1!', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s9') },
          { s: 'CME_MINI:RTY1!', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s10') },
        ],
      },
      {
        title: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s11'),
        symbols: [
          { s: 'BINANCE:BTCUSDT', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s12'), 'base-currency-logoid': 'crypto/XTVCBTC', 'currency-logoid': 'crypto/XTVCUSDT' },
          { s: 'BINANCE:ETHUSDT', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s13'), 'base-currency-logoid': 'crypto/XTVCETH', 'currency-logoid': 'crypto/XTVCUSDT' },
          { s: 'BINANCE:XRPUSDT', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s14'), 'base-currency-logoid': 'crypto/XTVCXRP', 'currency-logoid': 'crypto/XTVCUSDT' },
          { s: 'BINANCE:SOLUSDT', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s15'), 'base-currency-logoid': 'crypto/XTVCSOL', 'currency-logoid': 'crypto/XTVCUSDT' },
          { s: 'VANTAGE:BTCETH', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s16'), 'base-currency-logoid': 'crypto/XTVCBTC', 'currency-logoid': 'crypto/XTVCETH' },
        ],
      },
      {
        title: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s17'),
        symbols: [
          { s: 'OANDA:XAUUSD', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s18'), logoid: 'metal/gold', 'currency-logoid': 'country/US' },
          { s: 'TVC:SILVER', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s19'), logoid: 'metal/silver', 'currency-logoid': 'country/US' },
          { s: 'MATBAROFEX:WTI1!', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s20') },
          { s: 'SKILLING:NATGAS', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s21'), logoid: 'natural-gas', 'currency-logoid': 'country/US' },
        ],
      },
      {
        title: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s22'),
        symbols: [
          { s: 'OANDA:EURUSD', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s23'), 'base-currency-logoid': 'country/EU', 'currency-logoid': 'country/US' },
          { s: 'OANDA:USDJPY', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s24'), 'base-currency-logoid': 'country/US', 'currency-logoid': 'country/JP' },
          { s: 'OANDA:GBPUSD', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s25'), 'base-currency-logoid': 'country/GB', 'currency-logoid': 'country/US' },
          { s: 'OANDA:AUDUSD', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s26'), 'base-currency-logoid': 'country/AU', 'currency-logoid': 'country/US' },
          { s: 'OANDA:USDCAD', d: i18n.t('auto.screens__Markets__embeds__tradingViewEmbeds.s27'), 'base-currency-logoid': 'country/US', 'currency-logoid': 'country/CA' },
        ],
      },
    ],
    support_host: 'https://www.tradingview.com',
    backgroundColor: tokens.colors.background.secondary,
    width: '100%',
    height: '100%',
    showSymbolLogo: true,
    showChart: true,
  };

  return tvWidgetHtml(
    'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js',
    config,
    0
  );
}

/**
 * Hot Lists — מציג Top Gainers / Top Losers / Most Active באותו הווידג'ט,
 * בטאבים פנימיים. מתאים לכרטיס "מי זז בשוק" מתחת למדדים והחוזים.
 */
export function getTradingViewHotListsHTML(tokens: MarketsTokens) {
  const config = {
    colorTheme: 'dark',
    dateRange: '1D',
    exchange: 'US',
    showChart: true,
    locale: 'he_IL',
    largeChartUrl: '',
    isTransparent: true,
    showSymbolLogo: true,
    showFloatingTooltip: false,
    width: '100%',
    height: '100%',
    plotLineColorGrowing: hexToRgba(tokens.colors.primary.main, 1),
    plotLineColorFalling: hexToRgba(tokens.colors.danger?.main || tokens.colors.text.danger, 1),
    gridLineColor: 'rgba(240, 243, 250, 0)',
    scaleFontColor: tokens.colors.text.secondary,
    belowLineFillColorGrowing: hexToRgba(tokens.colors.primary.main, 0.12),
    belowLineFillColorFalling: hexToRgba(tokens.colors.danger?.main || tokens.colors.text.danger, 0.12),
    belowLineFillColorGrowingBottom: hexToRgba(tokens.colors.primary.main, 0),
    belowLineFillColorFallingBottom: hexToRgba(tokens.colors.danger?.main || tokens.colors.text.danger, 0),
    symbolActiveColor: hexToRgba(tokens.colors.primary.main, 0.12),
  };

  return tvWidgetHtml(
    'https://s3.tradingview.com/external-embedding/embed-widget-hotlists.js',
    config,
    0
  );
}

/**
 * US session right now (New York time) — the stock heatmap colours by the move that's live: pre-market before the
 * open, the day's change in the session, after-hours after the close («change» alone ignores extended hours, so
 * before the open it still showed yesterday).
 */
export function usStockHeatmapColorField(now: Date = new Date()): 'premarket_change' | 'change' | 'postmarket_change' {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const wd = get('weekday');
    if (wd === 'Sat' || wd === 'Sun') return 'change';
    const mins = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
    if (mins >= 4 * 60 && mins < 9 * 60 + 30) return 'premarket_change';
    if (mins >= 16 * 60 && mins < 20 * 60) return 'postmarket_change';
    return 'change';
  } catch {
    return 'change';
  }
}

export function getTradingViewHeatmapHTML(type: HeatmapKind, opts: { pinchZoom?: boolean } = {}) {
  let widgetSrc = '';
  let config: Record<string, unknown> = {};

  if (type === 'crypto') {
    widgetSrc = 'https://s3.tradingview.com/external-embedding/embed-widget-crypto-coins-heatmap.js';
    config = {
      dataSource: 'Crypto',
      blockSize: 'market_cap_calc',
      blockColor: '24h_close_change|5',
      locale: 'he_IL',
      symbolUrl: '',
      colorTheme: 'dark',
      hasTopBar: false,
      isDataSetEnabled: false,
      isZoomEnabled: true,
      hasSymbolTooltip: true,
      isMonoSize: false,
      width: '100%',
      height: '100%',
    };
  } else if (type === 'nasdaq') {
    widgetSrc = 'https://s3.tradingview.com/external-embedding/embed-widget-stock-heatmap.js';
    config = {
      dataSource: 'NASDAQCOMPOSITE',
      blockSize: 'market_cap_basic',
      blockColor: usStockHeatmapColorField(),
      grouping: 'sector',
      locale: 'he_IL',
      symbolUrl: '',
      colorTheme: 'dark',
      exchanges: [],
      hasTopBar: false,
      isDataSetEnabled: false,
      isZoomEnabled: true,
      hasSymbolTooltip: true,
      isMonoSize: false,
      width: '100%',
      height: '100%',
    };
  } else {
    widgetSrc = 'https://s3.tradingview.com/external-embedding/embed-widget-stock-heatmap.js';
    config = {
      dataSource: 'SPX500',
      blockSize: 'market_cap_basic',
      blockColor: usStockHeatmapColorField(),
      grouping: 'sector',
      locale: 'he_IL',
      symbolUrl: '',
      colorTheme: 'dark',
      exchanges: [],
      hasTopBar: false,
      isDataSetEnabled: false,
      isZoomEnabled: true,
      hasSymbolTooltip: true,
      isMonoSize: false,
      width: '100%',
      height: '100%',
    };
  }

  const html = tvWidgetHtml(widgetSrc, config, 48);
  // full screen: free pinch zoom (the in-page map keeps zoom locked so it doesn't fight the page scroll)
  return opts.pinchZoom
    ? html.replace(
        'maximum-scale=1.0, user-scalable=no',
        'minimum-scale=1.0, maximum-scale=5.0, user-scalable=yes',
      )
    : html;
}

/**
 * Advanced Chart לסימבול בודד — רשימת מעקב / פירוט מניה.
 */
export function getTradingViewSymbolChartHTML(symbol: string, opts: { light?: boolean } = {}) {
  const clean = (symbol || '').replace(/\.US$/i, '').trim().toUpperCase();
  const config = {
    autosize: true,
    symbol: clean,
    interval: 'D',
    timezone: 'Asia/Jerusalem',
    theme: opts.light ? 'light' : 'dark',
    style: '1',
    locale: 'he_IL',
    backgroundColor: 'rgba(10, 14, 10, 0)',
    gridColor: opts.light ? 'rgba(0, 0, 0, 0.06)' : whiteAlpha(0.06),
    enable_publishing: false,
    hide_top_toolbar: true,
    hide_side_toolbar: true,
    hide_legend: true,
    save_image: false,
    calendar: false,
    hide_volume: false,
    withdateranges: false,
    allow_symbol_change: false,
    support_host: 'https://www.tradingview.com',
    width: '100%',
    height: '100%',
  };

  return tvWidgetHtml(
    'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js',
    config,
    0
  );
}

/**
 * Advanced Chart for a specific symbol — used in Trade Detail.
 * interval is auto-calculated from trade duration.
 */
export function getTradingViewTradeChartHTML(symbol: string, entryDate: string, exitDate: string) {
  const entryMs = new Date(entryDate).getTime();
  const exitMs = new Date(exitDate).getTime();
  const durationMs = Math.max(exitMs - entryMs, 0);
  const durationDays = durationMs / 86400000;

  let interval: string;
  if (durationDays < 0.5) {
    interval = '5';
  } else if (durationDays < 2) {
    interval = '15';
  } else if (durationDays < 14) {
    interval = '60';
  } else if (durationDays < 90) {
    interval = 'D';
  } else {
    interval = 'W';
  }

  const config = {
    autosize: true,
    symbol,
    interval,
    timezone: 'America/New_York',
    theme: 'dark',
    style: '1',
    locale: 'en',
    backgroundColor: 'rgba(10, 14, 10, 0)',
    gridColor: whiteAlpha(0.05),
    enable_publishing: false,
    hide_top_toolbar: true,
    hide_legend: false,
    save_image: false,
    calendar: false,
    hide_volume: false,
    support_host: 'https://www.tradingview.com',
    width: '100%',
    height: '100%',
  };

  return tvWidgetHtml(
    'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js',
    config,
    0
  );
}

/**
 * גרף לשיט פירוט דוח רווח — טיים־פריים נמוך סביב הדיווח, כולל מסחר מורחב (pre/after),
 * כדי לראות את התנודה בגלל הדוח. ככל שהדוח ישן יותר — טיים־פריים גבוה יותר.
 */
export function getTradingViewEarningsChartHTML(
  symbol: string,
  reportDate: string | null | undefined,
  isDarkMode: boolean,
) {
  const clean = (symbol || '').replace(/\.US$/i, '').trim().toUpperCase();
  const reportMs = reportDate ? new Date(`${reportDate.slice(0, 10)}T12:00:00Z`).getTime() : NaN;
  const daysAgo = Number.isFinite(reportMs) ? (Date.now() - reportMs) / 86400000 : 0;
  let interval = '5';
  let range = '5D';
  if (daysAgo > 4) {
    interval = '15';
    range = '1M';
  }
  if (daysAgo > 21) {
    interval = '60';
    range = '3M';
  }
  const config = {
    autosize: true,
    symbol: clean,
    interval,
    range,
    timezone: 'Asia/Jerusalem',
    theme: isDarkMode ? 'dark' : 'light',
    style: '1',
    locale: 'he_IL',
    backgroundColor: blackAlpha(0),
    gridColor: isDarkMode ? whiteAlpha(0.06) : blackAlpha(0.06),
    enable_publishing: false,
    hide_top_toolbar: true,
    hide_side_toolbar: true,
    hide_legend: true,
    save_image: false,
    calendar: false,
    hide_volume: false,
    withdateranges: false,
    allow_symbol_change: false,
    // מסחר מורחב — הדוחות מתפרסמים לפני הפתיחה / אחרי הסגירה
    enabled_features: ['pre_post_market_sessions'],
    overrides: { 'mainSeriesProperties.sessionId': 'extended' },
    support_host: 'https://www.tradingview.com',
    width: '100%',
    height: '100%',
  };
  return tvWidgetHtml(
    'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js',
    config,
    0
  );
}
