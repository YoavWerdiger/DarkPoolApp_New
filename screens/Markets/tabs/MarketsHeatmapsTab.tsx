import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import i18n from '../../../lib/i18n';
import React, { useMemo, useState } from 'react';
import { Modal } from 'react-native';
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
import { MarketsTradingView } from '../components/MarketsTradingView';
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
}: {
  value: HeatmapKind;
  onChange: (tab: HeatmapKind) => void;
}) {
  const tokens = useDesignTokens();
  const pad = MARKETS_LAYOUT.screenPaddingHorizontal;
  // סרגל הטאבים האחיד — רקע מחליק כמו בדף המסלול
  return (
    <SegmentedTabs
      options={HEATMAP_TABS}
      value={value}
      onChange={onChange}
      style={{ paddingHorizontal: pad, paddingBottom: tokens.spacing.md }}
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
  const insets = useSafeAreaInsets();

  const hp = MARKETS_LAYOUT.screenPaddingHorizontal;

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={{ paddingHorizontal: hp, marginBottom: tokens.spacing.md }}>
        <FearAndGreedMiniCard />
      </View>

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
            <MarketsTradingView
              html={heatmapHtml}
              instanceKey={`heatmap-${heatmapType}`}
              flexFill
            />
            {/* open the map full screen — there it can be pinch-zoomed and explored */}
            <View style={{ position: 'absolute', top: 10, right: 10 }}>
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
      </View>

      <Modal
        visible={fullScreen}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={closeFull}
      >
        <Animated.View style={[{ flex: 1, backgroundColor: tokens.colors.background.primary, paddingTop: insets.top + 6 }, fsStyle]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: hp, gap: 10, marginBottom: 10 }}>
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
              <HeatmapTabToggle value={heatmapType} onChange={setHeatmapType} />
            </View>
          </View>
          <View style={{ flex: 1, paddingBottom: insets.bottom }}>
            {fullScreen ? (
              <MarketsTradingView html={fullHtml} instanceKey={`heatmap-full-${heatmapType}`} flexFill />
            ) : null}
          </View>
        </Animated.View>
      </Modal>
    </View>
  );
}
