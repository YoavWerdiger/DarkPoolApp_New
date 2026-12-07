/**
 * Liquid Glass backdrop for a one-off button / pill (iOS 26, build with the glass module).
 * Put it as the first child of the button and give the button `glassBg(color)` as its background:
 * on glass the background goes transparent and this layer draws the material; elsewhere it renders
 * nothing and the button keeps its colour.
 */
import React from 'react';
import { StyleSheet, type ColorValue } from 'react-native';
import { LiquidGlassView } from './liquidGlass';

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

/** Dark neutral surfaces are lifted this much toward white — still grey, just visible on a dark canvas */
const DARK_SURFACE_LIFT = 0.22;
const DARK_SURFACE_ALPHA = 0.7;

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
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const neutral = max - min < 24;
    const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    // a light neutral (white card / light grey) on a light page: denser, or it disappears into the canvas
    if (neutral && luma > 0.82) return withAlpha(color, 0.85) as string;
    if (neutral && luma < 0.35) {
      // the surface's own grey, lifted a little — a dark tint on a dark page disappeared, pure white was too bright
      const lift = (v: number) => Math.round(v + (255 - v) * DARK_SURFACE_LIFT);
      return `rgba(${lift(r)},${lift(g)},${lift(b)},${DARK_SURFACE_ALPHA})`;
    }
  }
  return withAlpha(color, GLASS_TINT_ALPHA) as string;
}

/**
 * The element's background under glass: its own colour, partly see-through, so the glass on top carries the
 * original colour (a card stays card-coloured, a button keeps its fill) — not a colourless pane.
 * Without the glass module: the colour as is.
 */
export function glassBg(color: ColorValue): ColorValue {
  return LiquidGlassView ? glassTintFor(color) : color;
}

export function GlassBackdrop({
  radius = 999,
  tint,
  clear = false,
}: {
  radius?: number;
  /** Tinted glass (e.g. a selected / liked state) */
  tint?: string;
  /** 'clear' glass — over photos / video */
  clear?: boolean;
}) {
  if (!LiquidGlassView) return null;
  return (
    <LiquidGlassView
      pointerEvents="none"
      glassEffectStyle={clear ? 'clear' : 'regular'}
      tintColor={tint}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}
