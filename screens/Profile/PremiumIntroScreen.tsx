/**
 * Premium intro — the cinematic beat between «Join Premium» and the plans page.
 *
 * Always dark (a stage, whatever the theme). The hero is a collage of real product moments in Liquid Glass —
 * a live trading-room message, an insider buy, an Academy lesson, the trading journal — dealt in over the
 * big bull & bear mark, then drifting slowly. Title and button rise in after.
 * The CTA replaces this screen with SubscriptionPlans, so back from the plans returns to where the user was.
 */
import i18n from '../../lib/i18n';
import React, { useEffect } from 'react';
import { Dimensions, Pressable, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  Keyframe,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { LiquidGlassView } from '../../components/ui/liquidGlass';
import { IS_RTL_UI, ROOT_DIR } from '../../lib/i18n/direction';
import { TEXT_DIR } from '../../lib/i18n/language';
import { HapticFeedback } from '../../utils/hapticFeedback';

const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');

// The stage — fixed dark palette, the brand green is the only colour
const STAGE = '#050706';
const INK = '#F4F7F5';
const INK_2 = 'rgba(244,247,245,0.64)';
const INK_3 = 'rgba(244,247,245,0.40)';
const HAIR = 'rgba(244,247,245,0.08)';
const GREEN = '#00E654';
const RED = '#FF5A5F';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const HERO_H = 380;
const CARD_GAP = 12;
const TEXT_START: 'left' | 'right' = IS_RTL_UI ? 'right' : 'left';
const ROW = IS_RTL_UI ? 'row-reverse' : 'row';

const k = (key: string) => i18n.t(`auto.screens__Profile__PremiumIntroScreen.${key}`);

// The collage: four cards in two staggered columns — no overlap (glass on glass turns milky)
type CardKey = 'room' | 'insider' | 'academy' | 'journal';
const COLLAGE: Array<{ key: CardKey; side: 'left' | 'right'; top: number; rotate: number; amp: number }> = [
  { key: 'room', side: 'right', top: 8, rotate: 2.5, amp: 5 },
  { key: 'insider', side: 'left', top: 34, rotate: -3, amp: -6 },
  { key: 'academy', side: 'right', top: 196, rotate: -2, amp: -5 },
  { key: 'journal', side: 'left', top: 218, rotate: 3, amp: 6 },
];

const deal = (i: number, rotate: number) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 46 }, { rotate: '0deg' }, { scale: 0.9 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }, { rotate: `${rotate}deg` }, { scale: 1 }], easing: EASE_OUT },
  })
    .duration(640)
    .delay(260 + i * 130);

function Glass({ radius, children, style }: { radius: number; children?: React.ReactNode; style?: object }) {
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      {LiquidGlassView ? (
        <LiquidGlassView
          pointerEvents="none"
          glassEffectStyle="regular"
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      ) : (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: radius, backgroundColor: 'rgba(28,32,30,0.92)', borderWidth: 1, borderColor: HAIR },
          ]}
        />
      )}
      {children}
    </View>
  );
}

function CardHeader({ icon, label, live }: { icon: keyof typeof Ionicons.glyphMap; label: string; live?: boolean }) {
  return (
    <View style={styles.cardHead}>
      <Ionicons name={icon} size={14} color={INK_2} />
      <Text style={styles.cardHeadText} numberOfLines={1}>
        {label}
      </Text>
      {live ? (
        <View style={styles.liveRow}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>LIVE</Text>
        </View>
      ) : null}
    </View>
  );
}

/** One product moment — what the feature looks like inside the app */
function CardBody({ which }: { which: CardKey }) {
  if (which === 'room') {
    return (
      <>
        <CardHeader icon="people-outline" label={k('roomLabel')} live />
        <View style={styles.msgRow}>
          <View style={styles.msgAvatar}>
            <Image source={MARK} style={{ width: 18, height: 14 }} contentFit="contain" tintColor={STAGE} />
          </View>
          <View style={styles.msgBubble}>
            <Text style={styles.msgText} numberOfLines={3}>
              {k('roomMsg')}
            </Text>
          </View>
        </View>
      </>
    );
  }
  if (which === 'insider') {
    return (
      <>
        <CardHeader icon="eye-outline" label={k('insLabel')} />
        <View style={styles.insRow}>
          <Text style={styles.ticker}>NVDA</Text>
          <View style={styles.buyChip}>
            <Text style={styles.buyText}>{k('insBuy')}</Text>
          </View>
        </View>
        <Text style={[styles.bigFigure, { color: GREEN }]}>$2.4M</Text>
        <Text style={styles.caption} numberOfLines={1}>
          {k('insWho')}
        </Text>
      </>
    );
  }
  if (which === 'academy') {
    return (
      <>
        <CardHeader icon="school-outline" label={k('acaLabel')} />
        <Text style={styles.courseTitle} numberOfLines={2}>
          {k('acaCourse')}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, IS_RTL_UI ? { right: 0 } : { left: 0 }]} />
        </View>
        <Text style={styles.caption} numberOfLines={1}>
          {k('acaLesson')}
        </Text>
      </>
    );
  }
  const bars = [0.35, 0.55, -0.25, 0.7, 0.45, -0.15, 0.9];
  return (
    <>
      <CardHeader icon="book-outline" label={k('jrnLabel')} />
      <Text style={[styles.bigFigure, { color: GREEN }]}>+8.2%</Text>
      <View style={styles.bars}>
        {bars.map((b, i) => (
          <View
            key={i}
            style={[styles.bar, { height: 4 + Math.abs(b) * 22, backgroundColor: b >= 0 ? GREEN : RED, opacity: b >= 0 ? 0.9 : 0.8 }]}
          />
        ))}
      </View>
      <Text style={styles.caption} numberOfLines={1}>
        {k('jrnMonth')}
      </Text>
    </>
  );
}

function CollageCard({ index, width, drift }: { index: number; width: number; drift: SharedValue<number> }) {
  const c = COLLAGE[index];
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: c.amp * (drift.get() * 2 - 1) }] }));
  return (
    <Animated.View style={[styles.cardSlot, { top: c.top, width }, c.side === 'left' ? { left: 18 } : { right: 18 }, float]}>
      <Animated.View entering={deal(index, c.rotate)}>
        <Glass radius={22} style={styles.card}>
          <CardBody which={c.key} />
        </Glass>
      </Animated.View>
    </Animated.View>
  );
}

export default function PremiumIntroScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const width = Dimensions.get('window').width;
  const cardW = (width - 36 - CARD_GAP) / 2;

  const drift = useSharedValue(0.5);
  const breathe = useSharedValue(0);

  useEffect(() => {
    void HapticFeedback.navigate();
    if (reduceMotion) return;
    const loop = (ms: number) =>
      withRepeat(
        withSequence(
          withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: ms, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
      );
    drift.set(withDelay(1100, loop(2600)));
    breathe.set(withDelay(600, loop(3400)));
    return () => {
      cancelAnimation(drift);
      cancelAnimation(breathe);
    };
  }, [reduceMotion]);

  const markStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + breathe.get() * 0.04 }],
    opacity: 0.85 + breathe.get() * 0.15,
  }));

  const close = () => {
    void HapticFeedback.navigate();
    navigation.goBack();
  };
  const choosePlan = () => {
    void HapticFeedback.press();
    navigation.replace('SubscriptionPlans');
  };

  const rise = (i: number) => FadeInDown.duration(520).delay(900 + i * 90).easing(EASE_OUT);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 16 }]}
      >
        {/* Hero — the bull & bear behind, the product in glass over it */}
        <View style={[styles.hero, { width }]}>
          <Animated.View entering={FadeIn.duration(900)} style={styles.markWrap} pointerEvents="none">
            <Animated.View style={markStyle}>
              <Image source={MARK} style={styles.bigMark} contentFit="contain" tintColor={GREEN} />
            </Animated.View>
          </Animated.View>
          {COLLAGE.map((_, i) => (
            <CollageCard key={i} index={i} width={cardW} drift={drift} />
          ))}
        </View>

        <Animated.View entering={rise(0)} style={styles.titleBlock}>
          <Text style={styles.title}>{k('title')}</Text>
          <Text style={styles.subtitle}>{k('sub')}</Text>
        </Animated.View>

        <View style={{ flex: 1, minHeight: 24 }} />

        <Animated.View entering={rise(1)} style={styles.ctaBlock}>
          <TouchableOpacity onPress={choosePlan} activeOpacity={0.85} accessibilityRole="button" style={styles.cta}>
            <Text style={styles.ctaText}>{k('cta')}</Text>
          </TouchableOpacity>
          <Text style={styles.footnote}>{k('foot')}</Text>
        </Animated.View>
      </ScrollView>

      {/* Close — on the reading-start side, like the other sheets' close */}
      <Pressable
        onPress={close}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={k('close')}
        style={[styles.close, { top: insets.top + 8 }, IS_RTL_UI ? { right: 16 } : { left: 16 }]}
      >
        <Glass radius={22} style={styles.closeInner}>
          <Ionicons name="close" size={22} color={INK} />
        </Glass>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STAGE },
  scroll: { flexGrow: 1, direction: ROOT_DIR },
  hero: { height: HERO_H, alignSelf: 'center' },
  markWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  bigMark: { width: 300, height: 300 * (158 / 215) },
  cardSlot: { position: 'absolute' },
  card: { padding: 14, gap: 8 },
  cardHead: { flexDirection: ROW, alignItems: 'center', gap: 6 },
  cardHeadText: {
    flexShrink: 1,
    color: INK_2,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    writingDirection: TEXT_DIR,
  },
  liveRow: { flexDirection: ROW, alignItems: 'center', gap: 4, marginLeft: IS_RTL_UI ? 0 : 'auto', marginRight: IS_RTL_UI ? 'auto' : 0 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: GREEN },
  liveText: { color: GREEN, fontSize: 10, lineHeight: 13, fontWeight: '700', letterSpacing: 0.5 },
  msgRow: { flexDirection: ROW, alignItems: 'flex-end', gap: 8 },
  msgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgBubble: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: 'rgba(244,247,245,0.12)',
  },
  msgText: { color: INK, fontSize: 13, lineHeight: 18, textAlign: TEXT_START, writingDirection: TEXT_DIR },
  insRow: { flexDirection: ROW, alignItems: 'center', gap: 8 },
  ticker: { color: INK, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  buyChip: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: 'rgba(0,230,84,0.16)' },
  buyText: { color: GREEN, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  bigFigure: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: TEXT_START,
  },
  caption: { color: INK_3, fontSize: 12, lineHeight: 16, textAlign: TEXT_START, writingDirection: TEXT_DIR },
  courseTitle: {
    color: INK,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    textAlign: TEXT_START,
    writingDirection: TEXT_DIR,
  },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: 'rgba(244,247,245,0.14)', overflow: 'hidden' },
  progressFill: { position: 'absolute', top: 0, bottom: 0, width: '34%', borderRadius: 3, backgroundColor: GREEN },
  bars: { flexDirection: ROW, alignItems: 'flex-end', gap: 5, height: 28 },
  bar: { flex: 1, borderRadius: 2 },
  titleBlock: { alignItems: 'center', paddingHorizontal: 24, marginTop: 8 },
  title: {
    color: INK,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  subtitle: {
    color: INK_2,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
    marginTop: 8,
    maxWidth: 340,
  },
  ctaBlock: { paddingHorizontal: 20 },
  cta: { height: 56, borderRadius: 28, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: STAGE, fontSize: 17, lineHeight: 22, fontWeight: '700', writingDirection: TEXT_DIR },
  footnote: { color: INK_3, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 12 },
  close: { position: 'absolute', zIndex: 10 },
  closeInner: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
