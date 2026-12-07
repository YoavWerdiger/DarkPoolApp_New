/**
 * Premium — story pages. Opens from a locked Premium group (and «Join Premium»).
 *
 * Full-screen slides that run like stories: progress bars on top, auto-advance, tap a side to move
 * (reading-forward side = next), hold to pause. Shot like a film: one phone stays on stage the whole time,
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

const SLIDE_MS = 4200;
const PHONE_RADIUS = 46;
const PHONE_BEZEL = 7;
/** Camera per shot — the phone drifts to this pose over the shot (continuous, like a dolly move) */
const SHOTS: Array<{ rotY: number; rotZ: number; scale: number; x: number; y: number }> = [
  { rotY: 10, rotZ: 0, scale: 0.97, x: 0, y: 0 },
  { rotY: -12, rotZ: -1.5, scale: 1.02, x: 6, y: -4 },
  { rotY: 11, rotZ: 1.5, scale: 1.04, x: -6, y: -6 },
  { rotY: -8, rotZ: -1, scale: 1.01, x: 4, y: -2 },
  { rotY: 9, rotZ: 1, scale: 1.03, x: -5, y: -4 },
  { rotY: -10, rotZ: -1.5, scale: 1, x: 5, y: 0 },
  { rotY: 7, rotZ: 1, scale: 1.04, x: -4, y: -5 },
  { rotY: -7, rotZ: -1, scale: 1, x: 4, y: 0 },
  { rotY: 6, rotZ: 1, scale: 1.05, x: -4, y: -4 },
  { rotY: 0, rotZ: 0, scale: 0.6, x: 0, y: -30 },
];
const SHOT_IN = { rotY: 28, rotZ: 0, scale: 0.86, x: 0, y: 60 };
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
  | 'earnings'
  | 'calendar'
  | 'academy'
  | 'news'
  | 'all';
const SLIDES: SlideKey[] = ['community', 'feed', 'profile', 'heatmap', 'watchlist', 'earnings', 'calendar', 'academy', 'news', 'all'];
const SLIDE_TEXT: Record<SlideKey, { title: string; sub: string }> = {
  community: { title: 'title', sub: 'sub' },
  feed: { title: 'feedT', sub: 'feedS' },
  profile: { title: 'profT', sub: 'profS' },
  heatmap: { title: 'heatT', sub: 'heatS' },
  watchlist: { title: 'wlT', sub: 'wlS' },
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

/** One screen inside the phone — dissolves in / out when its shot starts */
function FilmScreen({ source, active }: { source: number; active: boolean }) {
  const op = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    op.set(withTiming(active ? 1 : 0, { duration: 650, easing: Easing.inOut(Easing.quad) }));
  }, [active]);
  const style = useAnimatedStyle(() => ({ opacity: op.get() }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={0} />
    </Animated.View>
  );
}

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

/**
 * The film's phone — stays on stage; the camera drifts to each shot's pose and the screens dissolve inside.
 * Transform / opacity on the phone only (no Liquid Glass inside it).
 */
function FilmPhone({ height, index }: { height: number; index: number }) {
  const reduceMotion = useReducedMotion();
  const rotY = useSharedValue(SHOT_IN.rotY);
  const rotZ = useSharedValue(SHOT_IN.rotZ);
  const sc = useSharedValue(SHOT_IN.scale);
  const tx = useSharedValue(SHOT_IN.x);
  const ty = useSharedValue(SHOT_IN.y);
  const op = useSharedValue(0);
  const first = useRef(true);

  useEffect(() => {
    const shot = SHOTS[index];
    const last = index === SLIDES.length - 1;
    // first shot lands quickly (the reveal), later shots drift over the whole shot like a slow dolly
    const dur = reduceMotion ? 0 : first.current ? 1100 : SLIDE_MS;
    const ease = first.current ? Easing.bezier(0.23, 1, 0.32, 1) : Easing.inOut(Easing.cubic);
    first.current = false;
    rotY.set(withTiming(shot.rotY, { duration: dur, easing: ease }));
    rotZ.set(withTiming(shot.rotZ, { duration: dur, easing: ease }));
    sc.set(withTiming(shot.scale, { duration: last ? 700 : dur, easing: ease }));
    tx.set(withTiming(shot.x, { duration: dur, easing: ease }));
    ty.set(withTiming(shot.y, { duration: last ? 700 : dur, easing: ease }));
    op.set(withTiming(last ? 0 : 1, { duration: last ? 500 : 600 }));
  }, [index]);

  const camera = useAnimatedStyle(() => ({
    opacity: op.get(),
    transform: [
      { perspective: 1000 },
      { translateX: tx.get() },
      { translateY: ty.get() },
      { rotateY: `${rotY.get()}deg` },
      { rotateZ: `${rotZ.get()}deg` },
      { scale: sc.get() },
    ],
  }));

  return (
    <Animated.View style={camera}>
      <PhoneFrame height={height}>
        {SCREEN_KEYS.map((key) => (
          <FilmScreen key={key} source={SCREENS[key]!} active={SLIDES[index] === key || (index === SLIDES.length - 1 && key === SCREEN_KEYS[SCREEN_KEYS.length - 1])} />
        ))}
      </PhoneFrame>
    </Animated.View>
  );
}

/** Last shot — all the screens gathered into a slow, endless carousel in the background */
function FilmCarousel({ height, visible }: { height: number; visible: boolean }) {
  const reduceMotion = useReducedMotion();
  const op = useSharedValue(0);
  const drift = useSharedValue(0);
  const phoneH = height * 0.7;
  const phoneW = (phoneH - PHONE_BEZEL * 2) / SCREEN_RATIO + PHONE_BEZEL * 2;
  const gap = 14;
  const loopW = SCREEN_KEYS.length * (phoneW + gap);

  useEffect(() => {
    op.set(withTiming(visible ? 1 : 0, { duration: visible ? 900 : 300 }));
    if (visible && !reduceMotion) {
      drift.set(0);
      drift.set(withRepeat(withTiming(1, { duration: 16000, easing: Easing.linear }), -1));
    } else {
      cancelAnimation(drift);
    }
  }, [visible]);

  const row = useAnimatedStyle(() => ({
    opacity: op.get() * 0.85,
    transform: [{ translateX: (IS_RTL_UI ? 1 : -1) * drift.get() * loopW }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-start', paddingTop: 8, overflow: 'hidden' }]}>
      <Animated.View style={[{ flexDirection: 'row', direction: 'ltr', gap }, IS_RTL_UI ? { alignSelf: 'flex-end' } : null, row]}>
        {[...SCREEN_KEYS, ...SCREEN_KEYS, ...SCREEN_KEYS].map((key, i) => (
          <PhoneFrame key={`${key}-${i}`} height={phoneH}>
            <Image source={SCREENS[key]!} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={0} />
          </PhoneFrame>
        ))}
      </Animated.View>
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

function ProgressBar({ index, current, progress }: { index: number; current: number; progress: SharedValue<number> }) {
  const { P, styles } = usePremiumTheme();
  const fill = useAnimatedStyle(() => ({
    width: `${(index < current ? 1 : index > current ? 0 : progress.get()) * 100}%`,
  }));
  return (
    <View style={[styles.progressTrack, { backgroundColor: P.hair }]}>
      <Animated.View style={[styles.progressFill, { backgroundColor: P.ink }, IS_RTL_UI ? { right: 0 } : { left: 0 }, fill]} />
    </View>
  );
}

export default function PremiumIntroScreen() {
  const { P, styles } = usePremiumTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const [index, setIndex] = useState(0);
  const [stageW, setStageW] = useState(0);
  const [visualH, setVisualH] = useState(0);
  const progress = useSharedValue(0);
  const paused = useRef(false);

  const goTo = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, next));
    setIndex((cur) => {
      if (clamped !== cur) void HapticFeedback.select();
      return clamped;
    });
  }, []);

  // Run the current slide's bar from `from`; at the end move on (the last slide stays)
  const run = useCallback(
    (from: number) => {
      cancelAnimation(progress);
      progress.set(from);
      if (reduceMotion) return;
      const at = index;
      progress.set(
        withTiming(1, { duration: SLIDE_MS * (1 - from), easing: Easing.linear }, (finished) => {
          if (finished && at < SLIDES.length - 1) runOnJS(goTo)(at + 1);
        }),
      );
    },
    [goTo, index, progress, reduceMotion],
  );

  useEffect(() => {
    run(0);
    return () => cancelAnimation(progress);
  }, [index]);

  useEffect(() => {
    void HapticFeedback.navigate();
  }, []);

  const pause = () => {
    paused.current = true;
    cancelAnimation(progress);
  };
  const resume = () => {
    if (!paused.current) return;
    paused.current = false;
    run(progress.get());
  };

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
  // The reading-forward side moves on (left in Hebrew / Arabic, right in English)
  const tapSide = (x: number) => {
    if (paused.current) return;
    const forward = IS_RTL_UI ? x < stageW / 2 : x > stageW / 2;
    goTo(index + (forward ? 1 : -1));
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle={P.dark ? 'light-content' : 'dark-content'} />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.progressRow}>
          {SLIDES.map((_, i) => (
            <ProgressBar key={i} index={i} current={index} progress={progress} />
          ))}
        </View>
        <View style={styles.topRow}>
          <Text style={styles.brandText}>DarkPool Premium</Text>
          <Pressable onPress={close} hitSlop={8} accessibilityRole="button" accessibilityLabel={k('close')}>
            <Glass radius={20} style={styles.closeInner}>
              <Ionicons name="close" size={20} color={P.ink} />
            </Glass>
          </Pressable>
        </View>
      </View>

      {/* Stage — tap a side to move, hold to pause */}
      <Pressable
        style={styles.stage}
        onLayout={(e) => setStageW(e.nativeEvent.layout.width)}
        onPress={(e) => tapSide(e.nativeEvent.locationX)}
        onLongPress={pause}
        onPressOut={resume}
        delayLongPress={220}
        accessibilityRole="adjustable"
        accessibilityLabel={k(text.title)}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => goTo(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      >
        <View style={styles.slide} pointerEvents="none">
          <View style={styles.visualWrap} onLayout={(e) => setVisualH(e.nativeEvent.layout.height)}>
            {visualH > 0 ? (
              <>
                <FilmCarousel height={visualH} visible={slide === 'all'} />
                <FilmPhone height={Math.min(visualH - 40, 520)} index={index} />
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
      </Pressable>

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
    topRow: { flexDirection: ROW, alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
    brandText: { color: P.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
    closeInner: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },

    stage: { flex: 1 },
    slide: { flex: 1, paddingHorizontal: 20 },
    visualWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    visualInner: { alignSelf: 'stretch' },
    perksOverlay: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    phoneShadow: {
      shadowColor: '#000',
      shadowOpacity: P.dark ? 0.6 : 0.28,
      shadowRadius: 30,
      shadowOffset: { width: 0, height: 22 },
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

    visualCard: { padding: 18, gap: 12 },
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
