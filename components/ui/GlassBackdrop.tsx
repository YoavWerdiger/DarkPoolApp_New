/**
 * Liquid Glass backdrop for a one-off button / pill (iOS 26, build with the glass module).
 * Put it as the first child of the button and give the button `glassBg(color)` as its background:
 * on glass the background goes transparent and this layer draws the material; elsewhere it renders
 * nothing and the button keeps its colour.
 */
import React from 'react';
import { StyleSheet, type ColorValue } from 'react-native';
import { LiquidGlassView } from './liquidGlass';
import { useDesignTokens } from './useDesignTokens';
import { LIKE_PINK, PREMIUM_GOLD } from './designTokensStatic';
import { SoftUI } from './softUiPalette';

/** The theme by its canvas (works wherever design tokens do) */
export function useIsDarkCanvas(): boolean {
  const rgb = rgbOf(useDesignTokens().colors.background.primary as ColorValue);
  return rgb ? (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 < 0.5 : true;
}

/**
 * Gold-tinted glass for Premium marks (the «Premium» pills, the lock badge) — the same recipe as the green brand
 * glass: the colour at 60% on dark, 88% on light.
 */
export function useGlassGold(): string {
  return `${PREMIUM_GOLD}${useIsDarkCanvas() ? '99' : 'E0'}`;
}

/** Pink-tinted glass for a liked state (heart buttons) — the like colour, light enough that the pink heart still reads */
export function useGlassPink(): string {
  return `${LIKE_PINK}${useIsDarkCanvas() ? '59' : '4D'}`;
}

/** Brand-green glass (selected / primary actions) — the same recipe as the green + buttons: 60% dark, 88% light */
export function useGlassBrand(): string {
  return `${SoftUI.brand}${useIsDarkCanvas() ? '99' : 'E0'}`;
}

/** The theme's neutral glass tint */
export function useGlassNeutral(): string {
  return useIsDarkCanvas() ? GLASS_NEUTRAL_DARK : GLASS_NEUTRAL_LIGHT;
}

export const HAS_LIQUID_GLASS = !!LiquidGlassView;

/** How much of the element's own colour stays under the glass — the glass is tinted, not colourless */
export const GLASS_TINT_ALPHA = 0.55;

/** `color` at `alpha` — hex (#rgb / #rrggbb / #rrggbbaa) and rgb()/rgba(); anything else is returned as is */
export function withAlpha(color: ColorValue, alpha: number): ColorValue {
  if (typeof color !== 'string') return color;
  const c = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    const base = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${+(base * alpha).toFixed(3)})`;
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(c);
  if (rgb) {
    const base = rgb[4] != null ? Number(rgb[4]) : 1;
    return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${+(base * alpha).toFixed(3)})`;
  }
  return color;
}

/** Parse a hex / rgb() colour to [r, g, b] (0–255), or null */
function rgbOf(color: ColorValue): [number, number, number] | null {
  if (typeof color !== 'string') return null;
  const c = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(c);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/**
 * THE neutral glass — one per theme, used by every glass element that isn't the green brand action
 * (buttons, pills, tiles, bars, and over photos / video too). One shade, so the app has a single glass.
 *  - dark: iOS's elevated dark grey (#3A3A3C) at 85% — the same recipe as light (its card white at 85%), so the
 *    two themes are built alike: tint only, no solid layer under the glass
 *  - light: dense white — reads on the light canvas
 */
export const GLASS_NEUTRAL_DARK = 'rgba(58,58,60,0.85)';
export const GLASS_NEUTRAL_LIGHT = 'rgba(255,255,255,0.85)';

/**
 * The tint a glass element gets from its original colour:
 *  - a dark neutral surface (grey / black chrome in the dark theme) → its own grey lifted a little, so it
 *    reads against a dark canvas (a dark tint disappeared; a white frost was too bright);
 *  - anything else (light surfaces, brand colours) → that colour, partly see-through.
 */
export function glassTintFor(color: ColorValue): string {
  const rgb = rgbOf(color);
  if (rgb) {
    const [r, g, b] = rgb;
    const neutral = Math.max(r, g, b) - Math.min(r, g, b) < 24;
    // any neutral surface → the theme's one neutral glass (light surfaces live in the light theme, dark in the dark)
    if (neutral) {
      const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      return luma > 0.5 ? GLASS_NEUTRAL_LIGHT : GLASS_NEUTRAL_DARK;
    }
  }
  return withAlpha(color, GLASS_TINT_ALPHA) as string;
}

/**
 * The element's background under glass: its own colour, partly see-through, so the glass on top carries the
 * original colour (a card stays card-coloured, a button keeps its fill) — not a colourless pane.
 * Without the glass module: the colour as is.
 */
/** Over a photo / video: the theme's neutral glass, lighter (reads as glass on the picture, not a painted disc) */
export function useGlassOverMedia(): string {
  return useIsDarkCanvas() ? 'rgba(58,58,60,0.5)' : 'rgba(255,255,255,0.55)';
}
/** Fill under a glass button that sits on media — none with Liquid Glass (the glass is the surface) */
export function mediaGlassBg(fallback: ColorValue): ColorValue {
  return LiquidGlassView ? 'transparent' : fallback;
}

export function glassBg(color: ColorValue): ColorValue {
  return LiquidGlassView ? glassTintFor(color) : color;
}

export function GlassBackdrop({
  radius = 999,
  tint,
  clear = false,
  interactive = false,
}: {
  radius?: number;
  /** Inside a button: iOS's own press animation (the glass takes the touch; the button above it still gets the press) */
  interactive?: boolean;
  /** Tinted glass (e.g. a selected / liked state) */
  tint?: string;
  /** @deprecated kept for callers — over media now uses the same neutral glass as everywhere else */
  clear?: boolean;
}) {
  const dark = useIsDarkCanvas();
  if (!LiquidGlassView) return null;
  return (
    <LiquidGlassView
      pointerEvents={interactive ? 'auto' : 'none'}
      isInteractive={interactive}
      glassEffectStyle="regular"
      // no tint given = the theme's neutral glass (one glass for the whole app)
      tintColor={tint ?? (dark ? GLASS_NEUTRAL_DARK : GLASS_NEUTRAL_LIGHT)}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}
