import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '../ui/DesignTokens';
import { GlassBackdrop, HAS_LIQUID_GLASS, glassBg } from '../ui/GlassBackdrop';
import { APP_LAYOUT } from '../ui/appLayout';
import { APP_TYPE } from '../ui/appType';
import { HapticFeedback } from '../../utils/hapticFeedback';

const AREA_H = 316;
/** גובה המדרגה הנמוכה — מספיק למספר + שם בשתי שורות */
// tall enough for number + label even with a larger system text size (the lowest step clipped «צעדים ראשונים»)
const STEP_H = 82;
const MARKER = 40;
/** מרווח בין ראש המדרגה לדגל */
const FLAG_GAP = 10;
const SPRING = { damping: 22, stiffness: 150, mass: 0.8, overshootClamping: true };

/** צבע לכל רמה: 1 — צבע הערכה, 2 — תכלת, 3 — ירוק, 4 — זהב (null = צבע הטקסט של הערכה) */
// a colour per level, as a month ago (back by request): 1 the theme's CTA colour · 2 light blue · 3 green · 4 deep gold
const LEVEL_COLORS: (string | null)[] = [null, '#64B5F6', '#34C759', '#E0B030'];
/** טקסט על רמה צבעונית — כהה (קריא על תכלת/ירוק/זהב בשתי הערכות) */
const ON_LEVEL_TEXT = '#111111';

type Option = { label: string; value: string; description?: string };

/** שם קצר על המדרגה עצמה (התווית המלאה מופיעה מתחת) */
const SHORT_LABELS: Record<string, string> = {
  first_steps: i18n.t('auto.components__onboarding__ExperienceStairs.s1'),
  beginner: i18n.t('auto.components__onboarding__ExperienceStairs.s2'),
  intermediate: i18n.t('auto.components__onboarding__ExperienceStairs.s3'),
  advanced: i18n.t('auto.components__onboarding__ExperienceStairs.s4'),
};

/** מדרגה לחיצה — מתכווצת במגע, ו«פועמת» פעם אחת בכניסה כרמז שאפשר ללחוץ */
function Step({
  index,
  reached,
  selected,
  shortLabel,
  label,
  onPress,
  hintDelay,
}: {
  index: number;
  reached: boolean;
  selected: boolean;
  shortLabel: string;
  label: string;
  onPress: () => void;
  hintDelay: number | null;
}) {
  const tokens = useDesignTokens();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (hintDelay == null) return;
    scale.value = withDelay(
      hintDelay,
      withSequence(withTiming(1.03, { duration: 200 }), withTiming(1, { duration: 220 })),
    );
  }, [hintDelay, scale]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const levelColor = LEVEL_COLORS[index] ?? null;
  const fill = levelColor ?? tokens.colors.text.primary;
  const fg = reached ? (levelColor ? ON_LEVEL_TEXT : tokens.colors.text.inverse) : tokens.colors.text.primary;

  return (
    <Animated.View style={[{ flex: 1 }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          scale.value = withTiming(0.97, { duration: 90 });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: 140 });
        }}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={label}
        style={[
          styles.step,
          {
            // Liquid Glass: the step is glass, tinted in its level's colour once reached
            backgroundColor: reached ? glassBg(fill) : glassBg(tokens.colors.background.cardSolid),
            borderColor: HAS_LIQUID_GLASS ? 'transparent' : reached ? 'transparent' : tokens.colors.border.divider,
            overflow: 'hidden',
          },
        ]}
      >
        <GlassBackdrop interactive radius={14} tint={reached ? `${fill}D9` : undefined} />
        <Text style={[styles.stepNum, { color: fg }]} maxFontSizeMultiplier={1.2}>{index + 1}</Text>
        {/* one line, shrinks to fit — two lines («צעדים ראשונים») overflowed the lowest step */}
        <Text style={[styles.stepLabel, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2}>
          {shortLabel}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

type Props = {
  options: Option[];
  value: string;
  onChange: (v: string) => void;
};

/**
 * רמת ניסיון כ«מדרגות טיפוס»: מדרגות עולות באלכסון (RTL — מימין-למטה לשמאל-למעלה),
 * לחיצה על מדרגה מקפיצה אליה דגל בקשת, והמדרגות שמתחת מתמלאות.
 */
export function ExperienceStairs({ options, value, onChange }: Props) {
  const tokens = useDesignTokens();
  const count = options.length;
  const initial = Math.max(0, options.findIndex((o) => o.value === value));
  const [index, setIndex] = useState(initial);
  const [areaW, setAreaW] = useState(0);

  const stepW = areaW > 0 ? areaW / count : 0;
  const rise = (AREA_H - STEP_H - MARKER - FLAG_GAP) / Math.max(1, count - 1);
  /** מיקום מדרגה i: right מהקצה הימני, bottom מהתחתית */
  const stepPos = (i: number) => ({ right: i * stepW, bottom: i * rise });

  const mx = useSharedValue(0);
  const my = useSharedValue(0);
  const hop = useSharedValue(0);

  useEffect(() => {
    if (!value && options[0]) onChange(options[0].value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!stepW) return;
    const p = stepPos(index);
    mx.value = withSpring(p.right + stepW / 2 - MARKER / 2, SPRING);
    my.value = withSpring(p.bottom + STEP_H + FLAG_GAP, SPRING);
    // קשת קפיצה בזמן המעבר
    hop.value = withSequence(withTiming(-12, { duration: 180 }), withTiming(0, { duration: 220 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, stepW]);

  const markerStyle = useAnimatedStyle(() => ({
    right: mx.value,
    bottom: my.value,
    transform: [{ translateY: hop.value }],
  }));

  const pick = (i: number) => {
    if (i === index) return;
    void HapticFeedback.selection();
    setIndex(i);
    onChange(options[i].value);
  };

  const current = options[index];

  return (
    <View style={styles.wrap}>
      <View
        style={styles.area}
        collapsable={false}
        onLayout={(e: LayoutChangeEvent) => setAreaW(e.nativeEvent.layout.width)}
      >
        {stepW > 0
          ? options.map((o, i) => {
              const p = stepPos(i);
              const reached = i <= index;
              return (
                <Animated.View
                  key={o.value}
                  entering={FadeInUp.delay(250 + i * 90).duration(360)}
                  style={[styles.stepWrap, { right: p.right, bottom: 0, width: stepW - 6, height: p.bottom + STEP_H }]}
                >
                  <Step
                    index={i}
                    reached={reached}
                    selected={i === index}
                    shortLabel={SHORT_LABELS[o.value] ?? o.label}
                    label={o.label}
                    onPress={() => pick(i)}
                    hintDelay={i > index ? 750 + (i - index) * 160 : null}
                  />
                </Animated.View>
              );
            })
          : null}

        {stepW > 0 ? (
          <Animated.View pointerEvents="none" style={[styles.marker, markerStyle]}>
            <View style={[styles.markerDot, { backgroundColor: glassBg(LEVEL_COLORS[index] ?? tokens.colors.text.primary), overflow: 'hidden' }]}>
              <GlassBackdrop radius={999} tint={`${LEVEL_COLORS[index] ?? tokens.colors.text.primary}D9`} />
              <Ionicons
                name="flag"
                size={20}
                color={LEVEL_COLORS[index] ? ON_LEVEL_TEXT : tokens.colors.text.inverse}
              />
            </View>
          </Animated.View>
        ) : null}
      </View>

      <View style={styles.textBlock}>
        <Animated.Text
          key={`l-${current?.value}`}
          entering={FadeIn.duration(200)}
          style={[styles.label, { color: tokens.colors.text.primary }]}
        >
          {current?.label}
        </Animated.Text>
        {current?.description ? (
          <Animated.Text
            key={`d-${current.value}`}
            entering={FadeIn.duration(200)}
            style={[styles.desc, { color: tokens.colors.text.secondary }]}
          >
            {current.description}
          </Animated.Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: APP_LAYOUT.componentGap + 4,
  },
  area: {
    height: AREA_H,
  },
  stepWrap: {
    position: 'absolute',
    justifyContent: 'flex-start',
  },
  step: {
    // מדרגה = עמוד מלא מהקרקע עד גובה המדרגה
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 10,
    paddingHorizontal: 6,
    gap: 4,
  },
  stepLabel: {
    alignSelf: 'stretch',
    fontSize: APP_TYPE.caption.fontSize,
    lineHeight: APP_TYPE.caption.lineHeight,
    fontWeight: APP_TYPE.caption.fontWeight,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  hintRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: -APP_LAYOUT.stackGapSmall,
  },
  hint: {
    fontSize: APP_TYPE.cardSubtitle.fontSize,
    lineHeight: APP_TYPE.cardSubtitle.lineHeight,
    writingDirection: TEXT_DIR,
  },
  stepNum: {
    fontSize: APP_TYPE.cardTitle.fontSize,
    lineHeight: APP_TYPE.cardTitle.lineHeight,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
    textAlign: 'center',
  },
  marker: {
    position: 'absolute',
    width: MARKER,
    height: MARKER,
  },
  markerDot: {
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    alignItems: 'center',
    gap: APP_LAYOUT.stackGapSmall,
    minHeight: 76,
  },
  label: {
    fontSize: APP_TYPE.sectionTitle.fontSize,
    lineHeight: APP_TYPE.sectionTitle.lineHeight,
    fontWeight: APP_TYPE.sectionTitle.fontWeight,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  desc: {
    fontSize: APP_TYPE.cardBody.fontSize,
    lineHeight: APP_TYPE.cardBody.lineHeight,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
});
