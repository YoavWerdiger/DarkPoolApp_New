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

/** The button's background: transparent under glass, else the given colour */
export function glassBg(color: ColorValue): ColorValue {
  return LiquidGlassView ? 'transparent' : color;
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
