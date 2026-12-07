/**
 * תאריכים ושעות — מקור אחד (פריט 35). ברירת המחדל: שעון ישראל.
 * שעון ניו יורק (ET) רק בפונקציות שמסומנות Et — ומציינים «ET» בטקסט.
 */
import { appLocale } from '../../lib/i18n/locale';

const IL = 'Asia/Jerusalem';
const NY = 'America/New_York';

type DateInput = Date | string | number | null | undefined;

function toDate(d: DateInput): Date | null {
  if (d == null || d === '') return null;
  const x = d instanceof Date ? d : new Date(d);
  return Number.isNaN(x.getTime()) ? null : x;
}

function fmt(d: DateInput, tz: string, opts: Intl.DateTimeFormatOptions, locale: string = appLocale()): string {
  const x = toDate(d);
  if (!x) return '—';
  return new Intl.DateTimeFormat(locale, { timeZone: tz, ...opts }).format(x);
}

/** 16:30 */
export const formatTime = (d: DateInput) => fmt(d, IL, { hour: '2-digit', minute: '2-digit', hour12: false });
/** 26.11.2026 */
export const formatDate = (d: DateInput) => fmt(d, IL, { day: '2-digit', month: '2-digit', year: 'numeric' });
/** 26 בנוב׳ */
export const formatDateShort = (d: DateInput) => fmt(d, IL, { day: 'numeric', month: 'short' });
/** 26.11.2026, 16:30 */
export const formatDateTime = (d: DateInput) =>
  fmt(d, IL, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
/** יום חמישי, 26 בנובמבר */
export const formatDayLong = (d: DateInput) => fmt(d, IL, { weekday: 'long', day: 'numeric', month: 'long' });

/** 09:30 ET — רק כשמציינים במפורש שעון ניו יורק */
export const formatTimeEt = (d: DateInput) => `${fmt(d, NY, { hour: '2-digit', minute: '2-digit', hour12: false }, 'en-US')} ET`;

/** «לפני 5 דק׳» / «לפני 3 שע׳» / «אתמול» / תאריך */
export function formatRelative(d: DateInput, now: number = Date.now()): string {
  const x = toDate(d);
  if (!x) return '—';
  const diff = Math.round((now - x.getTime()) / 1000);
  if (diff < 60) return 'עכשיו';
  if (diff < 3600) return `לפני ${Math.floor(diff / 60)} דק׳`;
  if (diff < 86400) return `לפני ${Math.floor(diff / 3600)} שע׳`;
  if (diff < 172800) return 'אתמול';
  return formatDateShort(x);
}

/** משך בשניות → 4:05 (נגן / וידאו / הקלטה). לא תקין / שלילי → 0:00 */
export function formatClock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Chart scrub label: «03.12.2026» for a daily point, «03.12.2026 15:32» (local time) for an intraday one.
 * Intraday points carry a full ISO timestamp — reversing it on «-» gave «03T20:32:00.000Z.12.2026».
 */
export function formatChartPointDate(date: string): string {
  if (!date) return '';
  if (/T\d{2}:\d{2}/.test(date)) {
    const d = new Date(date);
    if (!Number.isNaN(d.getTime())) {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
  }
  return date.slice(0, 10).split('-').reverse().join('.');
}
