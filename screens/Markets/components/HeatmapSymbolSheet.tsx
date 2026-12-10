/** Tap a heatmap stock → its sheet: logo, ticker and sector, today's price and move, and a themed daily chart. */
import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import BottomSheet from '../../../components/ui/BottomSheet/BottomSheet';
import { ChatSheetTopoHeader } from '../../../components/chat/ChatBottomSheet';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { useIsDarkCanvas } from '../../../components/ui/GlassBackdrop';
import { TickerLogo } from '../../../components/ui/TickerLogo';
import { SoftUI } from '../../../components/ui/softUiPalette';
import { UI_DIR } from '../../../lib/i18n/direction';
import i18n from '../../../lib/i18n';
import type { HeatmapRow } from '../../../services/markets/liveHeatmap';
import { getTradingViewSymbolChartHTML } from '../embeds/tradingViewEmbeds';
import { MarketsTradingView } from './MarketsTradingView';
import { sectorLabel } from './LiveHeatmap';

const CHART_H = 300;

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
  const dark = useIsDarkCanvas();
  const html = useMemo(() => (row ? getTradingViewSymbolChartHTML(row.t, { light: !dark }) : ''), [row, dark]);
  const up = (row?.c ?? 0) >= 0;
  const moveColor = up ? SoftUI.brand : SoftUI.negative;
  return (
    <BottomSheet
      isOpen={!!row}
      onClose={onClose}
      fitContent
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
        <View style={{ paddingHorizontal: 16, paddingBottom: 28, direction: UI_DIR }}>
          <ChatSheetTopoHeader title={row.t} onClose={onClose} />

          {/* identity + today's move */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, marginBottom: 16 }}>
            <TickerLogo symbol={row.t} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: tokens.colors.text.primary, fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'left' }}>
                ${row.p.toFixed(2)}
              </Text>
              <Text style={{ color: tokens.colors.text.secondary, fontSize: 13, marginTop: 2, textAlign: 'left' }}>
                {sectorLabel(row.s)} · {i18n.t('auto.screens__Markets__components__HeatmapSymbolSheet.today')}
              </Text>
            </View>
            <View style={{ paddingHorizontal: 10, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: `${moveColor}22` }}>
              <Text style={{ color: moveColor, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                {`${up ? '+' : ''}${row.c.toFixed(2)}%`}
              </Text>
            </View>
          </View>

          <View style={{ height: CHART_H, borderRadius: 16, overflow: 'hidden', backgroundColor: tokens.colors.background.cardSolid }}>
            <MarketsTradingView html={html} instanceKey={`hm-sym-${row.t}-${dark ? 'd' : 'l'}`} flexFill />
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}
