import React, { useEffect } from "react";
import {
  StyleSheet,
  Dimensions,
  View,
  TouchableWithoutFeedback,
  ViewStyle,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  interpolate,
  Extrapolation,
  runOnJS,
} from "react-native-reanimated";
import {
  GestureHandlerRootView,
  PanGestureHandler,
  GestureHandlerStateChangeEvent,
} from "react-native-gesture-handler";
import { HapticFeedback } from "../../utils/hapticFeedback";
import { useDesignTokens } from "./DesignTokens";
import {
  SHEET_OPEN_TIMING,
  SHEET_CLOSE_TIMING,
} from "./BottomSheet/sheetMotion";
import { SheetSurfaceProvider } from "./BottomSheet/sheetSurface";
import { whiteAlpha } from '../../components/ui/designTokensStatic';

import { GLASS_SHEET_DARK } from './designTokensStatic';
const { height: SCREEN_HEIGHT } = Dimensions.get("window");

// כמה צריך לגרור כדי לסגור
const CLOSE_DISTANCE = SCREEN_HEIGHT / 5;

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  showHandle?: boolean;
  dragToClose?: boolean;
  backdropOpacity?: number;
  contentStyle?: ViewStyle;
  closeOnBackdropPress?: boolean;
  maxHeight?: string | number;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  visible,
  onClose,
  children,
  showHandle = true,
  dragToClose = true,
  backdropOpacity = 0.6,
  contentStyle,
  closeOnBackdropPress = true,
  maxHeight = "80%",
}) => {
  const tokens = useDesignTokens();
  const translateY = useSharedValue(SCREEN_HEIGHT);
  const isOpen = useSharedValue(false);

  // Calculate max height
  const getMaxHeight = () => {
    if (typeof maxHeight === "string" && maxHeight.includes("%")) {
      const percentage = parseFloat(maxHeight) / 100;
      return SCREEN_HEIGHT * percentage;
    }
    return typeof maxHeight === "number" ? maxHeight : SCREEN_HEIGHT * 0.8;
  };

  const maxHeightValue = getMaxHeight();

  useEffect(() => {
    if (visible) {
      void HapticFeedback.impactLight();
      openSheet();
    } else {
      closeSheet();
    }
  }, [visible]);

  const openSheet = () => {
    isOpen.value = true;
    translateY.value = withTiming(0, SHEET_OPEN_TIMING);
  };

  const closeSheet = () => {
    isOpen.value = false;
    translateY.value = withTiming(SCREEN_HEIGHT, SHEET_CLOSE_TIMING, () => {
      runOnJS(onClose)();
    });
  };

  // Drag gesture handler
  const onGestureEvent = (event: any) => {
    if (!dragToClose) return;

    const { translationY } = event.nativeEvent;

    // אם גוררים למטה — תזיז בפועל
    if (translationY > 0) {
      translateY.value = translationY;
    }
  };

  const onHandlerStateChange = (event: GestureHandlerStateChangeEvent) => {
    if (!dragToClose) return;

    const { state } = event.nativeEvent;
    const translationY = Number((event.nativeEvent as { translationY?: number }).translationY ?? 0);
    const velocityY = Number((event.nativeEvent as { velocityY?: number }).velocityY ?? 0);

    // State 5 = END
    if (state === 5) {
      // אם גרירה חזקה למטה — סגור
      if (translationY > CLOSE_DISTANCE || velocityY > 700) {
        runOnJS(closeSheet)();
      } else {
        // החזרה למקום
        translateY.value = withTiming(0, SHEET_OPEN_TIMING);
      }
    }
  };

  // אנימציה של ה־sheet
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    borderTopLeftRadius: interpolate(
      translateY.value,
      [0, SCREEN_HEIGHT],
      [24, 0],
      Extrapolation.CLAMP
    ),
    borderTopRightRadius: interpolate(
      translateY.value,
      [0, SCREEN_HEIGHT],
      [24, 0],
      Extrapolation.CLAMP
    ),
  }));

  // אנימציית ה-backdrop (צל)
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      translateY.value,
      [0, SCREEN_HEIGHT],
      [backdropOpacity, 0],
      Extrapolation.CLAMP
    ),
  }));

  if (!visible) return null;

  const sheetContent = (
    <Animated.View
      style={[
        styles.sheetContainer,
        {
          maxHeight: maxHeightValue,
          backgroundColor: tokens.colors.background.cardSolid,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderColor: tokens.colors.border.divider,
        },
        sheetStyle,
        contentStyle,
      ]}
    >
      {showHandle && (
        <View style={[styles.dragLine, { backgroundColor: tokens.colors.text.secondary }]} />
      )}
      <SheetSurfaceProvider>{children}</SheetSurfaceProvider>
    </Animated.View>
  );

  return (
    <GestureHandlerRootView style={styles.overlay} pointerEvents="box-none">
      {/* BACKDROP */}
      {closeOnBackdropPress && (
        <TouchableWithoutFeedback onPress={closeSheet}>
          <Animated.View style={[styles.backdrop, backdropStyle]} />
        </TouchableWithoutFeedback>
      )}

      {/* SHEET */}
      {dragToClose ? (
        <PanGestureHandler
          onGestureEvent={onGestureEvent}
          onHandlerStateChange={onHandlerStateChange}
        >
          <Animated.View style={{ flex: 1 }} pointerEvents="box-none">
            {sheetContent}
          </Animated.View>
        </PanGestureHandler>
      ) : (
        sheetContent
      )}
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    width: "100%",
    height: "100%",
    justifyContent: "flex-end",
    zIndex: 1000,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "black",
  },
  sheetContainer: {
    width: "100%",
    backgroundColor: GLASS_SHEET_DARK,
    paddingBottom: 30,
    paddingTop: 15,
    minHeight: SCREEN_HEIGHT * 0.3,
    maxHeight: SCREEN_HEIGHT * 0.9,
  },
  dragLine: {
    width: 45,
    height: 6,
    backgroundColor: whiteAlpha(0.3),
    alignSelf: "center",
    borderRadius: 3,
    marginBottom: 12,
  },
});

