/**
 * Photo editor before sending in a chat (like WhatsApp): crop / rotate, stickers, text and drawing.
 * Reuses the story editor's pieces; on «סיום» everything is burned into a new JPEG (view-shot / image-manipulator)
 * so the chat sends a plain image — no viewer-side overlays.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image as RNImage, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { ViewInstance } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import { captureRef } from 'react-native-view-shot';
import { GestureHandlerRootView, Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brush, Crop, RotateCcw, Smile, Trash2, Type, Undo2, X } from 'lucide-react-native';
import i18n from '../../lib/i18n';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { logger } from '../../utils/logger';
import {
  DRAW_COLORS,
  DRAW_STROKE_WIDTHS,
  DraggableText,
  DrawingCanvas,
  EmojiPickerOverlay,
  GlassFill,
  M,
  TextEditorOverlay,
  TrashZone,
  trashCenterY,
  type BgStyle,
  type DrawPath,
  type TextOverlayItem,
} from './addStory/storyEditorParts';

export type ChatEditTool = 'crop' | 'sticker' | 'text' | 'draw';

type Props = {
  visible: boolean;
  uri: string;
  width?: number;
  height?: number;
  initialTool: ChatEditTool;
  onDone: (result: { uri: string; width: number; height: number }) => void;
  onCancel: () => void;
};

const T = (k: string) => i18n.t(`auto.components__chat__ChatImageEditor.${k}`);
/** the long edge of the burned-in image */
const OUT_MAX_EDGE = 2560;
const TOP_BAR = 64;
const BOTTOM_BAR = 120;
const HANDLE = 28;
const MIN_CROP = 60;

export default function ChatImageEditor(props: Props) {
  if (!props.visible) return null;
  return <EditorBody {...props} />;
}

function EditorBody({ uri: initialUri, width: w0, height: h0, initialTool, onDone, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState(initialUri);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  void w0;
  void h0;
  const [stage, setStage] = useState<{ w: number; h: number } | null>(null);
  const [overlays, setOverlays] = useState<TextOverlayItem[]>([]);
  const [paths, setPaths] = useState<DrawPath[]>([]);
  const [mode, setMode] = useState<'idle' | 'draw' | 'crop'>(initialTool === 'draw' ? 'draw' : initialTool === 'crop' ? 'crop' : 'idle');
  const [textOpen, setTextOpen] = useState(initialTool === 'text');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(initialTool === 'sticker');
  const [drawColor, setDrawColor] = useState<string>(DRAW_COLORS[0]);
  const [stroke, setStroke] = useState<number>(DRAW_STROKE_WIDTHS[1]);
  const [dragging, setDragging] = useState(false);
  const [trashHover, setTrashHover] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<ViewInstance>(null);

  // normalise once: bake the EXIF rotation into the pixels and read the real size — the picker's width/height
  // can be the unrotated sensor size, and then the crop landed somewhere else than the frame on screen
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const r = await ImageManipulator.manipulateAsync(initialUri, [], { compress: 1, format: ImageManipulator.SaveFormat.JPEG });
        if (!alive) return;
        setUri(r.uri);
        setSize({ w: r.width, h: r.height });
      } catch {
        RNImage.getSize(initialUri, (w, h) => alive && setSize({ w, h }), () => alive && setSize({ w: 1080, h: 1440 }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [initialUri]);

  // the picture fitted (contain) into the stage between the bars
  const rect = useMemo(() => {
    if (!size || !stage) return null;
    const k = Math.min(stage.w / size.w, stage.h / size.h);
    const w = size.w * k;
    const h = size.h * k;
    return { w, h, left: (stage.w - w) / 2, top: (stage.h - h) / 2, k };
  }, [size, stage]);

  const edited = overlays.length > 0 || paths.length > 0;

  /** burns text / stickers / drawing into the image; returns the new file */
  const flatten = useCallback(async (): Promise<{ uri: string; w: number; h: number }> => {
    if (!size || !rect || !edited || !canvasRef.current) return { uri, w: size?.w ?? 0, h: size?.h ?? 0 };
    const k = Math.min(1, OUT_MAX_EDGE / Math.max(size.w, size.h));
    const w = Math.round(size.w * k);
    const h = Math.round(size.h * k);
    const out = await captureRef(canvasRef, { format: 'jpg', quality: 0.92, result: 'tmpfile', width: w, height: h });
    return { uri: out, w, h };
  }, [size, rect, edited, uri]);

  const startCrop = useCallback(async () => {
    if (busy) return;
    void HapticFeedback.selection();
    if (edited) {
      // crop works on pixels — bake what's drawn first
      setBusy(true);
      try {
        const f = await flatten();
        setUri(f.uri);
        setSize({ w: f.w, h: f.h });
        setOverlays([]);
        setPaths([]);
      } catch (e) {
        logger.warn('ChatImageEditor', 'flatten before crop failed', e);
      } finally {
        setBusy(false);
      }
    }
    setMode('crop');
  }, [busy, edited, flatten]);

  const applyCrop = useCallback(
    async (crop: { x: number; y: number; w: number; h: number } | null, rotate: number) => {
      if (!size || !rect) return;
      setBusy(true);
      try {
        const actions: ImageManipulator.Action[] = [];
        if (crop) {
          const originX = Math.max(0, Math.round(crop.x / rect.k));
          const originY = Math.max(0, Math.round(crop.y / rect.k));
          actions.push({
            crop: {
              originX,
              originY,
              width: Math.min(size.w - originX, Math.round(crop.w / rect.k)),
              height: Math.min(size.h - originY, Math.round(crop.h / rect.k)),
            },
          });
        }
        if (rotate % 360 !== 0) actions.push({ rotate });
        if (actions.length) {
          const r = await ImageManipulator.manipulateAsync(uri, actions, { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG });
          setUri(r.uri);
          setSize({ w: r.width, h: r.height });
        }
      } catch (e) {
        logger.warn('ChatImageEditor', 'crop failed', e);
      } finally {
        setBusy(false);
        setMode('idle');
      }
    },
    [size, rect, uri],
  );

  const finish = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const f = await flatten();
      onDone({ uri: f.uri, width: f.w, height: f.h });
    } catch (e) {
      logger.warn('ChatImageEditor', 'flatten failed', e);
      onDone({ uri, width: size?.w ?? 0, height: size?.h ?? 0 });
    } finally {
      setBusy(false);
    }
  }, [busy, flatten, onDone, uri, size]);

  const onTextDone = useCallback(
    (text: string, color: string, fontSize: number, bold: boolean, bgStyle: BgStyle) => {
      if (editingId) {
        setOverlays((prev) => prev.map((o) => (o.id === editingId ? { ...o, text, color, fontSize, bold, bgStyle } : o)));
      } else {
        setOverlays((prev) => [
          ...prev,
          { id: `${Date.now()}`, type: 'text', text, color, fontSize, bold, bgStyle, x: 0, y: 0, scale: 1 },
        ]);
      }
      setTextOpen(false);
      setEditingId(null);
    },
    [editingId],
  );

  const onEmoji = useCallback((emoji: string) => {
    setOverlays((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: 'emoji', text: emoji, color: M.text, fontSize: 72, bold: false, bgStyle: 'none', x: 0, y: 0, scale: 1 },
    ]);
    setEmojiOpen(false);
  }, []);

  const stageTop = insets.top + TOP_BAR;
  const stageBottom = insets.bottom + BOTTOM_BAR;
  const showChrome = !textOpen && !emojiOpen;

  return (
    <Modal visible animationType="fade" presentationStyle="overFullScreen" transparent statusBarTranslucent onRequestClose={onCancel}>
      <GestureHandlerRootView style={styles.root}>
        <View
          style={[styles.stage, { top: stageTop, bottom: stageBottom }]}
          onLayout={(e) => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        >
          {rect ? (
            <View
              ref={canvasRef}
              collapsable={false}
              style={{ position: 'absolute', left: rect.left, top: rect.top, width: rect.w, height: rect.h, overflow: 'hidden', backgroundColor: '#000' }}
            >
              <ExpoImage source={{ uri }} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} />
              <DrawingCanvas
                paths={paths}
                color={drawColor}
                strokeWidth={stroke}
                onPathComplete={(p) => setPaths((prev) => [...prev, p])}
                enabled={mode === 'draw'}
              />
              <View style={StyleSheet.absoluteFill} pointerEvents={mode === 'idle' ? 'box-none' : 'none'}>
                {overlays.map((item) => (
                  <DraggableText
                    key={item.id}
                    item={item}
                    onDoubleTap={(id) => {
                      setEditingId(id);
                      setTextOpen(true);
                    }}
                    onDragStateChange={(d, _y, hovering) => {
                      setDragging(d);
                      setTrashHover(d && hovering);
                    }}
                    onRequestDelete={(id) => {
                      setOverlays((prev) => prev.filter((o) => o.id !== id));
                      setDragging(false);
                      setTrashHover(false);
                    }}
                    onCommitPosition={(id, x, y, scale) =>
                      setOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, x, y, scale } : o)))
                    }
                    trashY={trashCenterY(insets.bottom)}
                    canvasH={rect.h}
                    canvasTop={stageTop + rect.top}
                  />
                ))}
              </View>
            </View>
          ) : (
            <ActivityIndicator color={M.text} style={{ flex: 1 }} />
          )}
          {mode === 'crop' && rect ? <CropBox rect={rect} busy={busy} onApply={applyCrop} onCancel={() => setMode('idle')} /> : null}
        </View>

        {/* top bar: close (start), tools (end) — like the send preview */}
        {showChrome && mode === 'idle' ? (
          <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
            <ToolBtn onPress={onCancel} label={T('cancel')}>
              <X size={22} color={M.text} strokeWidth={2} />
            </ToolBtn>
            <View style={styles.tools}>
              <ToolBtn onPress={() => void startCrop()} label={T('crop')}>
                <Crop size={21} color={M.text} strokeWidth={2} />
              </ToolBtn>
              <ToolBtn onPress={() => setEmojiOpen(true)} label={T('sticker')}>
                <Smile size={21} color={M.text} strokeWidth={2} />
              </ToolBtn>
              <ToolBtn
                onPress={() => {
                  setEditingId(null);
                  setTextOpen(true);
                }}
                label={T('text')}
              >
                <Type size={21} color={M.text} strokeWidth={2} />
              </ToolBtn>
              <ToolBtn onPress={() => setMode('draw')} label={T('draw')}>
                <Brush size={21} color={M.text} strokeWidth={2} />
              </ToolBtn>
            </View>
          </View>
        ) : null}

        {/* drawing: done / undo / clear on top, colours + stroke at the bottom */}
        {showChrome && mode === 'draw' ? (
          <>
            <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
              <TouchableOpacity style={styles.donePill} onPress={() => setMode('idle')} activeOpacity={0.8}>
                <GlassFill />
                <Text style={styles.donePillText}>{T('done')}</Text>
              </TouchableOpacity>
              <View style={styles.tools}>
                <ToolBtn onPress={() => setPaths((p) => p.slice(0, -1))} label={T('undo')} disabled={!paths.length}>
                  <Undo2 size={20} color={M.text} strokeWidth={2} />
                </ToolBtn>
                <ToolBtn onPress={() => setPaths([])} label={T('clear')} disabled={!paths.length}>
                  <Trash2 size={20} color={M.text} strokeWidth={2} />
                </ToolBtn>
              </View>
            </View>
            <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 16 }]}>
              <View style={styles.strokeRow}>
                {DRAW_STROKE_WIDTHS.map((sw) => (
                  <TouchableOpacity key={sw} onPress={() => setStroke(sw)} style={[styles.strokeBtn, stroke === sw && styles.strokeBtnActive]}>
                    <View style={{ width: sw * 1.3, height: sw * 1.3, borderRadius: sw * 0.65, backgroundColor: drawColor }} />
                  </TouchableOpacity>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colorRow}>
                {DRAW_COLORS.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setDrawColor(c)}
                    style={[styles.colorDot, { backgroundColor: c }, drawColor === c && styles.colorDotActive]}
                  />
                ))}
              </ScrollView>
            </View>
          </>
        ) : null}

        {/* done — burns the edits in and returns to the send preview */}
        {showChrome && mode === 'idle' ? (
          <View style={[styles.bottomBar, styles.finishRow, { paddingBottom: insets.bottom + 16 }]}>
            <TouchableOpacity style={styles.finishBtn} onPress={() => void finish()} disabled={busy} activeOpacity={0.85}>
              {busy ? <ActivityIndicator color={M.base} /> : <Text style={styles.finishText}>{T('done')}</Text>}
            </TouchableOpacity>
          </View>
        ) : null}

        <TrashZone visible={dragging} hovering={trashHover} bottomOffset={insets.bottom + 24} />

        <TextEditorOverlay
          visible={textOpen}
          initial={editingId ? overlays.find((o) => o.id === editingId) ?? null : null}
          onDone={onTextDone}
          onCancel={() => {
            setTextOpen(false);
            setEditingId(null);
          }}
        />
        <EmojiPickerOverlay visible={emojiOpen} onSelect={onEmoji} onClose={() => setEmojiOpen(false)} />
      </GestureHandlerRootView>
    </Modal>
  );
}

function ToolBtn({ onPress, label, disabled, children }: { onPress: () => void; label: string; disabled?: boolean; children: React.ReactNode }) {
  return (
    <TouchableOpacity
      style={[styles.toolBtn, disabled && { opacity: 0.4 }]}
      onPress={() => {
        void HapticFeedback.selection();
        onPress();
      }}
      disabled={disabled}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <GlassFill />
      {children}
    </TouchableOpacity>
  );
}

/** crop frame with four corner handles over the fitted picture, plus rotate */
function CropBox({
  rect,
  busy,
  onApply,
  onCancel,
}: {
  rect: { w: number; h: number; left: number; top: number };
  busy: boolean;
  onApply: (crop: { x: number; y: number; w: number; h: number } | null, rotate: number) => void;
  onCancel: () => void;
}) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const w = useSharedValue(rect.w);
  const h = useSharedValue(rect.h);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const sw = useSharedValue(0);
  const sh = useSharedValue(0);
  const [rotate, setRotate] = useState(0);
  const W = rect.w;
  const H = rect.h;

  const corner = (cx: 0 | 1, cy: 0 | 1) =>
    Gesture.Pan()
      .onBegin(() => {
        sx.value = x.value;
        sy.value = y.value;
        sw.value = w.value;
        sh.value = h.value;
      })
      .onUpdate((e) => {
        if (cx === 0) {
          const nx = Math.min(Math.max(0, sx.value + e.translationX), sx.value + sw.value - MIN_CROP);
          w.value = sw.value + (sx.value - nx);
          x.value = nx;
        } else {
          w.value = Math.min(Math.max(MIN_CROP, sw.value + e.translationX), W - sx.value);
        }
        if (cy === 0) {
          const ny = Math.min(Math.max(0, sy.value + e.translationY), sy.value + sh.value - MIN_CROP);
          h.value = sh.value + (sy.value - ny);
          y.value = ny;
        } else {
          h.value = Math.min(Math.max(MIN_CROP, sh.value + e.translationY), H - sy.value);
        }
      });

  const boxStyle = useAnimatedStyle(() => ({ left: x.value, top: y.value, width: w.value, height: h.value }));

  const commit = () => {
    const full = x.value < 1 && y.value < 1 && Math.abs(w.value - W) < 1 && Math.abs(h.value - H) < 1;
    onApply(full ? null : { x: x.value, y: y.value, w: w.value, h: h.value }, rotate);
  };

  return (
    <>
      <View style={[StyleSheet.absoluteFill, { left: rect.left, top: rect.top, width: rect.w, height: rect.h }]} pointerEvents="box-none">
        <Animated.View style={[styles.cropBox, boxStyle]} pointerEvents="box-none">
          {/* thirds grid */}
          <View style={[styles.gridV, { left: '33.33%' }]} />
          <View style={[styles.gridV, { left: '66.66%' }]} />
          <View style={[styles.gridH, { top: '33.33%' }]} />
          <View style={[styles.gridH, { top: '66.66%' }]} />
          {([[0, 0], [1, 0], [0, 1], [1, 1]] as const).map(([cx, cy]) => (
            <GestureDetector key={`${cx}${cy}`} gesture={corner(cx, cy)}>
              <View
                hitSlop={14}
                style={[
                  styles.handle,
                  cx === 0 ? { left: -HANDLE / 2 } : { right: -HANDLE / 2 },
                  cy === 0 ? { top: -HANDLE / 2 } : { bottom: -HANDLE / 2 },
                ]}
              />
            </GestureDetector>
          ))}
        </Animated.View>
      </View>
      {/* in the bottom bar's band, under the stage */}
      <View style={[styles.cropBar, { bottom: -BOTTOM_BAR + 28 }]}>
        <TouchableOpacity onPress={onCancel} style={styles.donePill} activeOpacity={0.8}>
          <GlassFill />
          <Text style={styles.donePillText}>{T('cancel')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            void HapticFeedback.selection();
            setRotate((r) => (r + 270) % 360);
          }}
          style={styles.toolBtn}
          accessibilityLabel={T('rotate')}
        >
          <GlassFill />
          <RotateCcw size={21} color={M.text} strokeWidth={2} />
          {rotate ? <Text style={styles.rotateBadge}>{360 - rotate}°</Text> : null}
        </TouchableOpacity>
        {/* glass pills like every other control in the editor */}
        <TouchableOpacity onPress={commit} disabled={busy} style={styles.donePill} activeOpacity={0.8}>
          <GlassFill />
          {busy ? <ActivityIndicator color={M.text} /> : <Text style={[styles.donePillText, { fontWeight: '700' }]}>{T('done')}</Text>}
        </TouchableOpacity>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  // side inset so the crop handles never sit on the screen edge
  stage: { position: 'absolute', left: 16, right: 16 },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tools: { flexDirection: 'row', gap: 10 },
  toolBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  donePill: {
    height: 40,
    minWidth: 76,
    paddingHorizontal: 18,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  donePillText: { color: M.text, fontSize: 15, fontWeight: '600' },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 14, paddingHorizontal: 16 },
  finishRow: { alignItems: 'center' },
  finishBtn: {
    minWidth: 140,
    height: 48,
    paddingHorizontal: 28,
    borderRadius: 24,
    backgroundColor: M.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishText: { color: M.base, fontSize: 16, fontWeight: '700' },
  strokeRow: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  strokeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  strokeBtnActive: { borderWidth: 2, borderColor: M.text },
  colorRow: { gap: 12, paddingHorizontal: 4, alignItems: 'center' },
  colorDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)' },
  colorDotActive: { borderColor: M.text, transform: [{ scale: 1.15 }] },
  cropBox: { position: 'absolute', borderWidth: 2, borderColor: M.text },
  gridV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.5)' },
  gridH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.5)' },
  handle: {
    position: 'absolute',
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE / 2,
    backgroundColor: M.text,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.35)',
  },
  cropBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rotateBadge: { position: 'absolute', bottom: -16, color: M.text, fontSize: 11 },
});
