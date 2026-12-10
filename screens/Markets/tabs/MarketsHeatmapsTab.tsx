import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import i18n from '../../../lib/i18n';
import { appLocale } from '../../../lib/i18n/locale';
import { IS_RTL_UI } from '../../../lib/i18n/direction';
import React, { useMemo, useState } from 'react';
import { Modal, StyleSheet } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DayNavBlurButton, DAY_NAV_BUTTON_SIZE, headerExitButtonFill } from '../../../components/ui/DayNavBlurButton';
import { View, Text, TouchableOpacity } from 'react-native';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import UICard from '../../../components/ui/UICard';
import FearAndGreedMiniCard from '../../../components/News/FearAndGreedMiniCard';
import {
  getTradingViewHeatmapHTML,
  type HeatmapKind,
} from '../embeds/tradingViewEmbeds';
import { LiveTradingView } from '../components/LiveTradingView';
import { LiveHeatmap } from '../components/LiveHeatmap';
import { HeatmapSymbolSheet } from '../components/HeatmapSymbolSheet';
import { useLiveHeatmap, type HeatmapRow } from '../../../services/markets/liveHeatmap';
import { ScrollView, useWindowDimensions } from 'react-native';
import { MARKETS_LAYOUT, MARKETS_TYPE, UI_CARD_RADIUS } from '../marketsLayout';
import { HapticFeedback } from '../../../utils/hapticFeedback';

const HEATMAP_TABS: { id: HeatmapKind; label: string }[] = [
  { id: 'sp500', label: 'S&P 500' },
  { id: 'nasdaq', label: i18n.t('auto.screens__Markets__tabs__MarketsHeatmapsTab.s1') },
  { id: 'crypto', label: i18n.t('auto.screens__Markets__tabs__MarketsHeatmapsTab.s2') },
];

function HeatmapTabToggle({
  value,
  onChange,
  compact = false,
}: {
  value: HeatmapKind;
  onChange: (tab: HeatmapKind) => void;
  /** inside a row (full screen): no own padding, so it sits level with the button beside it */
  compact?: boolean;
}) {
  const tokens = useDesignTokens();
  const pad = MARKETS_LAYOUT.screenPaddingHorizontal;
  // סרגל הטאבים האחיד — רקע מחליק כמו בדף המסלול
  return (
    <SegmentedTabs
      options={HEATMAP_TABS}
      value={value}
      onChange={onChange}
      style={compact ? null : { paddingHorizontal: pad, paddingBottom: tokens.spacing.md }}
      accessibilityLabelFor={(tab) => i18n.t('auto.screens__Markets__tabs__MarketsHeatmapsTab.s3', { v0: tab.label })}
    />
  );
}

export function MarketsHeatmapsTab() {
  const tokens = useDesignTokens();
  const [heatmapType, setHeatmapType] = useState<HeatmapKind>('sp500');

  const heatmapHtml = useMemo(() => getTradingViewHeatmapHTML(heatmapType), [heatmapType]);
  const [fullScreen, setFullScreen] = useState(false);
  // ready before the open, so the map starts loading with the animation
  const fullHtml = useMemo(() => getTradingViewHeatmapHTML(heatmapType, { pinchZoom: true }), [heatmapType]);
  // open / close: a short fade + a slight grow from the map (no native full-screen fade — it flashed black)
  const fsP = useSharedValue(0);
  const openFull = () => {
    setFullScreen(true);
    fsP.value = 0;
    fsP.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
  };
  const closeFull = () => {
    fsP.value = withTiming(0, { duration: 200, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(setFullScreen)(false);
    });
  };
  const fsStyle = useAnimatedStyle(() => ({
    opacity: fsP.value,
    transform: [{ scale: 0.96 + 0.04 * fsP.value }],
  }));
  const fsFade = useAnimatedStyle(() => ({ opacity: fsP.value }));
  // the bar slides in (no opacity on the glass)
  const fsBarStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -12 * (1 - fsP.value) }] }));
  const insets = useSafeAreaInsets();
  // S&P: our own map from live UW quotes (the free widget lags); Nasdaq / crypto stay on TradingView
  const ownMap = heatmapType === 'sp500';
  const snapshot = useLiveHeatmap(ownMap);
  const [picked, setPicked] = useState<HeatmapRow | null>(null);
  const onTile = (r: HeatmapRow) => {
    void HapticFeedback.selection();
    setPicked(r);
  };
  const win = useWindowDimensions();
  const [fsBox, setFsBox] = useState<{ w: number; h: number } | null>(null);

  const hp = MARKETS_LAYOUT.screenPaddingHorizontal;

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {/* the market's mood — centred between the page title and the map's tabs (measured: ~33 above, so 32 below) */}
      <View style={{ paddingHorizontal: hp, marginBottom: 32 }}>
        <FearAndGreedMiniCard />
      </View>

      {/* the map's own tabs, right above it */}
      <HeatmapTabToggle value={heatmapType} onChange={setHeatmapType} />

      <View style={{ flex: 1, minHeight: 0, paddingHorizontal: hp }}>
        <UICard
          variant="soft"
          padding="none"
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: UI_CARD_RADIUS,
            backgroundColor: tokens.colors.background.cardSolid,
          }}
          contentContainerStyle={{ flex: 1, minHeight: 0 }}
        >
          <View style={{ flex: 1, borderRadius: UI_CARD_RADIUS, overflow: 'hidden', minHeight: 0 }}>
            {ownMap ? (
              <LiveHeatmap snapshot={snapshot} onPressTicker={onTile} />
            ) : (
              // live: a fresh copy cross-fades in every minute (the widget itself loads a snapshot)
              <LiveTradingView html={heatmapHtml} baseKey={`heatmap-${heatmapType}`} />
            )}
            {/* open the map full screen — there it can be pinch-zoomed and explored */}
            {/* bottom corner at the reading end — clear of the sector titles along the top */}
            <View style={{ position: 'absolute', bottom: 10, [IS_RTL_UI ? 'left' : 'right']: 10 }}>
              <DayNavBlurButton
                onPress={() => {
                  void HapticFeedback.impactLight();
                  openFull();
                }}
                size={36}
                glass={false}
                style={{ backgroundColor: headerExitButtonFill(tokens.colors.background.cardSolid) }}
                accessibilityLabel={i18n.t('auto.screens__Markets__tabs__MarketsHeatmapsTab.fullscreen')}
              >
                <Ionicons name="expand-outline" size={18} color={tokens.colors.text.primary} />
              </DayNavBlurButton>
            </View>
          </View>
        </UICard>
        {ownMap && snapshot ? (
          <Text style={{ marginTop: 8, fontSize: 12, color: tokens.colors.text.tertiary, textAlign: 'center', fontVariant: ['tabular-nums'] }}>
            {i18n.t('auto.screens__Markets__components__LiveHeatmap.asOf', {
              v0: new Date(snapshot.asOf).toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit', hour12: false }),
            })}
          </Text>
        ) : null}
      </View>

      <Modal
        visible={fullScreen}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={closeFull}
      >
        {/* only the backdrop and the map fade — the top bar stays fully opaque so its glass renders */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tokens.colors.background.primary }, fsFade]} />
        <View style={{ flex: 1, paddingTop: insets.top + 6 }}>
          <Animated.View style={[styles.fsBar, { paddingHorizontal: hp }, fsBarStyle]}>
            <DayNavBlurButton
              onPress={closeFull}
              size={DAY_NAV_BUTTON_SIZE}
              glass={false}
              style={{ backgroundColor: headerExitButtonFill(tokens.colors.background.cardSolid) }}
              accessibilityLabel={i18n.t('auto.screens__Markets__tabs__MarketsHeatmapsTab.close')}
            >
              <Ionicons name="contract-outline" size={20} color={tokens.colors.text.primary} />
            </DayNavBlurButton>
            <View style={{ flex: 1 }}>
              <HeatmapTabToggle value={heatmapType} onChange={setHeatmapType} compact />
            </View>
          </Animated.View>
          <Animated.View
            style={[{ flex: 1, marginBottom: insets.bottom }, fsStyle]}
            onLayout={(e) => setFsBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          >
            {fullScreen && ownMap ? (
              // pinch to zoom (up to ×6) — the smaller tiles get their labels as they grow
              <ScrollView
                maximumZoomScale={6}
                minimumZoomScale={1}
                bouncesZoom
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
                centerContent
              >
                <LiveHeatmap
                  snapshot={snapshot}
                  onPressTicker={onTile}
                  dense
                  size={{ w: fsBox?.w ?? win.width, h: fsBox?.h ?? win.height * 0.8 }}
                />
              </ScrollView>
            ) : fullScreen ? (
              <LiveTradingView html={fullHtml} baseKey={`heatmap-full-${heatmapType}`} />
            ) : null}
          </Animated.View>
        </View>
        {fullScreen ? <HeatmapSymbolSheet row={picked} onClose={() => setPicked(null)} useModal={false} /> : null}
      </Modal>
      {!fullScreen ? <HeatmapSymbolSheet row={picked} onClose={() => setPicked(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fsBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
});
