/** Tap on a heatmap tile: the symbol's chart (TradingView) with its live move today. */
import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import BottomSheet from '../../../components/ui/BottomSheet/BottomSheet';
import { ChatSheetTopoHeader } from '../../../components/chat/ChatBottomSheet';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { UI_DIR } from '../../../lib/i18n/direction';
import type { HeatmapRow } from '../../../services/markets/liveHeatmap';
import { getTradingViewSymbolChartHTML } from '../embeds/tradingViewEmbeds';
import { MarketsTradingView } from './MarketsTradingView';
import { heatColor } from './heatmapLayout';
import { sectorLabel } from './LiveHeatmap';

export function HeatmapSymbolSheet({
  row,
  onClose,
  useModal = true,
}: {
  row: HeatmapRow | null;
  onClose: () => void;
  useModal?: boolean;
}) {
  const tokens = useDesignTokens();
  const html = useMemo(() => (row ? getTradingViewSymbolChartHTML(row.t) : ''), [row]);
  const up = (row?.c ?? 0) >= 0;
  return (
    <BottomSheet
      isOpen={!!row}
      onClose={onClose}
      snapPoints={[0.66]}
      edgeToEdge
      showHandle
      enablePanDownToClose
      useModal={useModal}
      showBrandBackground={false}
      backgroundColor={tokens.colors.background.primary}
      topCornerRadius={tokens.borderRadius.xl}
      contentPaddingBottom={0}
    >
      {row ? (
        <View style={{ flex: 1, paddingHorizontal: 16, direction: UI_DIR }}>
          <ChatSheetTopoHeader title={row.t} onClose={onClose} />
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 4, marginBottom: 12 }}>
            <Text style={{ color: tokens.colors.text.primary, fontSize: 24, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
              ${row.p.toFixed(2)}
            </Text>
            <Text style={{ color: up ? heatColor(3) : heatColor(-3), fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
              {`${up ? '+' : ''}${row.c.toFixed(2)}%`}
            </Text>
            <Text style={{ color: tokens.colors.text.secondary, fontSize: 14 }}>{sectorLabel(row.s)}</Text>
          </View>
          <View style={{ flex: 1, borderRadius: 14, overflow: 'hidden', marginBottom: 24 }}>
            <MarketsTradingView html={html} instanceKey={`hm-sym-${row.t}`} flexFill />
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}
