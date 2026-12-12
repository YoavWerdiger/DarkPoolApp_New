import React, { useEffect, useCallback, useMemo, useRef, Fragment, createContext, useContext } from 'react';
import { View, Pressable, Dimensions, Modal, StyleSheet, Platform, Keyboard } from 'react-native';
import { restoreAndroidSoftInputIfUnlocked } from '../../chat/androidChatKeyboard';
import { pauseAurora, resumeAurora } from '../auroraRuntime';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  withSpring,
  interpolate,
  Extrapolation,
  runOnJS,
  runOnUI,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AndroidSoftInputModes,
  KeyboardController,
} from 'react-native-keyboard-controller';
import { useDesignTokens } from '../DesignTokens';
import { BottomSheetProps } from './BottomSheet.types';
import { createStyles } from './BottomSheet.styles';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import { applyAppSystemUI } from '../../../lib/androidSystemUI';
import {
  SHEET_OPEN_TIMING,
  SHEET_CLOSE_TIMING,
  FIT_CONTENT_OPEN_TIMING,
  FIT_CONTENT_HEIGHT_TIMING,
  SHEET_SNAP_SPRING,
  SHEET_CLOSE_MS,
  SHEET_BLUR_DEFER_MS,
  resolveSheetVisibleHeightPx,
  resolveFitContentHeightForFrame,
} from './sheetMotion';
import {
  SHEET_BACKDROP_OPACITY,
  SHEET_GLASS_INTENSITY,
  SHEET_GLASS_OVERLAY,
  sheetContentBottomPadding,
  sheetSystemBarFillHeight,
} from './sheetGlass';
import { SheetGlassBackground } from './SheetGlassBackground';
import { SheetSurfaceProvider } from './sheetSurface';

import { PURE_BLACK } from '../designTokensStatic';
const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const DEFAULT_SNAP_POINTS = [0.5];
const CLOSE_THRESHOLD = 88;
const VELOCITY_THRESHOLD = 650;
/** התעלמות משינויי גובה זעירים אחרי מדידה (מונע "קפיצה" בסוף פתיחה) */
const FIT_CONTENT_HEIGHT_EPS = 2;
/** fallback אם המדידה לא שינתה snapPoints (ההערכה כבר מדויקת) */
const FIT_OPEN_MEASURE_WAIT_MS = 90;
/** handle + padding ב-edgeToEdge (paddingTop 10 + handle margins + handle 4 + paddingBottom 4) + buffer */
export const BOTTOM_SHEET_EDGE_HANDLE_HEIGHT = 36;

const BottomSheetCloseContext = createContext<(() => void) | null>(null);

export function useBottomSheetClose() {
  return useContext(BottomSheetCloseContext);
}

const BottomSheetImpl: React.FC<BottomSheetProps & { modalVisible?: boolean; onModalDismiss?: () => void }> = ({
  modalVisible = true,
  onModalDismiss,
  isOpen,
  onClose,
  snapPoints = DEFAULT_SNAP_POINTS,
  openSnapIndex,
  snapIndex,
  children,
  showHandle = true,
  handleColor,
  enablePanDownToClose = true,
  backdropOpacity = SHEET_BACKDROP_OPACITY,
  onSnapPointChange,
  useModal = true,
  edgeToEdge = false,
  dragAreaHeight,
  showBrandBackground = false,
  showBrandWatermark: _showBrandWatermark,
  brandWatermarkScale: _brandWatermarkScale = 1,
  topCornerRadius,
  fitContent = false,
  contentPaddingBottom: contentPaddingBottomOverride,
  backgroundColor,
  useGlassBackground = false,
  glassIntensity = SHEET_GLASS_INTENSITY,
  glassOverlayColor = SHEET_GLASS_OVERLAY,
  // ברירת מחדל: כן — באנדרואיד edge-to-edge (SDK 58) adjustResize לא מקטין את החלון, ושיט בלי זה
  // נשאר מאחורי המקלדת (QA 10). שיט שמנהל מקלדת בעצמו מעביר false.
  avoidKeyboard = true,
}) => {
  const tokens = useDesignTokens();
  const sheetFill = backgroundColor ?? tokens.colors.background.cardSolid;
  const insets = useSafeAreaInsets();
  const dragStripPaddingV = showHandle ? 12 : 8;
  const dragStripMinHeight = showHandle ? 44 : 28;
  /** באנדרואיד לפעמים insets.bottom=0 למרות סרגל ניווט/מחוות — מגנים על ריפוד תחתון */
  const contentPaddingBottom = useMemo(() => {
    // override מפורש (למשל 0) — השיט מטפל ב-safe area בעצמו (footer עם insets.bottom); לא להכפיל
    if (contentPaddingBottomOverride != null) {
      return contentPaddingBottomOverride;
    }
    return sheetContentBottomPadding(insets.bottom);
  }, [insets.bottom, contentPaddingBottomOverride]);
  const snapKey = (snapPoints ?? []).map((point) => Number(point).toFixed(4)).join('|');
  const visibleHeightPx = useMemo(
    () => resolveSheetVisibleHeightPx(snapPoints, SCREEN_HEIGHT),
    [snapKey],
  );
  const initialClosedY = fitContent ? visibleHeightPx : SCREEN_HEIGHT;
  const translateY = useSharedValue(initialClosedY);
  const fitContentHeight = useSharedValue(fitContent ? visibleHeightPx : 0);
  /** טווח אינטרפולציה של backdrop/clamp — ננעל בפתיחה כדי שלא יזוז עם מדידה */
  const motionClosedY = useSharedValue(initialClosedY);
  const startY = useSharedValue(0);
  const currentSnapIndex = useSharedValue(0);
  const isClosing = useSharedValue(0);
  /** הזזת השיט מעלה כשהמקלדת עולה (בפיקסלים). 0 כברירת מחדל. */
  const keyboardShift = useSharedValue(0);
  
  const insetsRef = useRef(insets);
  useEffect(() => {
    insetsRef.current = insets;
  }, [insets]);
  
  const minAllowedY = useMemo(() => {
    return insets.top + 20;
  }, [insets.top]);
  
  const minAllowedYRef = useRef(minAllowedY);
  useEffect(() => {
    minAllowedYRef.current = minAllowedY;
  }, [minAllowedY]);
  
  const wasOpenRef = useRef(false);
  const isClosingRef = useRef(false);
  const parentNotifiedRef = useRef(false);
  const fitContentOpenDoneRef = useRef(true);
  const closedTranslateYRef = useRef(SCREEN_HEIGHT);
  const openLockHeightRef = useRef(visibleHeightPx);

  const resetClosingState = useCallback(() => {
    isClosingRef.current = false;
    isClosing.value = 0;
  }, [isClosing]);

  const notifyParentClosed = useCallback(() => {
    if (parentNotifiedRef.current) return;
    parentNotifiedRef.current = true;
    onClose?.();
  }, [onClose]);

  const finishClose = useCallback(() => {
    // מסמנים סגור לפני onClose — מונע אנימציית-סגירה כפולה כש-isOpen הופך false
    wasOpenRef.current = false;
    resetClosingState();
    notifyParentClosed();
  }, [notifyParentClosed, resetClosingState]);

  const markClosing = useCallback(() => {
    isClosingRef.current = true;
  }, []);

  const closedTranslateY = fitContent ? visibleHeightPx : SCREEN_HEIGHT;

  closedTranslateYRef.current = closedTranslateY;

  const visibleHeightPxRef = useRef(visibleHeightPx);
  useEffect(() => {
    visibleHeightPxRef.current = visibleHeightPx;
  }, [visibleHeightPx]);

  const settleFitContentHeight = useCallback((animate: boolean) => {
    const target = visibleHeightPxRef.current;
    // כתיבה/קריאה של shared value רק מ-UI thread — מונע WARN בזמן render/JS
    runOnUI((to: number, shouldAnimate: boolean) => {
      'worklet';
      const current = fitContentHeight.value;
      if (Math.abs(current - to) <= FIT_CONTENT_HEIGHT_EPS) {
        fitContentHeight.value = to;
        return;
      }
      // שינוי גדול (למשל החלפת תוכן לבורר ריאקציות) — באותה תנועה כמו פתיחת שיט;
      // תיקון קטן אחרי מדידה — קצר ושקט
      fitContentHeight.value = shouldAnimate
        ? withTiming(to, Math.abs(to - current) > 80 ? SHEET_OPEN_TIMING : FIT_CONTENT_HEIGHT_TIMING)
        : to;
    })(target, animate);
  }, [fitContentHeight]);

  const onFitContentOpenComplete = useCallback(() => {
    fitContentOpenDoneRef.current = true;
    const measured = visibleHeightPxRef.current;
    const next = resolveFitContentHeightForFrame(false, openLockHeightRef.current, measured);
    openLockHeightRef.current = next;
    // עדכון טווח הסגירה אחרי הנחיתה — בלי עלייה שנייה
    runOnUI((h: number) => {
      'worklet';
      motionClosedY.value = h;
    })(next);
    settleFitContentHeight(false);
  }, [motionClosedY, settleFitContentHeight]);

  const animateClose = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    isClosing.value = 1;
    // Optimistic onClose — הזכוכית נשארת אטומה עד שהשיט יורד מהמסך
    notifyParentClosed();
    const targetY = closedTranslateYRef.current;
    translateY.value = withTiming(targetY, SHEET_CLOSE_TIMING, (finished) => {
      'worklet';
      if (finished) {
        runOnJS(finishClose)();
      } else {
        runOnJS(resetClosingState)();
      }
    });
  }, [finishClose, notifyParentClosed, resetClosingState, translateY, isClosing]);

  const animateCloseRef = useRef(animateClose);
  animateCloseRef.current = animateClose;

  const handleCloseWithAnimation = useCallback(() => {
    animateCloseRef.current();
  }, []);

  const snapValues = useMemo(() => {
    if (fitContent) {
      return [0];
    }
    const points = snapPoints?.length ? snapPoints : DEFAULT_SNAP_POINTS;
    return points.map((point) => {
      const clampedPoint = Math.max(0.1, Math.min(0.94, point));
      const calculatedY = SCREEN_HEIGHT * (1 - clampedPoint);
      return Math.max(minAllowedY, Math.min(SCREEN_HEIGHT, calculatedY));
    });
  }, [snapKey, minAllowedY, fitContent]);

  const tallestY = useMemo(
    () => (snapValues.length ? Math.min(...snapValues) : SCREEN_HEIGHT * 0.5),
    [snapValues],
  );

  const resolvedOpenIndex = useMemo(() => {
    if (fitContent || snapValues.length === 0) return 0;
    if (openSnapIndex != null) {
      return Math.max(0, Math.min(openSnapIndex, snapValues.length - 1));
    }
    let tallest = 0;
    for (let i = 1; i < snapValues.length; i += 1) {
      if (snapValues[i] < snapValues[tallest]) tallest = i;
    }
    return tallest;
  }, [fitContent, openSnapIndex, snapValues]);

  // פתיחה/סגירה - זה הקוד הקריטי
  const pendingFitOpenRef = useRef(false);
  const fitOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startFitOpen = useCallback(() => {
    if (!pendingFitOpenRef.current) return;
    pendingFitOpenRef.current = false;
    if (fitOpenTimerRef.current) {
      clearTimeout(fitOpenTimerRef.current);
      fitOpenTimerRef.current = null;
    }
    const h = visibleHeightPxRef.current;
    openLockHeightRef.current = h;
    runOnUI((height: number) => {
      'worklet';
      fitContentHeight.value = height;
      motionClosedY.value = height;
      translateY.value = height;
      translateY.value = withTiming(0, FIT_CONTENT_OPEN_TIMING, (finished) => {
        'worklet';
        if (finished) runOnJS(onFitContentOpenComplete)();
      });
    })(h);
  }, [fitContentHeight, motionClosedY, translateY, onFitContentOpenComplete]);

  // המדידה הגיעה (snapPoints עודכנו לגובה האמיתי) — מתחילים את העלייה מיד
  useEffect(() => {
    if (pendingFitOpenRef.current) startFitOpen();
  }, [snapKey, startFitOpen]);

  useEffect(
    () => () => {
      if (fitOpenTimerRef.current) clearTimeout(fitOpenTimerRef.current);
    },
    [],
  );

  // snapKey יציב לפי ערכים — מערך inline חדש בכל רינדור לא מאפס את השיט
  useEffect(() => {
    if (isOpen && snapValues.length > 0) {
      const isOpening = !wasOpenRef.current;
      wasOpenRef.current = true;
      if (isOpening) {
        isClosingRef.current = false;
        isClosing.value = 0;
        parentNotifiedRef.current = false;
        void HapticFeedback.selection();
        if (fitContent) {
          fitContentOpenDoneRef.current = false;
          openLockHeightRef.current = visibleHeightPx;
          fitContentHeight.value = visibleHeightPx;
          motionClosedY.value = visibleHeightPx;
        } else {
          motionClosedY.value = SCREEN_HEIGHT;
        }
        translateY.value = closedTranslateY;
        currentSnapIndex.value = resolvedOpenIndex;
        if (fitContent) {
          // עלייה נדחית עד שהתוכן נמדד (פריים-שניים, לכל היותר FIT_OPEN_MEASURE_WAIT_MS):
          // קודם השיט עלה רק את הגובה המוערך — כשהתוכן גבוה מההערכה העלייה הייתה קצרה
          // ומהירה מדי ואחריה גדילה. עכשיו עולה את הגובה האמיתי, באותו קצב כמו כל השיטים.
          pendingFitOpenRef.current = true;
          if (fitOpenTimerRef.current) clearTimeout(fitOpenTimerRef.current);
          fitOpenTimerRef.current = setTimeout(() => startFitOpen(), FIT_OPEN_MEASURE_WAIT_MS);
        } else {
          translateY.value = withTiming(snapValues[resolvedOpenIndex] ?? snapValues[0], SHEET_OPEN_TIMING);
        }
      }
    } else if (!isOpen) {
      pendingFitOpenRef.current = false;
      if (fitOpenTimerRef.current) {
        clearTimeout(fitOpenTimerRef.current);
        fitOpenTimerRef.current = null;
      }
      // Parent העביר isOpen=false בלי animateClose — מנגנים סגירה (ה-wrapper משאיר mount ל-SHEET_CLOSE_MS).
      // לא קוראים ל-onClose שוב: ההורה כבר סגר.
      parentNotifiedRef.current = true;
      if (wasOpenRef.current && !isClosingRef.current) {
        wasOpenRef.current = false;
        isClosingRef.current = true;
        isClosing.value = 1;
        keyboardShift.value = 0;
        const targetY = closedTranslateYRef.current;
        translateY.value = withTiming(targetY, SHEET_CLOSE_TIMING, (finished) => {
          'worklet';
          runOnJS(resetClosingState)();
        });
      } else if (!isClosingRef.current) {
        wasOpenRef.current = false;
        isClosing.value = 0;
        fitContentOpenDoneRef.current = true;
        translateY.value = closedTranslateY;
        keyboardShift.value = 0;
        if (fitContent) {
          fitContentHeight.value = visibleHeightPx;
        }
      } else {
        wasOpenRef.current = false;
      }
    }
  // visibleHeightPx / closedTranslateY לא ב-deps — מדידה באמצע פתיחה לא תתחיל עלייה שנייה
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, snapKey, fitContent, onFitContentOpenComplete, resetClosingState, resolvedOpenIndex]);

  // גם כשהאינדקס זהה אבל הגובה שלו השתנה (שיט שמתאים את עצמו לתוכן, למשל צירוף מדיה אחרי בחירה)
  const lastSnapTargetRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isOpen || fitContent || snapIndex == null) return;
    if (!wasOpenRef.current || isClosingRef.current) return;
    const idx = Math.max(0, Math.min(snapIndex, snapValues.length - 1));
    const target = snapValues[idx];
    if (target == null) return;
    if (currentSnapIndex.value === idx && lastSnapTargetRef.current == null) {
      // פתיחה — אנימציית הפתיחה כבר רצה ליעד הזה; רק זוכרים אותו
      lastSnapTargetRef.current = target;
      return;
    }
    if (currentSnapIndex.value === idx && lastSnapTargetRef.current === target) return;
    const sameIndex = currentSnapIndex.value === idx;
    currentSnapIndex.value = idx;
    lastSnapTargetRef.current = target;
    translateY.value = sameIndex
      ? withTiming(target, SHEET_OPEN_TIMING)
      : withSpring(target, SHEET_SNAP_SPRING);
  }, [currentSnapIndex, fitContent, isOpen, snapIndex, snapKey, snapValues, translateY]);
  useEffect(() => {
    if (!isOpen) lastSnapTargetRef.current = null;
  }, [isOpen]);

  // כשהמקלדת עולה/יורדת — מזזים את השיט מעלה/מטה בהתאם.
  // באנדרואיד: ADJUST_NOTHING בזמן שהשיט פתוח — אחרת adjustResize מה-Manifest
  // נלחם בהזזה הידנית (שדה נעלם / קופץ כפול). כמו ChatComposerDock.
  useEffect(() => {
    if (!avoidKeyboard || !isOpen) return;

    if (Platform.OS === 'android') {
      try {
        KeyboardController.setInputMode(AndroidSoftInputModes.SOFT_INPUT_ADJUST_NOTHING);
      } catch {
        // non-critical — fallback to listeners only
      }
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const show = Keyboard.addListener(showEvent, (e) => {
      const kh = e.endCoordinates.height;
      const dur = e.duration > 0 ? e.duration : 260;
      keyboardShift.value = withTiming(kh, { duration: dur });
    });
    const hide = Keyboard.addListener(hideEvent, (e) => {
      const dur = e.duration > 0 ? e.duration : 260;
      keyboardShift.value = withTiming(0, { duration: dur });
    });

    return () => {
      show.remove();
      hide.remove();
      keyboardShift.value = 0;
      if (Platform.OS === 'android') {
        restoreAndroidSoftInputIfUnlocked();
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avoidKeyboard, isOpen]);

  // fitContent: בזמן עלייה הגובה נעול. אחרי נחיתה — התאמה שקטה בלבד.
  useEffect(() => {
    if (!fitContent || !isOpen) return;
    if (!fitContentOpenDoneRef.current) return;
    settleFitContentHeight(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleHeightPx, fitContent, isOpen, settleFitContentHeight]);

  const findNearestSnapPoint = useCallback((currentY: number, snapVals: number[]): number => {
    'worklet';
    if (!snapVals || snapVals.length === 0) return 0;
    
    let nearestIndex = 0;
    let minDistance = Math.abs(currentY - snapVals[0]);

    for (let index = 0; index < snapVals.length; index++) {
      const snapValue = snapVals[index];
      const distance = Math.abs(currentY - snapValue);
      if (distance < minDistance) {
        minDistance = distance;
        nearestIndex = index;
      }
    }

    return nearestIndex;
  }, []);

  const panGesture = useMemo(() => {
    const currentSnapValues = [...snapValues];
    const currentMinAllowedY = minAllowedY;
    const maxDragY = fitContent ? visibleHeightPx : SCREEN_HEIGHT;
    const openY = currentSnapValues[0] ?? 0;
    const highestY = fitContent ? openY : Math.min(...currentSnapValues, currentMinAllowedY);
    
    return Gesture.Pan()
      .activeOffsetY([-18, 18])
      .failOffsetX([-20, 20])
      .onStart(() => {
        'worklet';
        if (!currentSnapValues || currentSnapValues.length === 0) return;
        startY.value = translateY.value;
      })
      .onUpdate((event) => {
        'worklet';
        if (!currentSnapValues || currentSnapValues.length === 0) return;
        
        const newY = startY.value + event.translationY;
        const minY = fitContent ? openY : Math.max(highestY, currentMinAllowedY);
        const clampedY = Math.max(minY, Math.min(maxDragY, newY));
        translateY.value = clampedY;
      })
      .onEnd((event) => {
        'worklet';
        if (!currentSnapValues || currentSnapValues.length === 0) return;
        
        const currentY = translateY.value;
        const translationY = event.translationY;
        const velocity = event.velocityY || 0;
        
        if (!enablePanDownToClose) {
          const nearestIndex = findNearestSnapPoint(currentY, currentSnapValues);
          const targetY = currentSnapValues[nearestIndex];
          translateY.value = withSpring(targetY, SHEET_SNAP_SPRING);
          
          const prevIndex = currentSnapIndex.value;
          currentSnapIndex.value = nearestIndex;
          
          if (onSnapPointChange && nearestIndex !== prevIndex) {
            runOnJS(onSnapPointChange)(nearestIndex);
          }
          return;
        }

        // translationY חיובי = גרירה למטה (לסגירה), שלילי = גרירה למעלה
        // velocity חיובי = למטה (לסגירה), שלילי = למעלה
        const shouldClose = 
          (translationY > CLOSE_THRESHOLD && velocity >= 0) || 
          (velocity > VELOCITY_THRESHOLD && velocity > 0) ||
          (fitContent
            ? currentY > visibleHeightPx * 0.42 && velocity >= 0
            : currentY > SCREEN_HEIGHT * 0.7 && velocity >= 0);

        if (shouldClose) {
          if (isClosing.value === 0) {
            isClosing.value = 1;
            runOnJS(markClosing)();
            runOnJS(notifyParentClosed)();
            const targetY = fitContent ? visibleHeightPx : SCREEN_HEIGHT;
            translateY.value = withTiming(targetY, SHEET_CLOSE_TIMING, (finished) => {
              'worklet';
              if (finished) {
                runOnJS(finishClose)();
              } else {
                runOnJS(resetClosingState)();
              }
            });
          }
          return;
        }

        const nearestIndex = findNearestSnapPoint(currentY, currentSnapValues);
        const targetY = currentSnapValues[nearestIndex];

        translateY.value = withSpring(targetY, SHEET_SNAP_SPRING);
        
        const prevIndex = currentSnapIndex.value;
        currentSnapIndex.value = nearestIndex;
        
        if (onSnapPointChange && nearestIndex !== prevIndex) {
          runOnJS(onSnapPointChange)(nearestIndex);
        }
      });
  }, [snapValues, minAllowedY, enablePanDownToClose, onSnapPointChange, finishClose, resetClosingState, markClosing, notifyParentClosed, findNearestSnapPoint, translateY, startY, currentSnapIndex, isClosing, fitContent, visibleHeightPx]);

  /** חייב להתאים ל-sheetSafeBottomInset — אחרת מאחורי כפתורי Galaxy נשאר פס Modal לבן */
  const systemBarFillHeight = useMemo(
    () => sheetSystemBarFillHeight(insets.bottom),
    [insets.bottom],
  );

  // the system-bar fill rides down with the sheet — static, it stayed as a coloured strip in the
  // bottom safe area while the sheet slid away (every sheet)
  const systemBarFillStyle = useAnimatedStyle(() => {
    'worklet';
    const open = snapValues && snapValues.length ? snapValues[Math.min(currentSnapIndex.value, snapValues.length - 1)] : 0;
    const dy = Math.max(0, translateY.value - open);
    return { transform: [{ translateY: dy }], opacity: dy > 1 ? 0 : 1 };
  }, [snapValues]);

  const fitContentSizeStyle = useAnimatedStyle(() => {
    if (!fitContent) return {};
    // מרימים את השיט מעל המקלדת בלי להגדיל אותו מעבר למסך — אחרת הראש נחתך והשדות נשארים מאחוריה.
    const kb = keyboardShift.value;
    // גלובלי: לא עולים מעל ה-safe area העליון (סטטוס בר / Dynamic Island)
    const maxH = SCREEN_HEIGHT - kb - minAllowedY;
    const h = Math.min(fitContentHeight.value, Math.max(180, maxH));
    return { height: h, marginBottom: kb };
  }, [fitContent, minAllowedY]);

  const backdropStyle = useAnimatedStyle(() => {
    'worklet';
    if (!snapValues || snapValues.length === 0) {
      return { opacity: 0 };
    }
    
    const closedY = motionClosedY.value;
    const openY = tallestY;
    const opacity = interpolate(
      translateY.value,
      [closedY, openY],
      [0, backdropOpacity],
      Extrapolation.CLAMP
    );
    return { opacity };
  }, [snapValues, tallestY, backdropOpacity, motionClosedY]);

  const sheetStyle = useAnimatedStyle(() => {
    'worklet';
    const openY = snapValues.length > 0 ? tallestY : (fitContent ? 0 : minAllowedY);
    const maxY = motionClosedY.value;
    const y = translateY.value;
    const clampedY =
      y >= openY
        ? Math.min(maxY, y)
        : Math.max(openY, y);
    return {
      transform: [{ translateY: clampedY }],
    };
  }, [snapValues, tallestY, minAllowedY, fitContent, motionClosedY]);

  const contentPaddingBottomSV = useSharedValue(contentPaddingBottom);
  useEffect(() => {
    contentPaddingBottomSV.value = contentPaddingBottom;
  }, [contentPaddingBottom, contentPaddingBottomSV]);

  const contentAnimatedStyle = useAnimatedStyle(() => {
    // כשהמקלדת עולה, מחליפים את ה-safe-area padding ב-4px בלבד
    // (המקלדת עצמה מחליפה את safe area — אין צורך בריפוד כפול)
    const base = interpolate(
      keyboardShift.value,
      [0, 50],
      [contentPaddingBottomSV.value, 4],
      Extrapolation.CLAMP,
    );
    // fitContent כבר יושב מעל המקלדת; ריפוד נוסף דוחף את התוכן החוצה מהשיט.
    const lift = fitContent ? 0 : keyboardShift.value;
    return { paddingBottom: base + lift };
  });

  // Solid black — opacity alone is controlled by `backdropOpacity`
  // (`SHEET_BACKDROP_OPACITY` ≡ DesignTokens.colors.backdrop).
  // Do not use colors.overlay (already rgba alpha) or the values compound.
  const styles = createStyles(PURE_BLACK);

  // Modal שקוף באנדרואיד — ב־edge-to-edge צבעי NavigationBar נדחים; משחזרים theme אחיד בסגירה
  useEffect(() => {
    if (!useModal || Platform.OS !== 'android') return;
    if (!isOpen) {
      void applyAppSystemUI();
    }
  }, [isOpen, useModal]);

  // GL של האורורה נעצר כל עוד השיט ממונט — חופשי פריימים לפתיחה/גרירה/מקלדת
  useEffect(() => {
    pauseAurora();
    return () => {
      resumeAurora();
    };
  }, []);

  /**
   * רקע השיט: זכוכית כמו UICard (SHEET_GLASS_*) מעל האורורה בשורש.
   */
  const content = (
    <BottomSheetCloseContext.Provider value={handleCloseWithAnimation}>
      <Fragment>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.systemBarFill,
          { height: systemBarFillHeight, backgroundColor: sheetFill },
          systemBarFillStyle,
        ]}
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        android_ripple={{ color: 'transparent' }}
        onPress={handleCloseWithAnimation}
      >
        <Animated.View style={[styles.backdrop, backdropStyle]} />
      </Pressable>

      <Animated.View 
        style={[
          fitContent ? styles.fitContentContainer : styles.container,
          fitContent ? fitContentSizeStyle : null,
          sheetStyle,
          // שקוף כשיש זכוכית — הרצפה/Blur ב-SheetGlassBackground; צבע אטום על ה-container הורג frosted
          useGlassBackground ? { backgroundColor: 'transparent' } : null,
          {
            borderColor: tokens.colors.border.divider,
            borderTopColor: tokens.colors.border.divider,
          },
          topCornerRadius != null && topCornerRadius > 0
            ? {
                borderTopLeftRadius: topCornerRadius,
                borderTopRightRadius: topCornerRadius,
              }
            : null,
        ]}
        collapsable={false}
      >
        {useGlassBackground ? (
          <SheetGlassBackground
            active
            deferMs={SHEET_BLUR_DEFER_MS}
            intensity={glassIntensity}
            overlayColor={
              glassOverlayColor === SHEET_GLASS_OVERLAY
                ? sheetFill
                : glassOverlayColor
            }
          />
        ) : showBrandBackground ? null : (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: sheetFill },
            ]}
          />
        )}

          {/* כל ה-sheet ניתן לגרירה — GestureDetector עוטף את כל התוכן */}
          <GestureDetector gesture={panGesture}>
            <Animated.View
              style={[
                fitContent ? styles.contentCompact : styles.content,
                { zIndex: 2 },
                contentAnimatedStyle,
              ]}
            >
              <SheetSurfaceProvider>
              {edgeToEdge ? (
                <>
                  {showHandle && (
                    <View style={{ width: '100%', alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}>
                      <View
                        style={[
                          styles.handle,
                          { backgroundColor: handleColor ?? tokens.colors.text.secondary },
                        ]}
                      />
                    </View>
                  )}
                  {/* flex:1 גם ב-fitContent — אחרת ScrollView/footer בשיט גבוה קורסים לגובה 0 */}
                  <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
                </>
              ) : (
                <>
                  {/* Handle indicator */}
                  <View style={{ width: '100%', alignItems: 'center', paddingVertical: dragStripPaddingV, minHeight: dragStripMinHeight }}>
                    {showHandle && (
                      <View
                        style={[
                          styles.handle,
                          { backgroundColor: handleColor ?? tokens.colors.text.secondary },
                        ]}
                      />
                    )}
                  </View>
                  {children}
                </>
              )}
              </SheetSurfaceProvider>
            </Animated.View>
          </GestureDetector>
        </Animated.View>
      </Fragment>
    </BottomSheetCloseContext.Provider>
  );

  if (!useModal) {
    return (
      <View 
        style={{ 
          position: 'absolute', 
          top: 0, 
          left: 0, 
          right: 0, 
          bottom: 0, 
          zIndex: 10000,
          pointerEvents: isOpen ? 'auto' : 'none'
        }}
      >
        {content}
      </View>
    );
  }

  // visible תמיד true כל עוד ה-Impl ממונט — ה-wrapper מנהל mount/unmount.
  // קשירה ל-isOpen הסתירה את Modal מיד וביטלה את אנימציית הסגירה.
  return (
    <Modal
      visible={modalVisible}
      onDismiss={onModalDismiss}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent={Platform.OS === 'android'}
      presentationStyle="overFullScreen"
      onRequestClose={handleCloseWithAnimation}
    >
      <GestureHandlerRootView style={styles.modalRoot}>
        {content}
      </GestureHandlerRootView>
    </Modal>
  );
};

/**
 * לא מרנדרים worklets כשהשיט סגור — mount רק בזמן פתיחה.
 * מונע SIGABRT ב-Expo Go מ-SerializableWorklet בהפעלת מסכי צ'אט.
 */
const BottomSheet: React.FC<BottomSheetProps> = (props) => {
  const [mounted, setMounted] = React.useState(props.isOpen);
  // Close in two steps: first hide the native Modal (visible=false), then unmount it. Unmounting a Modal
  // that is still presented (Fabric, iOS) left an invisible full-screen shell over the app that swallowed
  // every tap — «the page froze» after closing a sheet (same issue the biometric lock hit).
  const [modalVisible, setModalVisible] = React.useState(props.isOpen);

  React.useEffect(() => {
    if (props.isOpen) {
      setMounted(true);
      setModalVisible(true);
      return;
    }
    if (!mounted) return;
    const hide = setTimeout(() => setModalVisible(false), SHEET_CLOSE_MS + 40);
    // onDismiss (iOS) unmounts as soon as the Modal is gone; this is the fallback (Android has no onDismiss)
    const unmount = setTimeout(() => setMounted(false), SHEET_CLOSE_MS + 40 + 400);
    return () => {
      clearTimeout(hide);
      clearTimeout(unmount);
    };
  }, [props.isOpen, mounted]);

  if (!mounted) return null;

  return (
    <BottomSheetImpl
      {...props}
      modalVisible={props.useModal === false ? true : modalVisible}
      onModalDismiss={() => {
        if (!props.isOpen) setMounted(false);
      }}
      onClose={() => {
        // Optimistic: ההורה סוגר מיד; unmount רק אחרי SHEET_CLOSE_MS כדי לא להרוג את האנימציה.
        props.onClose?.();
      }}
    />
  );
};

export default BottomSheet;
export {
  latchSheetGlass,
  canLatchSheetGlass,
  SHEET_BACKDROP_OPACITY,
  SHEET_GLASS_FLOOR,
  SHEET_GLASS_INTENSITY,
  SHEET_GLASS_OVERLAY,
  SHEET_ANDROID_MIN_BOTTOM_INSET,
  SHEET_ANDROID_BOTTOM_EXTRA,
  SHEET_IOS_BOTTOM_EXTRA,
  sheetSafeBottomInset,
  sheetContentBottomPadding,
  sheetSystemBarFillHeight,
  sheetActionColors,
} from './sheetGlass';
export type { SheetActionVariant } from './sheetGlass';
export { SheetActionButton } from './SheetActionButton';
export type { SheetActionButtonProps } from './SheetActionButton';
export {
  FIT_CONTENT_CLOSE_TIMING,
  FIT_CONTENT_OPEN_TIMING,
  SHEET_CLOSE_TIMING,
  SHEET_OPEN_TIMING,
  SHEET_MOTION_MS,
  SHEET_OPEN_MS,
  SHEET_CLOSE_MS,
  SHEET_BLUR_DEFER_MS,
  SHEET_SNAP_SPRING,
  FIT_CONTENT_HEIGHT_TIMING,
  SHEET_EASE_OUT,
  SHEET_EASE_IN,
  resolveSheetVisibleHeightPx,
  resolveFitContentHeightForFrame,
  resolveFitContentSnapPoint,
} from './sheetMotion';
