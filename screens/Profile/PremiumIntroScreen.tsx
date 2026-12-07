/**
 * Premium — story pages. Opens from a locked Premium group (and «Join Premium»).
 *
 * Plays like a short product video (no story controls) and loops. Shot like a film: one phone stays on stage the whole time,
 * the real app screens dissolve inside it while the «camera» drifts in 3D between shots, and a guiding
 * line under it changes like a caption. On the last shot the phones gather into a slow carousel in the
 * background with everything the plan includes in front. The price and the button stay at the bottom.
 * Follows the app theme. The CTA replaces this screen with SubscriptionPlans.
 */
import i18n from '../../lib/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  withRepeat,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  withDelay,
  withSequence,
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
  redSoft: string;
  glassFallback: string;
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
      redSoft: `${String(t.colors.text.danger)}24`,
      glassFallback: String(t.colors.background.cardSolid),
      ctaText: String(t.colors.text.inverse),
      dark: isDarkMode,
    }),
    [t, isDarkMode],
  );
  const styles = useMemo(() => makeStyles(P), [P]);
  return { P, styles };
}

const SLIDE_MS = 3200;
/** Height of the plan card on the last shot (5 rows × 40 + padding) — the arc is fitted above it */
const PERKS_CARD_H = 5 * 40 + 36;
const PHONE_RADIUS = 46;
const PHONE_BEZEL = 7;
/** Where the camera pushes in on each screen (fraction of the screen, 0–1) — the interesting part */
const FOCUS: Partial<Record<SlideKey, { fx: number; fy: number }>> = {
  community: { fx: 0.5, fy: 0.5 },
  feed: { fx: 0.5, fy: 0.42 },
  profile: { fx: 0.5, fy: 0.42 },
  heatmap: { fx: 0.5, fy: 0.6 },
  watchlist: { fx: 0.5, fy: 0.4 },
  tweets: { fx: 0.5, fy: 0.38 },
  earnings: { fx: 0.5, fy: 0.38 },
  calendar: { fx: 0.5, fy: 0.5 },
  academy: { fx: 0.5, fy: 0.45 },
  news: { fx: 0.5, fy: 0.4 },
};
/** How far the push-in goes by the end of a shot — it only points at the detail */
const PUSH_IN = 0; // the phone stays still between flips — the flip is the only move
/** The cut: a horizontal flip; the screen swaps while the phone is edge-on */
const FLIP_HALF_MS = 340;
const FLIP_EASE_IN = Easing.bezier(0.55, 0, 0.75, 0.2);
const FLIP_EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const TEXT_START: 'left' | 'right' = IS_RTL_UI ? 'right' : 'left';
const ROW = IS_RTL_UI ? 'row-reverse' : 'row';

/** Cheapest monthly equivalent across the paid plans (yearly ₪1,620 → ₪135 a month) */
const FROM_PER_MONTH = Math.round(
  Math.min(
    SUBSCRIPTION_PLANS.monthly.price,
    SUBSCRIPTION_PLANS.quarterly.price / 3,
    SUBSCRIPTION_PLANS.yearly.price / 12,
  ),
);

const k = (key: string, opts?: Record<string, unknown>) =>
  i18n.t(`auto.screens__Profile__PremiumIntroScreen.${key}`, opts);

type SlideKey =
  | 'community'
  | 'feed'
  | 'profile'
  | 'heatmap'
  | 'watchlist'
  | 'tweets'
  | 'earnings'
  | 'calendar'
  | 'academy'
  | 'news'
  | 'all';
const SLIDES: SlideKey[] = ['community', 'feed', 'profile', 'heatmap', 'watchlist', 'tweets', 'earnings', 'calendar', 'academy', 'news', 'all'];
const SLIDE_TEXT: Record<SlideKey, { title: string; sub: string }> = {
  community: { title: 'title', sub: 'sub' },
  feed: { title: 'feedT', sub: 'feedS' },
  profile: { title: 'profT', sub: 'profS' },
  heatmap: { title: 'heatT', sub: 'heatS' },
  watchlist: { title: 'wlT', sub: 'wlS' },
  tweets: { title: 'twT', sub: 'twS' },
  earnings: { title: 'earnT', sub: 'earnS' },
  calendar: { title: 'calT', sub: 'calS' },
  academy: { title: 'acaT', sub: 'acaS' },
  news: { title: 'newsT', sub: 'newsS' },
  all: { title: 'allT', sub: 'allS' },
};
/** Real app screens (dark theme), shown inside the phone mockup */
const SCREENS: Partial<Record<SlideKey, number>> = {
  community: require('../../assets/premium/screen-community.jpg'),
  feed: require('../../assets/premium/screen-feed.jpg'),
  profile: require('../../assets/premium/screen-profile.jpg'),
  heatmap: require('../../assets/premium/screen-heatmap.jpg'),
  watchlist: require('../../assets/premium/screen-watchlist.jpg'),
  tweets: require('../../assets/premium/screen-tweets.jpg'),
  earnings: require('../../assets/premium/screen-earnings.jpg'),
  calendar: require('../../assets/premium/screen-calendar.jpg'),
  academy: require('../../assets/premium/screen-academy.jpg'),
  news: require('../../assets/premium/screen-news.jpg'),
};
const SCREEN_RATIO = 1368 / 630;

function Glass({ radius, children, style }: { radius: number; children?: React.ReactNode; style?: object }) {
  const { P } = usePremiumTheme();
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

function CardHead({ icon, label, live }: { icon: keyof typeof Ionicons.glyphMap; label: string; live?: boolean }) {
  const { P, styles } = usePremiumTheme();
  return (
    <View style={styles.cardHead}>
      <Ionicons name={icon} size={15} color={P.ink2} />
      <Text style={styles.cardHeadText} numberOfLines={1}>
        {label}
      </Text>
      {live ? (
        <View style={styles.liveRow}>
          <View style={[styles.liveDot, { backgroundColor: P.green }]} />
          <Text style={[styles.liveText, { color: P.green }]}>LIVE</Text>
        </View>
      ) : null}
    </View>
  );
}

function Avatar({ letter, tone }: { letter: string; tone: 'green' | 'soft' }) {
  const { P, styles } = usePremiumTheme();
  return (
    <View style={[styles.avatar, { backgroundColor: tone === 'green' ? P.green : P.soft }]}>
      <Text style={[styles.avatarText, { color: tone === 'green' ? P.ctaText : P.ink }]}>{letter}</Text>
    </View>
  );
}

const SCREEN_KEYS = SLIDES.filter((x) => SCREENS[x] != null);

function PhoneFrame({ height, children }: { height: number; children: React.ReactNode }) {
  const { styles } = usePremiumTheme();
  const screenH = height - PHONE_BEZEL * 2;
  const width = screenH / SCREEN_RATIO + PHONE_BEZEL * 2;
  const radius = PHONE_RADIUS * (height / 500);
  return (
    <View style={[styles.phoneShadow, { width, height, borderRadius: radius }]}>
      <View style={[styles.phone, { width, height, borderRadius: radius }]}>
        <View style={[styles.phoneScreen, { borderRadius: radius - PHONE_BEZEL }]}>{children}</View>
        {/* light catching the frame */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.phoneEdge, { borderRadius: radius }]} />
      </View>
    </View>
  );
}

/** One phone on the arc — placed by its distance from the arc's centre (`pos`) */
function ArcPhone({
  i,
  pos,
  zoom,
  height,
  spacing,
  source,
}: {
  i: number;
  pos: SharedValue<number>;
  zoom: SharedValue<number>;
  height: number;
  spacing: number;
  source: number;
}) {
  const style = useAnimatedStyle(() => {
    const d = i - pos.get();
    const ad = Math.abs(d);
    // concave: the phones at the sides turn in toward the viewer, step back and fade — depth, not a flat strip
    const dirX = IS_RTL_UI ? -1 : 1;
    return {
      zIndex: Math.round(100 - ad * 10),
      opacity: ad > 3.2 ? 0 : 1 - Math.min(ad, 3) * 0.22,
      transform: [
        { perspective: 1100 },
        { translateX: d * spacing * dirX * zoom.get() },
        { rotateY: `${-d * dirX * 32}deg` },
        { scale: (1 - Math.min(ad, 3) * 0.13) * zoom.get() },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, style]} pointerEvents="none">
      <PhoneFrame height={height}>
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={0} />
      </PhoneFrame>
    </Animated.View>
  );
}

/**
 * The film's stage: every screen stands on a concave arc. The current one is in front; a cut is the arc
 * turning smoothly to the next phone (no image swaps, no flips — nothing blinks). On the last shot the
 * camera pulls back to show the whole arc, which keeps turning slowly behind the plan card.
 */
function FilmArc({ height, index, stageH }: { height: number; index: number; stageH: number }) {
  const reduceMotion = useReducedMotion();
  const screenH = height - PHONE_BEZEL * 2;
  const width = screenH / SCREEN_RATIO + PHONE_BEZEL * 2;
  const spacing = width * 0.82;
  const pos = useSharedValue(0);
  const zoom = useSharedValue(0.86);
  const lift = useSharedValue(30);
  const op = useSharedValue(0);
  const first = useRef(true);

  useEffect(() => {
    const last = index === SLIDES.length - 1;
    const ease = Easing.bezier(0.65, 0, 0.35, 1);
    const settle = Easing.bezier(0.23, 1, 0.32, 1);
    if (reduceMotion) {
      pos.set(Math.min(index, SCREEN_KEYS.length - 1));
      const arcSpace = Math.max(120, stageH - PERKS_CARD_H - 12);
      zoom.set(last ? Math.min(0.62, arcSpace / height) : 1);
      lift.set(last ? arcSpace / 2 - stageH / 2 : 0);
      op.set(1);
      return;
    }
    if (first.current) {
      first.current = false;
      op.set(withTiming(1, { duration: 350 }));
      zoom.set(withTiming(1, { duration: 650, easing: settle }));
      lift.set(withTiming(0, { duration: 650, easing: settle }));
      return;
    }
    if (last) {
      // pull back so the whole arc fits in the space above the plan card (never behind it), and keep turning
      const arcSpace = Math.max(120, stageH - PERKS_CARD_H - 12);
      const z = Math.min(0.62, arcSpace / height);
      zoom.set(withTiming(z, { duration: 700, easing: ease }));
      lift.set(withTiming(arcSpace / 2 - stageH / 2, { duration: 700, easing: ease }));
      pos.set(withSequence(withTiming(SCREEN_KEYS.length - 1.5, { duration: 700, easing: ease }), withTiming(SCREEN_KEYS.length / 2 - 1, { duration: 3800, easing: Easing.inOut(Easing.sin) })));
      return;
    }
    // a cut = the arc turns to the next phone; looping back to the start turns the whole way round
    const backToStart = index === 0;
    zoom.set(withTiming(1, { duration: 550, easing: ease }));
    lift.set(withTiming(0, { duration: 550, easing: ease }));
    pos.set(withTiming(index, { duration: backToStart ? 900 : 550, easing: ease }));
  }, [index]);

  const stage = useAnimatedStyle(() => ({ opacity: op.get(), transform: [{ translateY: lift.get() }] }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, stage]} pointerEvents="none">
      {SCREEN_KEYS.map((key, i) => (
        <ArcPhone key={key} i={i} pos={pos} zoom={zoom} height={height} spacing={spacing} source={SCREENS[key]!} />
      ))}
    </Animated.View>
  );
}

/** The last slide — everything the plan includes */
function PerksCard() {
  const { P, styles } = usePremiumTheme();
  return (
    <Glass radius={28} style={styles.visualCard}>
      {(['b1', 'b2', 'b3', 'b4', 'b5'] as const).map((key, i, arr) => (
        <View
          key={key}
          style={[styles.perkRow, i < arr.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: P.hair }]}
        >
          <View style={[styles.perkCheck, { backgroundColor: P.greenSoft }]}>
            <Ionicons name="checkmark" size={14} color={P.green} />
          </View>
          <Text style={styles.perkText} numberOfLines={1}>
            {k(key)}
          </Text>
        </View>
      ))}
    </Glass>
  );
}

export default function PremiumIntroScreen() {
  const { P, styles } = usePremiumTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const [index, setIndex] = useState(0);
  const [visualH, setVisualH] = useState(0);

  // Plays like a video: every shot runs on its own and the film loops after the last one
  useEffect(() => {
    const last = index === SLIDES.length - 1;
    const t = setTimeout(() => setIndex((i) => (i + 1) % SLIDES.length), last ? 5000 : SLIDE_MS);
    return () => clearTimeout(t);
  }, [index]);

  useEffect(() => {
    void HapticFeedback.navigate();
  }, []);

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

  const close = () => {
    void HapticFeedback.navigate();
    navigation.goBack();
  };
  const choosePlan = () => {
    void HapticFeedback.press();
    navigation.replace('SubscriptionPlans');
  };

  const slide = SLIDES[index];
  const text = SLIDE_TEXT[slide];
  return (
    <View style={styles.root}>
      <StatusBar barStyle={P.dark ? 'light-content' : 'dark-content'} />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topRow}>
          <Pressable onPress={close} hitSlop={8} accessibilityRole="button" accessibilityLabel={k('close')}>
            <Glass radius={20} style={styles.closeInner}>
              <Ionicons name="close" size={20} color={P.ink} />
            </Glass>
          </Pressable>
        </View>
      </View>

      {/* Stage — the film plays on its own */}
      <View style={styles.stage} accessible accessibilityLabel={`${k(text.title)}. ${k(text.sub)}`}>
        <View style={styles.slide} pointerEvents="none">
          <View style={styles.visualWrap} onLayout={(e) => setVisualH(e.nativeEvent.layout.height)}>
            {visualH > 0 ? (
              <>
                <FilmArc height={Math.min(visualH - 40, 520)} index={index} stageH={visualH} />
                {slide === 'all' ? (
                  <Animated.View
                    entering={FadeInDown.duration(560).delay(350).easing(EASE_OUT)}
                    exiting={FadeOut.duration(200)}
                    style={styles.perksOverlay}
                  >
                    <PerksCard />
                  </Animated.View>
                ) : null}
              </>
            ) : null}
          </View>
          {/* Caption — changes with the shot */}
          <Animated.View key={slide} entering={FadeInDown.duration(480).easing(EASE_OUT)} exiting={FadeOut.duration(180)} style={styles.textBlock}>
            <Text style={styles.title}>{k(text.title)}</Text>
            <Text style={styles.subtitle}>{k(text.sub)}</Text>
          </Animated.View>
        </View>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <Text style={styles.priceLine}>{k('from', { v0: fromLabel })}</Text>
        <TouchableOpacity onPress={choosePlan} activeOpacity={0.85} accessibilityRole="button" style={styles.cta}>
          <Text style={styles.ctaText}>{k('cta')}</Text>
        </TouchableOpacity>
        <Text style={styles.footnote}>{k('foot')}</Text>
      </View>
    </View>
  );
}

const makeStyles = (P: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: P.stage, direction: ROOT_DIR },
    top: { paddingHorizontal: 16, zIndex: 5 },
    progressRow: { flexDirection: ROW, gap: 4 },
    progressTrack: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
    progressFill: { position: 'absolute', top: 0, bottom: 0, borderRadius: 2 },
    topRow: { flexDirection: ROW, alignItems: 'center', justifyContent: 'flex-end', marginTop: 4 },
    closeInner: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },

    stage: { flex: 1 },
    slide: { flex: 1, paddingHorizontal: 20 },
    visualWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    visualInner: { alignSelf: 'stretch' },
    perksOverlay: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    phoneShadow: {
      shadowColor: '#000',
      // a soft contact shadow — on a light page a big dark halo read as a grey box around the phone
      shadowOpacity: P.dark ? 0.55 : 0.16,
      shadowRadius: P.dark ? 30 : 22,
      shadowOffset: { width: 0, height: P.dark ? 22 : 14 },
    },
    phone: { padding: PHONE_BEZEL, backgroundColor: '#0B0D0C', overflow: 'hidden' },
    phoneScreen: { flex: 1, overflow: 'hidden', backgroundColor: '#000' },
    phoneEdge: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.14)' },
    textBlock: { alignItems: 'center', paddingBottom: 8 },
    title: {
      color: P.ink,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: '800',
      letterSpacing: -0.4,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
    },
    subtitle: {
      color: P.ink2,
      fontSize: 16,
      lineHeight: 23,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
      marginTop: 8,
      maxWidth: 340,
    },

    introVisual: { height: 300, alignItems: 'center', justifyContent: 'center' },
    introMark: { width: 150, height: 150 * (158 / 215) },

    visualCard: { paddingHorizontal: 18, paddingVertical: 18, gap: 0 },
    cardHead: { flexDirection: ROW, alignItems: 'center', gap: 6 },
    cardHeadText: { flexShrink: 1, color: P.ink2, fontSize: 13, lineHeight: 18, fontWeight: '600', writingDirection: TEXT_DIR },
    liveRow: {
      flexDirection: ROW,
      alignItems: 'center',
      gap: 4,
      marginLeft: IS_RTL_UI ? 0 : 'auto',
      marginRight: IS_RTL_UI ? 'auto' : 0,
    },
    liveDot: { width: 6, height: 6, borderRadius: 3 },
    liveText: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.5 },

    msgRow: { flexDirection: ROW, alignItems: 'flex-end', gap: 10 },
    avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    avatarText: { fontSize: 14, fontWeight: '700' },
    bubble: { flex: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
    bubbleHead: { flexDirection: ROW, justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
    bubbleName: { fontSize: 13, lineHeight: 17, fontWeight: '700', writingDirection: TEXT_DIR },
    bubbleTime: { color: P.ink3, fontSize: 11, lineHeight: 14, fontVariant: ['tabular-nums'] },
    bubbleText: { color: P.ink, fontSize: 15, lineHeight: 21, textAlign: TEXT_START, writingDirection: TEXT_DIR },

    tradeRow: { flexDirection: ROW, alignItems: 'center', gap: 12, paddingVertical: 10 },
    tickerDot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    tickerDotText: { color: P.ink, fontSize: 15, fontWeight: '800' },
    tradeTicker: { color: P.ink, fontSize: 16, lineHeight: 20, fontWeight: '700', textAlign: TEXT_START },
    tradeWho: { color: P.ink3, fontSize: 13, lineHeight: 17, textAlign: TEXT_START, writingDirection: TEXT_DIR },
    tradeEnd: { alignItems: IS_RTL_UI ? 'flex-start' : 'flex-end', gap: 4 },
    tradeAmt: { fontSize: 16, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
    sideChip: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
    sideChipText: { fontSize: 11, lineHeight: 15, fontWeight: '700' },

    courseTitle: { color: P.ink, fontSize: 19, lineHeight: 25, fontWeight: '700', textAlign: TEXT_START, writingDirection: TEXT_DIR },
    track: { height: 6, borderRadius: 3, overflow: 'hidden' },
    trackFill: { position: 'absolute', top: 0, bottom: 0, width: '50%', borderRadius: 3 },
    lessonRow: { flexDirection: ROW, alignItems: 'center', gap: 12, height: 32 },
    lessonDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    lessonNow: { width: 8, height: 8, borderRadius: 4 },
    lessonText: { flex: 1, color: P.ink, fontSize: 15, lineHeight: 20, textAlign: TEXT_START, writingDirection: TEXT_DIR },

    statsRow: { flexDirection: ROW, justifyContent: 'space-between' },
    stat: { alignItems: 'center', flex: 1 },
    statValue: { color: P.ink, fontSize: 24, lineHeight: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
    statLabel: { color: P.ink3, fontSize: 12, lineHeight: 16, marginTop: 2, writingDirection: TEXT_DIR },
    bars: { flexDirection: ROW, alignItems: 'flex-end', gap: 6, height: 64 },
    bar: { flex: 1, borderRadius: 3 },

    perkRow: { flexDirection: ROW, alignItems: 'center', gap: 12, height: 40 },
    perkCheck: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    perkText: { flex: 1, color: P.ink, fontSize: 16, lineHeight: 21, textAlign: TEXT_START, writingDirection: TEXT_DIR },

    bottom: { paddingHorizontal: 20, paddingTop: 12 },
    priceLine: {
      color: P.ink2,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      textAlign: 'center',
      marginBottom: 12,
      writingDirection: TEXT_DIR,
    },
    cta: { height: 56, borderRadius: 28, backgroundColor: P.ink, alignItems: 'center', justifyContent: 'center' },
    ctaText: { color: P.stage, fontSize: 17, lineHeight: 22, fontWeight: '700', writingDirection: TEXT_DIR },
    footnote: { color: P.ink3, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 10 },
  });
