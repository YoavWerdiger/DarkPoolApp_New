/**
 * Horizontal rail for Explore: bleeds to the far (left) screen edge, but stops at the content line on the
 * reading (right) edge — cards that scroll past it fade out softly instead of flying to the screen edge.
 * The fade shows only once the rail has been scrolled (at rest the first card sits clean on the line).
 */
import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { RtlHorizontalScroll } from '../../../components/ui/RtlHorizontalScroll';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { IS_RTL_UI } from '../../../lib/i18n/direction';

const FADE_W = 24;

export function ExploreRailScroller({
  children,
  contentContainerStyle,
  ...rest
}: ScrollViewProps & { contentContainerStyle?: StyleProp<ViewStyle> }) {
  const tokens = useDesignTokens();
  const pad = tokens.layout.screenPadding;
  const size = useRef({ content: 0, layout: 0 });
  const [faded, setFaded] = useState(false);

  // RTL: the rail starts pinned to its right end; away from it → the right edge fades
  const update = useCallback((x: number) => {
    const { content, layout } = size.current;
    const maxX = Math.max(0, content - layout);
    const awayFromStart = IS_RTL_UI ? maxX - x > 4 : x > 4;
    setFaded((prev) => (prev === awayFromStart ? prev : awayFromStart));
  }, []);

  const canvas = String(tokens.colors.background.primary);
  return (
    <View style={[styles.clip, IS_RTL_UI ? { marginLeft: -pad } : { marginRight: -pad }]}>
      <RtlHorizontalScroll
        {...rest}
        horizontal
        scrollEventThrottle={16}
        onContentSizeChange={(w) => {
          size.current.content = w;
        }}
        onLayout={(e) => {
          size.current.layout = e.nativeEvent.layout.width;
        }}
        onScroll={(e) => update(e.nativeEvent.contentOffset.x)}
        contentContainerStyle={[contentContainerStyle, IS_RTL_UI ? { paddingLeft: pad } : { paddingRight: pad }]}
      >
        {children}
      </RtlHorizontalScroll>
      {faded ? (
        <LinearGradient
          pointerEvents="none"
          colors={IS_RTL_UI ? [`${canvas}00`, canvas] : [canvas, `${canvas}00`]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fade, IS_RTL_UI ? { right: 0 } : { left: 0 }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Physical left/right (the section around runs rtl, which would flip the bleed margin)
  clip: { overflow: 'hidden', direction: 'ltr' },
  fade: { position: 'absolute', top: 0, bottom: 0, width: FADE_W },
});
