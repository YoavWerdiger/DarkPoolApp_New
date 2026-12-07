/**
 * Premium intro — the cinematic beat between «Join Premium» and the plans page.
 *
 * Always dark (a stage, whatever the theme). The hero is a neat 2×2 of real product moments in Liquid Glass —
 * a live trading-room message, an insider buy, an Academy lesson, the trading journal — dealt in over the
 * big bull & bear mark. Then the title, what Premium includes, the starting price and the button.
 * The CTA replaces this screen with SubscriptionPlans, so back from the plans returns to where the user was.
 */
import i18n from '../../lib/i18n';
import React, { useEffect, useMemo } from 'react';
import { Dimensions, Pressable, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  Keyframe,
  cancelAnimation,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  interpolate,
  Extrapolation,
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
import { SUBSCRIPTION_PLANS } from '../../services/paymentService';
import { useStorePrices } from '../../hooks/useStorePrices';
import { appLocale } from '../../lib/i18n/locale';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { useTheme } from '../../context/ThemeContext';

const MARK = require('../../assets/branding/darkpool-mark-bullbear.png');

// The page follows the app theme (light / dark) — the brand green is the only colour
type Palette = {
  stage: string;
  ink: string;
  ink2: string;
  ink3: string;
  hair: string;
  green: string;
  red: string;
  soft: string;
  greenSoft: string;
  glassFallback: string;
  ctaBg: string;
  ctaText: string;
  dark: boolean;
};

function usePremiumTheme() {
  const t = useDesignTokens();
  const { isDarkMode } = useTheme();
  const P = useMemo<Palette>(
    () => ({
      stage: String(t.colors.background.primary),
      ink: String(t.colors.text.primary),
      ink2: String(t.colors.text.secondary),
      ink3: String(t.colors.text.tertiary),
      hair: String(t.colors.border.divider),
      green: String(t.colors.primary.main),
      red: String(t.colors.text.danger),
      soft: String(t.colors.background.tertiary),
      greenSoft: `${String(t.colors.primary.main)}29`,
      glassFallback: String(t.colors.background.cardSolid),
      ctaBg: String(t.colors.primary.lightCta),
      ctaText: String(t.colors.text.inverse),
      dark: isDarkMode,
    }),
    [t, isDarkMode],
  );
  const styles = useMemo(() => makeStyles(P), [P]);
  return { P, styles };
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const CARD_GAP = 12;
const CARD_H = 172;
const HERO_H = CARD_H + 40;
/** Auto-advance pace of the carousel */
const AUTO_MS = 2800;

/** Cheapest monthly equivalent across the paid plans (yearly ₪1,620 → ₪135 a month) */
const FROM_PER_MONTH = Math.round(
  Math.min(
    SUBSCRIPTION_PLANS.monthly.price,
    SUBSCRIPTION_PLANS.quarterly.price / 3,
    SUBSCRIPTION_PLANS.yearly.price / 12,
  ),
);
const TEXT_START: 'left' | 'right' = IS_RTL_UI ? 'right' : 'left';
const ROW = IS_RTL_UI ? 'row-reverse' : 'row';

const k = (key: string) => i18n.t(`auto.screens__Profile__PremiumIntroScreen.${key}`);

// The hero: a carousel of the systems, one card at a time in the centre, neighbours peeking (scaled down)
type CardKey = 'room' | 'insider' | 'academy' | 'journal' | 'news';
const SYSTEMS: CardKey[] = ['room', 'insider', 'academy', 'journal', 'news'];
/** Repeated so the carousel can run «forever» in one direction; it starts in the middle */
const LOOPS = 40;
const LOOP_ITEMS = Array.from({ length: SYSTEMS.length * LOOPS }, (_, i) => SYSTEMS[i % SYSTEMS.length]);
const START_INDEX = SYSTEMS.length * Math.floor(LOOPS / 2);

const deal = (i: number) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 28 }, { scale: 0.94 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: EASE_OUT },
  })
    .duration(560)
    .delay(220 + i * 110);

function Glass({ radius, children, style }: { radius: number; children?: React.ReactNode; style?: object }) {
  const { P, styles } = usePremiumTheme();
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
            { borderRadius: radius, backgroundColor: P.glassFallback, borderWidth: 1, borderColor: P.hair },
          ]}
        />
      )}
      {children}
    </View>
  );
}

function CardHeader({ icon, label, live }: { icon: keyof typeof Ionicons.glyphMap; label: string; live?: boolean }) {
  const { P, styles } = usePremiumTheme();
  return (
    <View style={styles.cardHead}>
      <Ionicons name={icon} size={14} color={P.ink2} />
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
  const { P, styles } = usePremiumTheme();
  if (which === 'room') {
    return (
      <>
        <CardHeader icon="people-outline" label={k('roomLabel')} live />
        <View style={styles.msgRow}>
          <View style={styles.msgAvatar}>
            <Image source={MARK} style={{ width: 18, height: 14 }} contentFit="contain" tintColor={P.stage} />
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
        <Text style={[styles.bigFigure, { color: P.green }]}>$2.4M</Text>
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
  if (which === 'news') {
    return (
      <>
        <CardHeader icon="newspaper-outline" label={k('newsLabel')} live />
        <Text style={styles.courseTitle} numberOfLines={3}>
          {k('newsTitle')}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          {k('newsWhen')}
        </Text>
      </>
    );
  }
  const bars = [0.35, 0.55, -0.25, 0.7, 0.45, -0.15, 0.9];
  return (
    <>
      <CardHeader icon="book-outline" label={k('jrnLabel')} />
      <Text style={[styles.bigFigure, { color: P.green }]}>+8.2%</Text>
      <View style={styles.bars}>
        {bars.map((b, i) => (
          <View
            key={i}
            style={[styles.bar, { height: 4 + Math.abs(b) * 22, backgroundColor: b >= 0 ? P.green : P.red, opacity: b >= 0 ? 0.9 : 0.8 }]}
          />
        ))}
      </View>
      <Text style={styles.caption} numberOfLines={1}>
        {k('jrnMonth')}
      </Text>
    </>
  );
}

function CarouselCard({
  index,
  which,
  width,
  step,
  scrollX,
}: {
  index: number;
  which: CardKey;
  width: number;
  step: number;
  scrollX: SharedValue<number>;
}) {
  const { styles } = usePremiumTheme();
  // Scale only — an opacity-animated ancestor stops iOS Liquid Glass
  const style = useAnimatedStyle(() => {
    const pos = scrollX.get() / step;
    const scale = interpolate(pos, [index - 1, index, index + 1], [0.86, 1, 0.86], Extrapolation.CLAMP);
    return { transform: [{ scale }] };
  });
  return (
    <Animated.View style={[{ width, height: CARD_H, marginHorizontal: CARD_GAP / 2 }, style]}>
      <Glass radius={26} style={styles.card}>
        <CardBody which={which} />
      </Glass>
    </Animated.View>
  );
}

export default function PremiumIntroScreen() {
  const { P, styles } = usePremiumTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const width = Dimensions.get('window').width;
  const cardW = Math.round(width * 0.68);
  const step = cardW + CARD_GAP;
  const sidePad = (width - step) / 2;

  const listRef = React.useRef<Animated.FlatList<CardKey>>(null);
  const scrollX = useSharedValue(START_INDEX * step);
  const indexRef = React.useRef(START_INDEX);
  const dragging = React.useRef(false);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.set(e.contentOffset.x);
  });

  // Auto-advance; a drag pauses it until the finger lifts
  useEffect(() => {
    if (reduceMotion) return;
    const id = setInterval(() => {
      if (dragging.current) return;
      indexRef.current = Math.min(indexRef.current + 1, LOOP_ITEMS.length - 1);
      listRef.current?.scrollToOffset({ offset: indexRef.current * step, animated: true });
    }, AUTO_MS);
    return () => clearInterval(id);
  }, [reduceMotion, step]);

  const breathe = useSharedValue(0);

  // «From X a month» in the store's currency when the store answered — same figures as the plans page
  const storePrices = useStorePrices();
  const fromLabel = (() => {
    const legs = [
      { p: storePrices.monthly, months: 1 },
      { p: storePrices.quarterly, months: 3 },
      { p: storePrices.yearly, months: 12 },
    ].filter((l) => l.p?.price && l.p.currency);
    const cur = legs[0]?.p?.currency;
    if (cur && legs.every((l) => l.p!.currency === cur)) {
      const perMonth = Math.min(...legs.map((l) => l.p!.price! / l.months));
      try {
        return new Intl.NumberFormat(appLocale(), { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(perMonth);
      } catch {
        /* fall through to ₪ */
      }
    }
    return `₪${FROM_PER_MONTH}`;
  })();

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
    breathe.set(withDelay(600, loop(3400)));
    return () => cancelAnimation(breathe);
  }, [reduceMotion]);

  // Softer on a light canvas — the blurred green reads louder on white
  const markPeak = P.dark ? 1 : 0.55;
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + breathe.get() * 0.04 }],
    opacity: markPeak * (0.85 + breathe.get() * 0.15),
  }));

  const close = () => {
    void HapticFeedback.navigate();
    navigation.goBack();
  };
  const choosePlan = () => {
    void HapticFeedback.press();
    navigation.replace('SubscriptionPlans');
  };

  const rise = (i: number) => FadeInDown.duration(520).delay(700 + i * 90).easing(EASE_OUT);

  return (
    <View style={styles.root}>
      <StatusBar barStyle={P.dark ? 'light-content' : 'dark-content'} />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + 12 }]}
      >
        {/* Hero — the bull & bear behind, the product in glass over it */}
        <View style={[styles.hero, { width }]}>
          {/* The bull & bear, blurred into a soft green light the glass refracts */}
          <Animated.View entering={FadeIn.duration(900)} style={styles.markWrap} pointerEvents="none">
            <Animated.View style={markStyle}>
              {/* blurRadius on the image itself — a BlurView drew a hard-edged rectangle */}
              <Image source={MARK} style={styles.bigMark} contentFit="contain" tintColor={P.green} blurRadius={28} />
            </Animated.View>
            {/* Vignette — the blurred light fades into the stage instead of ending at the image frame */}
            <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
              <Defs>
                <RadialGradient id="pi-vignette" cx="50%" cy="50%" rx="50%" ry="50%">
                  <Stop offset="0.45" stopColor={P.stage} stopOpacity={0} />
                  <Stop offset="1" stopColor={P.stage} stopOpacity={1} />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#pi-vignette)" />
            </Svg>
          </Animated.View>
          <Animated.FlatList
            ref={listRef}
            data={LOOP_ITEMS}
            horizontal
            style={{ direction: 'ltr' }}
            keyExtractor={(_, i) => String(i)}
            renderItem={({ item, index }) => (
              <CarouselCard index={index} which={item} width={cardW} step={step} scrollX={scrollX} />
            )}
            getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
            initialScrollIndex={START_INDEX}
            initialNumToRender={5}
            windowSize={5}
            showsHorizontalScrollIndicator={false}
            snapToInterval={step}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: sidePad, alignItems: 'center' }}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onScrollBeginDrag={() => {
              dragging.current = true;
            }}
            onMomentumScrollEnd={(e) => {
              dragging.current = false;
              indexRef.current = Math.round(e.nativeEvent.contentOffset.x / step);
              void HapticFeedback.select();
            }}
          />
        </View>

        <Animated.View entering={rise(0)} style={styles.titleBlock}>
          <Text style={styles.title}>{k('title')}</Text>
          <Text style={styles.subtitle}>{k('sub')}</Text>
        </Animated.View>

        {/* What Premium includes — the same list as the plans page */}
        <Animated.View entering={rise(1)} style={styles.perksWrap}>
          <Glass radius={22} style={styles.perks}>
            {(['b1', 'b2', 'b3', 'b4', 'b5'] as const).map((key, i, arr) => (
              <View key={key} style={[styles.perkRow, i < arr.length - 1 && styles.perkDivider]}>
                <View style={styles.perkCheck}>
                  <Ionicons name="checkmark" size={14} color={P.green} />
                </View>
                <Text style={styles.perkText} numberOfLines={1}>
                  {k(key)}
                </Text>
              </View>
            ))}
          </Glass>
        </Animated.View>

        <View style={{ flex: 1, minHeight: 20 }} />

        <Animated.View entering={rise(2)} style={styles.ctaBlock}>
          <Text style={styles.priceLine}>{i18n.t('auto.screens__Profile__PremiumIntroScreen.from', { v0: fromLabel })}</Text>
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
          <Ionicons name="close" size={22} color={P.ink} />
        </Glass>
      </Pressable>
    </View>
  );
}

const makeStyles = (P: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: P.stage },
  scroll: { flexGrow: 1, direction: ROOT_DIR },
  hero: { height: HERO_H, alignSelf: 'center', justifyContent: 'center' },
  markWrap: { position: 'absolute', top: -30, left: 0, right: 0, bottom: -30, alignItems: 'center', justifyContent: 'center' },
  bigMark: { width: 340, height: 340 * (158 / 215) },
  cardSlot: { position: 'absolute' },
  card: { flex: 1, padding: 14, gap: 8, justifyContent: 'space-between' },
  cardHead: { flexDirection: ROW, alignItems: 'center', gap: 6 },
  cardHeadText: {
    flexShrink: 1,
    color: P.ink2,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    writingDirection: TEXT_DIR,
  },
  liveRow: { flexDirection: ROW, alignItems: 'center', gap: 4, marginLeft: IS_RTL_UI ? 0 : 'auto', marginRight: IS_RTL_UI ? 'auto' : 0 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: P.green },
  liveText: { color: P.green, fontSize: 10, lineHeight: 13, fontWeight: '700', letterSpacing: 0.5 },
  msgRow: { flexDirection: ROW, alignItems: 'flex-end', gap: 8 },
  msgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: P.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgBubble: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: P.soft,
  },
  msgText: { color: P.ink, fontSize: 13, lineHeight: 18, textAlign: TEXT_START, writingDirection: TEXT_DIR },
  insRow: { flexDirection: ROW, alignItems: 'center', gap: 8 },
  ticker: { color: P.ink, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  buyChip: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: P.greenSoft },
  buyText: { color: P.green, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  bigFigure: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: TEXT_START,
  },
  caption: { color: P.ink3, fontSize: 12, lineHeight: 16, textAlign: TEXT_START, writingDirection: TEXT_DIR },
  courseTitle: {
    color: P.ink,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    textAlign: TEXT_START,
    writingDirection: TEXT_DIR,
  },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: P.soft, overflow: 'hidden' },
  progressFill: { position: 'absolute', top: 0, bottom: 0, width: '34%', borderRadius: 3, backgroundColor: P.green },
  bars: { flexDirection: ROW, alignItems: 'flex-end', gap: 5, height: 28 },
  bar: { flex: 1, borderRadius: 2 },
  titleBlock: { alignItems: 'center', paddingHorizontal: 24, marginTop: 36 },
  perksWrap: { paddingHorizontal: 20, marginTop: 20 },
  perks: { paddingHorizontal: 16 },
  perkRow: { flexDirection: ROW, alignItems: 'center', gap: 12, height: 44 },
  perkDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: P.hair },
  perkCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: P.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkText: { flex: 1, color: P.ink, fontSize: 15, lineHeight: 20, textAlign: TEXT_START, writingDirection: TEXT_DIR },
  priceLine: { color: P.ink2, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center', marginBottom: 12, writingDirection: TEXT_DIR },
  title: {
    color: P.ink,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  subtitle: {
    color: P.ink2,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
    marginTop: 8,
    maxWidth: 340,
  },
  ctaBlock: { paddingHorizontal: 20 },
  cta: { height: 56, borderRadius: 28, backgroundColor: P.ink, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: P.stage, fontSize: 17, lineHeight: 22, fontWeight: '700', writingDirection: TEXT_DIR },
  footnote: { color: P.ink3, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 12 },
  close: { position: 'absolute', zIndex: 10 },
  closeInner: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
