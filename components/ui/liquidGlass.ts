/**
 * Apple's Liquid Glass (iOS 26) for round buttons — the same material as the native tab bar.
 * `expo-glass-effect` is a native module: builds made before it was added don't have it, and importing it
 * there throws at load time. So it's required only when the native module is present and the OS supports
 * the effect; otherwise `LiquidGlassView` is null and callers keep their regular surface.
 */
import { Platform, type ViewProps } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type React from 'react';

type GlassProps = ViewProps & {
  glassEffectStyle?: 'clear' | 'regular' | 'none';
  isInteractive?: boolean;
  tintColor?: string;
};

/**
 * Master switch for the iOS Liquid Glass UI (rolled out component by component — see the plan in the
 * glass rollout). false → every component falls back to its regular look, Android is never affected.
 */
export const LIQUID_GLASS_ENABLED = true;

function load(): React.ComponentType<GlassProps> | null {
  if (Platform.OS !== 'ios' || !LIQUID_GLASS_ENABLED) return null;
  try {
    if (!requireOptionalNativeModule('ExpoGlassEffect')) return null;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const m = require('expo-glass-effect');
    if (!m.isGlassEffectAPIAvailable?.() || !m.isLiquidGlassAvailable?.()) return null;
    return m.GlassView as React.ComponentType<GlassProps>;
  } catch {
    return null;
  }
}

export const LiquidGlassView = load();
