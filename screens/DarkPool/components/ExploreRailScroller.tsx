/**
 * Horizontal rail for Explore: bleeds to the far (left) screen edge, but stops at the content line on the
 * reading (right) edge — cards that scroll past it are cut there instead of flying to the screen edge.
 */
import React from 'react';
import { StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { RtlHorizontalScroll } from '../../../components/ui/RtlHorizontalScroll';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { IS_RTL_UI } from '../../../lib/i18n/direction';

export function ExploreRailScroller({
  children,
  contentContainerStyle,
  ...rest
}: ScrollViewProps & { contentContainerStyle?: StyleProp<ViewStyle> }) {
  const tokens = useDesignTokens();
  const pad = tokens.layout.screenPadding;
  return (
    <View style={[styles.clip, IS_RTL_UI ? { marginLeft: -pad } : { marginRight: -pad }]}>
      <RtlHorizontalScroll
        {...rest}
        horizontal
        contentContainerStyle={[contentContainerStyle, IS_RTL_UI ? { paddingLeft: pad } : { paddingRight: pad }]}
      >
        {children}
      </RtlHorizontalScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  // Physical left/right (the section around runs rtl, which would flip the bleed margin)
  clip: { overflow: 'hidden', direction: 'ltr' },
});
