import { IS_RTL_UI } from '../../lib/i18n/direction';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View, type LayoutChangeEvent, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  interpolateColor,
  withDelay,
  withSequence,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { PURE_WHITE } from './designTokensStatic';
/**
 * מספר דולרי שמתעדכן כולו ב-UI thread (בלי React בזמן גרירה), כמו InsiderWave:
 * כל משבצת מחזיקה רק שני תווים (הנוכחי והקודם). ספרה שמשתנה גולשת פנימה עם דהייה קצרה
 * בכיוון השינוי (עלייה מלמטה, ירידה מלמעלה); הישנה יוצאת. פסיקים/$ מתחלפים בלי תנועה.
 * פורמט $1,234,567 קבוע (לא «US$»).
 */

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
/** משך מעבר ספרה — רגוע מספיק כדי לקרוא, בלי «ריצה» */
const SWAP_MS = 240;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
/** כמה מגובה השורה הספרה גולשת */
const TRAVEL = 0.5;
/** צבע חזק: מחזיק רגע בצבע מלא ואז דועך לצבע הרגיל */
const TINT_IN_MS = 140;
const TINT_HOLD_MS = 220;
const TINT_FADE_MS = 650;
/**
 * «מושן בלר» מקורב: בזמן תנועה שני עותקי רפאים חלשים נגררים מאחורי הספרה בכיוון התנועה,
 * והספרה נמתחת מעט אנכית. שיא באמצע המעבר, אפס בעצירה (טקסט ב-RN לא תומך בבלר כיווני אמיתי).
 */
const BLUR_GHOSTS = [
  { offset: 0.11, opacity: 0.38 },
  { offset: 0.22, opacity: 0.16 },
] as const;
const BLUR_STRETCH = 0.14;

function formatUsd(v: number, decimals: number, symbol: string = '$'): string {
  'worklet';
  const scale = Math.pow(10, decimals);
  const scaled = Math.round(Math.abs(v) * scale);
  const n = Math.floor(scaled / scale);
  const digits = String(n);
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  if (decimals > 0) {
    let frac = String(scaled - n * scale);
    while (frac.length < decimals) frac = '0' + frac;
    out += '.' + frac;
  }
  return (v < 0 && scaled > 0 ? '-' : '') + symbol + out;
}
function formatUsdJs(v: number, decimals: number, symbol: string = '$'): string {
  return formatUsd(v, decimals, symbol);
}

/** רוחב תו לפי סוג: [ספרה, פסיק, $, מינוס, נקודה] */
const MEASURE_CHARS = ['0', ',', '$', '-', '.'] as const;
const measureCharsFor = (symbol: string) => ['0', ',', symbol, '-', '.'];

type Props = {
  /** ערך בזמן גרירה (UI thread) */
  scrubValue: SharedValue<number>;
  /** 1 בזמן גרירה */
  scrubActive: SharedValue<number>;
  /** ערך במנוחה (JS) */
  value: number;
  style: TextStyle;
  /** צבע ספרה שעלתה / ירדה (מלא, ואז דועך לצבע הבסיס) */
  upColor?: string;
  downColor?: string;
  /** ספרות אחרי הנקודה (מחיר מניה: 2; שווי תיק: 0) */
  decimals?: number;
  /** סמל המטבע ($ / ₪ / €) — ברירת מחדל $ */
  symbol?: string;
};

export function MotionNumber({ scrubValue, scrubActive, value: rawValue, style, upColor, downColor, decimals = 0, symbol = '$' }: Props) {
  // NaN / Infinity would print «$NaN.NaN» across the slots
  const value = Number.isFinite(rawValue) ? rawValue : 0;
  const restSV = useSharedValue(value);
  useEffect(() => {
    restSV.value = value;
  }, [value, restSV]);

  // כיוון השינוי האחרון: 1 עלייה, -1 ירידה
  const dir = useSharedValue(1);
  const text = useSharedValue(formatUsdJs(value, decimals, symbol));
  useAnimatedReaction(
    () => {
      const active = scrubActive.value ? 1 : 0;
      return { active, v: active ? scrubValue.value : restSV.value };
    },
    (next, prev) => {
      if (prev != null && next.v !== prev.v) dir.value = next.v > prev.v ? 1 : -1;
      text.value = formatUsd(next.v, decimals, symbol);
    }
  );

  const lineH = style.lineHeight ?? Math.round((style.fontSize ?? 32) * 1.2);
  const glyphStyle: TextStyle = useMemo(
    () => ({
      color: style.color,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      fontFamily: style.fontFamily,
      letterSpacing: style.letterSpacing,
      lineHeight: lineH,
      height: lineH,
      fontVariant: ['tabular-nums'],
      includeFontPadding: false,
      padding: 0,
      margin: 0,
      textAlign: 'center',
    }),
    [style.color, style.fontSize, style.fontWeight, style.fontFamily, style.letterSpacing, lineH]
  );

  // רוחב ספרה / פסיק / $ / מינוס — נמדד פעם אחת
  const [widths, setWidths] = useState<number[] | null>(null);
  const widthsSV = useSharedValue<number[]>(MEASURE_CHARS.map(() => 0));
  const measured = useMemo(() => MEASURE_CHARS.map(() => 0), [glyphStyle]);
  const onMeasure = useCallback(
    (i: number) => (e: LayoutChangeEvent) => {
      measured[i] = e.nativeEvent.layout.width;
      // a digit narrower than a third of the font size is a bad measurement (mid-layout) — wait for the real one,
      // otherwise every slot clips its glyph to a sliver («$ ' ( ( ( (»)
      const minDigit = (style.fontSize ?? 32) * 0.33;
      if (measured.every((w) => w > 0) && measured[0] >= minDigit) {
        // the table goes to the UI thread before the slots render (they read it on mount)
        widthsSV.value = [...measured];
        setWidths([...measured]);
      }
    },
    [measured, widthsSV, style.fontSize]
  );
  useEffect(() => {
    if (widths) widthsSV.value = widths;
  }, [widths, widthsSV]);

  // משבצות קבועות: מספיק לערך הנוכחי ולגדילה ×1000
  const slots = Math.max(6, formatUsdJs(Math.abs(value) * 1000 + 1, decimals, symbol).length);

  return (
    <View style={styles.row} pointerEvents="none" accessibilityRole="text" accessibilityLabel={formatUsdJs(value, decimals, symbol)}>
      {widths ? (
        Array.from({ length: slots }, (_, k) => (
          <Slot
            key={k}
            fromRight={slots - 1 - k}
            text={text}
            dir={dir}
            widths={widthsSV}
            lineH={lineH}
            glyphStyle={glyphStyle}
            baseColor={typeof style.color === 'string' ? style.color : PURE_WHITE}
            upColor={upColor}
            downColor={downColor}
          />
        ))
      ) : (
        <Text style={glyphStyle}>{formatUsdJs(value, decimals, symbol)}</Text>
      )}
      <View style={styles.measure}>
        {measureCharsFor(symbol).map((c, i) => (
          <Text key={c} style={glyphStyle} onLayout={onMeasure(i)}>
            {c}
          </Text>
        ))}
      </View>
    </View>
  );
}

const Slot = React.memo(function Slot({
  fromRight,
  text,
  dir,
  widths,
  lineH,
  glyphStyle,
  baseColor,
  upColor,
  downColor,
}: {
  baseColor: string;
  upColor?: string;
  downColor?: string;
  fromRight: number;
  text: SharedValue<string>;
  dir: SharedValue<number>;
  widths: SharedValue<number[]>;
  lineH: number;
  glyphStyle: TextStyle;
}) {
  const charOf = (s: string) => {
    'worklet';
    const i = s.length - 1 - fromRight;
    return i >= 0 ? s[i] : '';
  };
  const widthOf = (c: string) => {
    'worklet';
    if (!c) return 0;
    const ws = widths.value;
    if (c === ',') return ws[1];
    if (c === '$' || c === '₪' || c === '€' || c === '£') return ws[2];
    if (c === '-') return ws[3];
    if (c === '.') return ws[4];
    return ws[0];
  };

  // «הפחתת תנועה» במערכת — בלי מושן בלר
  const blur = !useReducedMotion();
  const first = charOf(text.value);
  const cur = useSharedValue(first);
  const prev = useSharedValue('');
  const p = useSharedValue(1);
  const slideDir = useSharedValue(1);
  const w = useSharedValue(widthOf(first));
  // ציר צבע אחד: -1 אדום מלא, 0 צבע בסיס, 1 ירוק מלא — מעברים רציפים גם כשהכיוון מתחלף
  const tint = useSharedValue(0);

  /**
   * גלגול רגוע: ספרה לא נקטעת באמצע — מסיימת את המעבר שלה ורק אז עוברת לערך העדכני
   * (מדלגת על הערכים שבדרך). בגרירה מהירה המונה לא «רץ» על כל סנאפשוט,
   * וכשהסמן נעצר הספרות נוחתות על הערך של הנקודה.
   */
  useAnimatedReaction(
    // the width table is read here too: a slot mounted before the table arrived (width 0) gets its real width
    // as soon as it lands — otherwise an unchanged value stayed clipped to slivers («$ ' ( ( ( (»)
    () => ({ next: charOf(text.value), idle: p.value >= 1, digitW: widths.value[0] }),
    ({ next, idle }) => {
      if (!idle) return;
      const before = cur.value;
      if (next === before) {
        w.value = widthOf(next);
        return;
      }
      const isDigit = next >= '0' && next <= '9';
      const wasDigit = before >= '0' && before <= '9';
      prev.value = before;
      cur.value = next;
      slideDir.value = dir.value;
      // רוחב משתנה (1 ↔ 0, פסיק חדש) — מחליק במקום לקפוץ
      w.value = w.value > 0 ? withTiming(widthOf(next), { duration: SWAP_MS, easing: EASE }) : widthOf(next);
      if (isDigit && wasDigit) {
        p.value = 0;
        p.value = withTiming(1, { duration: SWAP_MS, easing: EASE });
        // ספרה ששינתה צבע מלא בכיוון שלה, מחזיקה רגע ודועכת
        tint.value = withSequence(
          withTiming(dir.value > 0 ? 1 : -1, { duration: TINT_IN_MS, easing: Easing.out(Easing.quad) }),
          withDelay(TINT_HOLD_MS, withTiming(0, { duration: TINT_FADE_MS, easing: Easing.inOut(Easing.quad) }))
        );
      } else {
        p.value = 1;
      }
    }
  );

  const curProps = useAnimatedProps(() => ({ text: cur.value, defaultValue: cur.value }) as never);
  const prevProps = useAnimatedProps(() => ({ text: prev.value, defaultValue: prev.value }) as never);

  const slotStyle = useAnimatedStyle(() => ({ width: w.value }));
  // עלייה: החדשה נכנסת מלמטה והישנה יוצאת למעלה; ירידה — הפוך
  const inStyle = useAnimatedStyle(() => ({
    color:
      upColor && downColor
        ? interpolateColor(tint.value, [-1, 0, 1], [downColor, baseColor, upColor])
        : baseColor,
    opacity: p.value,
    transform: [
      { translateY: slideDir.value * lineH * TRAVEL * (1 - p.value) },
      { scaleY: 1 + (blur ? BLUR_STRETCH * 4 * p.value * (1 - p.value) : 0) },
    ],
  }));
  const outStyle = useAnimatedStyle(() => {
    const speed = blur ? 4 * p.value * (1 - p.value) : 0;
    return {
      opacity: 1 - p.value,
      transform: [
        { translateY: -slideDir.value * lineH * TRAVEL * p.value },
        { scaleY: 1 + BLUR_STRETCH * speed },
      ],
    };
  });
  // עותקי הרפאים של הספרה הנכנסת — מאחוריה בכיוון התנועה (עולה → מתחתיה)
  const ghost0Style = useAnimatedStyle(() => {
    const speed = 4 * p.value * (1 - p.value);
    const g = BLUR_GHOSTS[0];
    return {
      color:
        upColor && downColor
          ? interpolateColor(tint.value, [-1, 0, 1], [downColor, baseColor, upColor])
          : baseColor,
      opacity: speed * g.opacity,
      transform: [{ translateY: slideDir.value * lineH * (TRAVEL * (1 - p.value) + g.offset * speed) }],
    };
  });
  const ghost1Style = useAnimatedStyle(() => {
    const speed = 4 * p.value * (1 - p.value);
    const g = BLUR_GHOSTS[1];
    return {
      color:
        upColor && downColor
          ? interpolateColor(tint.value, [-1, 0, 1], [downColor, baseColor, upColor])
          : baseColor,
      opacity: speed * g.opacity,
      transform: [{ translateY: slideDir.value * lineH * (TRAVEL * (1 - p.value) + g.offset * speed) }],
    };
  });
  const ghost0Props = useAnimatedProps(() => ({ text: cur.value, defaultValue: cur.value }) as never);
  const ghost1Props = useAnimatedProps(() => ({ text: cur.value, defaultValue: cur.value }) as never);

  const common = {
    editable: false,
    caretHidden: true,
    contextMenuHidden: true,
    scrollEnabled: false,
    underlineColorAndroid: 'transparent',
  } as const;

  return (
    <Animated.View style={[styles.slot, { height: lineH }, slotStyle]}>
      {blur ? (
        <>
          <AnimatedTextInput {...common} defaultValue={first} animatedProps={ghost1Props} style={[glyphStyle, styles.abs, ghost1Style]} />
          <AnimatedTextInput {...common} defaultValue={first} animatedProps={ghost0Props} style={[glyphStyle, styles.abs, ghost0Style]} />
        </>
      ) : null}
      <AnimatedTextInput {...common} defaultValue="" animatedProps={prevProps} style={[glyphStyle, styles.abs, outStyle]} />
      <AnimatedTextInput {...common} defaultValue={first} animatedProps={curProps} style={[glyphStyle, styles.abs, inStyle]} />
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  // הספרות תמיד LTR; הצמדה לצד תחילת הקריאה — ימין בעברית, שמאל באנגלית
  row: {
    flexDirection: 'row',
    direction: 'ltr',
    justifyContent: IS_RTL_UI ? 'flex-end' : 'flex-start',
    alignSelf: 'stretch',
  },
  slot: {
    overflow: 'hidden',
  },
  abs: {
    position: 'absolute',
    top: 0,
    left: -20,
    right: -20,
  },
  measure: {
    position: 'absolute',
    opacity: 0,
    flexDirection: 'row',
    top: 0,
    left: 0,
    width: 4000,
  },
});
