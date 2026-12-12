import { LiquidGlassView } from '../../ui/liquidGlass';
/** סגנונות של AddStoryFullScreen.tsx — הועברו מקובץ המסך (פריט 52, פיצול קבצים ענקיים). */
import { ROOT_DIR } from '../../../lib/i18n/direction';
import { StyleSheet } from 'react-native';
import { M, SW, SH, GALLERY_THUMB, CAPTURE_SIZE, CAPTURE_RING, PILL_W, PILL_GAP, CHROME_FILL, CHROME_LINE } from './storyEditorParts';
import StaticDesignTokens from '../../../components/ui/DesignTokens';
import { blackAlpha, whiteAlpha } from '../../../components/ui/designTokensStatic';

import { recordRedAlpha } from '../../ui/designTokensStatic';
// with Liquid Glass the glass is the surface — no painted layer under it
const GLASS_TINT = LiquidGlassView ? 'transparent' : whiteAlpha(0.06);

export const s = StyleSheet.create({
  fullFlex: { flex: 1 },
  recordedVideo: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: SW,
    height: SH,
    backgroundColor: M.base,
  },
  recordedVideoFill: {
    width: SW,
    height: SH,
  },
  videoPreviewRoot: {
    overflow: 'visible',
  },
  videoWait: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: M.base,
  },
  root: {
    flex: 1,
    backgroundColor: M.base,
    overflow: 'hidden',
  },

  /* ---- Horizontal swipe strip ---- */
  modeStrip: {
    flexDirection: 'row',
    width: SW * 2,
    height: '100%',
  },
  modePanel: {
    width: SW,
    height: '100%',
  },
  cameraMask: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: M.base,
  },

  /* Chrome overlays sit above background Pans (Android touch isolation). */
  chromeLayer: {
    zIndex: 40,
    elevation: 12,
  },

  /* ---- Camera top ---- */
  cameraTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    zIndex: 40,
    elevation: 12,
  },
  topIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: GLASS_TINT,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CHROME_LINE,
    justifyContent: 'center',
    alignItems: 'center',
  },

  vignetteTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 140,
    zIndex: 5,
  },
  vignetteBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 260,
    zIndex: 5,
  },

  /* ---- Camera bottom ---- */
  cameraBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 40,
    elevation: 12,
  },

  galleryExpanded: {
    backgroundColor: blackAlpha(0.85),
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  galleryGrid: {
    paddingHorizontal: 2,
    paddingTop: 8,
  },
  galleryGridItem: {
    flex: 1 / 3,
    aspectRatio: 0.75,
    margin: 2,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: whiteAlpha(0.05),
  },
  galleryGridImg: {
    width: '100%',
    height: '100%',
  },
  gridVideoTag: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: StaticDesignTokens.colors.overlay,
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
    gap: 2,
  },
  gridVideoDuration: {
    color: M.text,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },

  captureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 32,
  },

  galleryBtn: {
    width: GALLERY_THUMB,
    height: GALLERY_THUMB,
    borderRadius: 12,
    overflow: 'hidden',
    // A quiet frame — the photo inside is the content, not the border
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: whiteAlpha(0.5),
    backgroundColor: CHROME_FILL,
    justifyContent: 'center',
    alignItems: 'center',
  },
  galleryBtnImg: {
    width: '100%',
    height: '100%',
  },

  captureOuter: {
    width: CAPTURE_RING,
    height: CAPTURE_RING,
    borderRadius: CAPTURE_RING / 2,
    borderWidth: 3,
    borderColor: M.text,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 41,
    elevation: 16,
  },
  captureInner: {
    width: CAPTURE_SIZE,
    height: CAPTURE_SIZE,
    borderRadius: CAPTURE_SIZE / 2,
    backgroundColor: M.text,
  },
  // Video mode, not recording yet: red dot inside the ring, like the system camera
  captureVideoIdle: { backgroundColor: M.record },
  lensRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 12 },
  lensChip: {
    minWidth: 36,
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GLASS_TINT,
    overflow: 'hidden',
  },
  lensChipActive: { minWidth: 40, height: 40, borderRadius: 20 },
  lensText: { color: M.text, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  lensTextActive: { color: '#FFD60A', fontSize: 13 },
  kindRow: { alignItems: 'center', marginBottom: 14 },
  // Photo · Video — plain labels over the live preview like the system camera (no second pill under
  // the camera/text switcher; a light glass track also hid the white label in light mode)
  kindTrack: { flexDirection: 'row', gap: 22 },
  kindItem: { height: 30, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  kindItemActive: {},
  kindText: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  kindTextActive: { color: '#FFD60A' },
  recTimerWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 60 },
  recTimer: { backgroundColor: M.record, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  recTimerText: { color: M.text, fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // Recording: the red dot becomes a rounded square — «tap to stop»
  captureRecording: {
    width: 30,
    height: 30,
    borderRadius: 7,
    backgroundColor: M.record,
  },

  flipBtn: {
    width: GALLERY_THUMB,
    height: GALLERY_THUMB,
    borderRadius: GALLERY_THUMB / 2,
    backgroundColor: GLASS_TINT,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CHROME_LINE,
    justifyContent: 'center',
    alignItems: 'center',
  },

  /* ---- Mode switcher overlay ---- */
  modeSwitcherOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 45,
    elevation: 14,
    pointerEvents: 'box-none',
  },
  modeSwitcherTrack: {
    flexDirection: 'row',
    backgroundColor: GLASS_TINT,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CHROME_LINE,
    borderRadius: 19, // pill radius 16 + padding 3
    padding: 3,
    gap: PILL_GAP,
  },
  modeSwitcherHighlight: {
    position: 'absolute',
    top: 3,
    left: 3,
    width: PILL_W,
    height: 32,
    borderRadius: 16,
    backgroundColor: whiteAlpha(0.22),
  },
  modePill: {
    width: PILL_W,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
  },
  modePillText: {
    color: M.text,
    fontSize: 13,
    fontWeight: '600',
    textShadowColor: M.scrim,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },


  /* ---- Text mode ---- */
  textInputArea: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  textBigInput: {
    color: M.text,
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 42,
    minHeight: 80,
    textShadowColor: blackAlpha(0.3),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  textCounter: {
    color: M.controlStrong,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
  textBgPicker: {
    paddingTop: 4,
  },
  textBgScroll: {
    paddingHorizontal: 20,
    gap: 10,
    alignItems: 'center',
  },
  bgDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  bgDotActive: {
    borderColor: M.text,
    borderWidth: 3,
    width: 36,
    height: 36,
    borderRadius: 18,
  },

  /* ---- Preview ---- */
  previewBlurDim: {
    backgroundColor: blackAlpha(0.35),
  },
  // בלי overflow:hidden — חיתוך מעל AVPlayerLayer משאיר וידאו שחור ב-iOS (כמו המצלמה);
  // המדיה והציור כבר בגודל החלון בדיוק
  previewFrame: {
    position: 'absolute',
    left: 0,
    width: SW,
    backgroundColor: M.base,
  },
  // the story frame in the edit stage — rounded like Instagram's
  storyFrameRound: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  overlayLayer: {
    backgroundColor: 'transparent',
    // בזמן גרירה לפח (בתחתית המסך, מתחת לחלון) הטקסט נשאר גלוי
    overflow: 'visible',
    zIndex: 5,
  },
  /** direction:ltr — כמו StoryViewer: Modal לא תמיד מכבד forceRTL. כלים משמאל, חזרה מימין */
  previewTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    direction: ROOT_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  previewTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewTopGrad: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingBottom: 30,
    zIndex: 10,
  },
  previewTopRow: {
    /** כמו StoryViewer progressRow — נועל LTR כדי שהסדר לא יהפוך פעמיים ב-Modal */
    flexDirection: 'row',
    direction: ROOT_DIR,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  toolRail: {
    position: 'absolute',
    left: 14,
    zIndex: 20,
    gap: 10,
    alignItems: 'center',
  },
  previewToolBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: CHROME_FILL,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CHROME_LINE,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewBottomGrad: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 50,
    zIndex: 10,
  },
  sendRow: {
    flexDirection: 'row',
    direction: ROOT_DIR,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  // «Share» — the same card-coloured pill as the story viewer's reactions bar and viewers button
  sharePill: {
    height: 48,
    paddingHorizontal: 22,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sharePillText: { fontSize: 16, lineHeight: 21, fontWeight: '600' },

  /* ---- Drawing mode ---- */
  drawTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 12,
    zIndex: 25,
  },
  drawIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: GLASS_TINT,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CHROME_LINE,
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 4,
  },
  drawDonePill: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: CHROME_FILL,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CHROME_LINE,
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 4,
  },
  drawDoneText: {
    color: M.text,
    fontSize: 15,
    fontWeight: '600',
  },
  drawBottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 25,
    paddingTop: 12,
    backgroundColor: StaticDesignTokens.colors.onMedia.scrimMedium,
  },
  drawStrokeRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 10,
  },
  strokeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: whiteAlpha(0.1),
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: whiteAlpha(0.15),
  },
  strokeBtnActive: {
    backgroundColor: whiteAlpha(0.22),
    borderColor: M.text,
  },
  drawColorScroll: {
    paddingHorizontal: 16,
    gap: 10,
    alignItems: 'center',
  },
  drawColorDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: whiteAlpha(0.25),
  },
  drawColorDotActive: {
    borderColor: M.text,
    borderWidth: 3,
    transform: [{ scale: 1.18 }],
  },

  /* ---- Trash drop zone ---- */
  trashZone: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 28,
  },
  trashCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: StaticDesignTokens.colors.overlay,
    borderWidth: 2,
    borderColor: whiteAlpha(0.3),
    justifyContent: 'center',
    alignItems: 'center',
  },
  trashCircleActive: {
    backgroundColor: recordRedAlpha(0.85),
    borderColor: M.text,
    transform: [{ scale: 1.15 }],
  },
  trashHint: {
    color: M.text,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
    textShadowColor: M.scrimStrong,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },

  /* ---- Upload overlay ---- */
});
