/**
 * Premium — story pages. Opens from a locked Premium group (and «Join Premium»).
 *
 * Full-screen slides that run like stories: progress bars on top, auto-advance, tap a side to move
 * (reading-forward side = next), hold to pause. One system per slide with a large glass visual of what it
 * looks like in the app; the starting price and the button stay at the bottom on every slide.
 * Follows the app theme. The CTA replaces this screen with SubscriptionPlans.
 */
import i18n from '../../lib/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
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
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../services/supabase';
import { formatDisclosedAmountRangeCompact } from '../DarkPool/utils/congressTradeDisplay';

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

const SLIDE_MS = 5200;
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

type SlideKey = 'intro' | 'room' | 'insiders' | 'academy' | 'journal' | 'all';
const SLIDES: SlideKey[] = ['intro', 'room', 'insiders', 'academy', 'journal', 'all'];
const SLIDE_TEXT: Record<SlideKey, { title: string; sub: string }> = {
  intro: { title: 'title', sub: 'sub' },
  room: { title: 'roomT', sub: 'roomS' },
  insiders: { title: 'insT', sub: 'insS' },
  academy: { title: 'acaT', sub: 'acaS' },
  journal: { title: 'jrnT', sub: 'jrnS' },
  all: { title: 'allT', sub: 'allS' },
};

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

/** The bull & bear blurred into a soft green light, faded into the page with a vignette */
function Glow({ size = 340 }: { size?: number }) {
  const { P } = usePremiumTheme();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', opacity: P.dark ? 1 : 0.5 }]}>
        <Image
          source={MARK}
          style={{ width: size, height: size * (158 / 215) }}
          contentFit="contain"
          tintColor={P.green}
          blurRadius={30}
        />
      </View>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <RadialGradient id="pp-vignette" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0.4" stopColor={P.stage} stopOpacity={0} />
            <Stop offset="1" stopColor={P.stage} stopOpacity={1} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#pp-vignette)" />
      </Svg>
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

type LiveTrade = { tk: string; who: string; amt: string; buy: boolean };

/** Short role in the UI language — the filing's own title is long and English */
function roleShort(role: string | null | undefined): string | null {
  const r = role ?? '';
  if (/\bCEO\b|chief executive/i.test(r)) return k('roleCeo');
  if (/\bCFO\b|chief financial/i.test(r)) return k('roleCfo');
  if (/\bCOO\b|chief operating/i.test(r)) return k('roleCoo');
  if (/chair/i.test(r)) return k('roleChair');
  if (/president/i.test(r)) return k('rolePres');
  if (/director/i.test(r)) return k('roleDir');
  if (/10%/.test(r)) return k('roleOwner');
  return null;
}

const usdShort = (v: number) =>
  v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`;

/**
 * Real trades for the insiders slide: the biggest insider buy and sale of the last two weeks and the latest
 * congressional trade. Falls back to the sample rows when the query is empty / fails.
 */
async function fetchLiveTrades(): Promise<LiveTrade[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const pick = async (code: 'P' | 'S') => {
    const { data } = await supabase
      .from('dark_pool_insider_buys')
      .select('ticker, insider_name, insider_role, value')
      .eq('transaction_type', code)
      .gte('filed_at', since)
      .gt('value', 0)
      .order('value', { ascending: false })
      .limit(1);
    const r = data?.[0] as { ticker: string; insider_name: string; insider_role: string | null; value: number } | undefined;
    if (!r?.ticker) return null;
    const role = roleShort(r.insider_role);
    // RLM: keeps the RTL base when the line starts with a Latin name (comma after the name)
    const who = `${IS_RTL_UI ? '\u200f' : ''}${r.insider_name}${role ? `, ${role}` : ''}`;
    return { tk: String(r.ticker).toUpperCase(), who, amt: usdShort(Number(r.value)), buy: code === 'P' };
  };
  const congress = async () => {
    const { data } = await supabase
      .from('dark_pool_congress_trades')
      .select('ticker, politician_name, amount_label, transaction_type')
      .not('ticker', 'is', null)
      .order('filed_at', { ascending: false })
      .limit(1);
    const r = data?.[0] as { ticker: string; politician_name: string; amount_label: string | null; transaction_type: string | null } | undefined;
    if (!r?.ticker) return null;
    return {
      tk: String(r.ticker).toUpperCase(),
      who: `${IS_RTL_UI ? '\u200f' : ''}${r.politician_name}`,
      amt: formatDisclosedAmountRangeCompact(r.amount_label) ?? '—',
      buy: !/sell|sale/i.test(r.transaction_type ?? ''),
    };
  };
  const rows = await Promise.all([pick('P'), congress(), pick('S')]);
  return rows.filter((r): r is LiveTrade => !!r);
}

/** The large visual of each slide — what the system looks like in the app */
function SlideVisual({ which, live }: { which: SlideKey; live?: LiveTrade[] }) {
  const { P, styles } = usePremiumTheme();

  if (which === 'intro') {
    return (
      <View style={styles.introVisual}>
        <Glow size={360} />
        <Image source={MARK} style={styles.introMark} contentFit="contain" tintColor={P.green} />
      </View>
    );
  }

  if (which === 'room') {
    const msgs = [
      { n: k('m1n'), t: k('m1t'), time: '15:32', tone: 'soft' as const },
      { n: k('m2n'), t: k('m2t'), time: '15:33', tone: 'green' as const },
      { n: k('m3n'), t: k('m3t'), time: '15:35', tone: 'soft' as const },
    ];
    return (
      <Glass radius={28} style={styles.visualCard}>
        <CardHead icon="people-outline" label={k('roomLabel')} live />
        {msgs.map((m, i) => (
          <View key={i} style={styles.msgRow}>
            <Avatar letter={m.n.slice(0, 1)} tone={m.tone} />
            <View style={[styles.bubble, { backgroundColor: P.soft }]}>
              <View style={styles.bubbleHead}>
                <Text style={[styles.bubbleName, { color: m.tone === 'green' ? P.green : P.ink }]}>{m.n}</Text>
                <Text style={styles.bubbleTime}>{m.time}</Text>
              </View>
              <Text style={styles.bubbleText}>{m.t}</Text>
            </View>
          </View>
        ))}
      </Glass>
    );
  }

  if (which === 'insiders') {
    const sample = [
      { tk: 'NVDA', who: k('r1w'), amt: '$2.4M', buy: true },
      { tk: 'AAPL', who: k('r2w'), amt: '$15K–$50K', buy: true },
      { tk: 'META', who: k('r3w'), amt: '$1.1M', buy: false },
    ];
    // Real recent trades when they loaded (all three), otherwise the sample
    const rows = live && live.length === 3 ? live : sample;
    return (
      <Glass radius={28} style={styles.visualCard}>
        <CardHead icon="eye-outline" label={k('insLabel')} />
        {rows.map((r, i) => (
          <View
            key={`${r.tk}-${i}`}
            style={[styles.tradeRow, i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: P.hair }]}
          >
            <View style={[styles.tickerDot, { backgroundColor: P.soft }]}>
              <Text style={styles.tickerDotText}>{r.tk.slice(0, 1)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.tradeTicker}>{r.tk}</Text>
              <Text style={styles.tradeWho} numberOfLines={1}>
                {r.who}
              </Text>
            </View>
            <View style={styles.tradeEnd}>
              <Text style={[styles.tradeAmt, { color: r.buy ? P.green : P.red }]}>{r.amt}</Text>
              <View style={[styles.sideChip, { backgroundColor: r.buy ? P.greenSoft : P.redSoft }]}>
                <Text style={[styles.sideChipText, { color: r.buy ? P.green : P.red }]}>
                  {r.buy ? k('insBuy') : k('insSell')}
                </Text>
              </View>
            </View>
          </View>
        ))}
      </Glass>
    );
  }

  if (which === 'academy') {
    const lessons = [
      { t: k('l1'), state: 'done' },
      { t: k('l2'), state: 'done' },
      { t: k('l3'), state: 'now' },
      { t: k('l4'), state: 'next' },
    ] as const;
    return (
      <Glass radius={28} style={styles.visualCard}>
        <CardHead icon="school-outline" label={k('acaLabel')} />
        <Text style={styles.courseTitle}>{k('acaCourse')}</Text>
        <View style={[styles.track, { backgroundColor: P.soft }]}>
          <View style={[styles.trackFill, { backgroundColor: P.green }, IS_RTL_UI ? { right: 0 } : { left: 0 }]} />
        </View>
        {lessons.map((l, i) => (
          <View key={i} style={styles.lessonRow}>
            <View
              style={[
                styles.lessonDot,
                l.state === 'done' && { backgroundColor: P.green, borderColor: P.green },
                l.state === 'now' && { borderColor: P.green },
                l.state === 'next' && { borderColor: P.hair },
              ]}
            >
              {l.state === 'done' ? <Ionicons name="checkmark" size={12} color={P.ctaText} /> : null}
              {l.state === 'now' ? <View style={[styles.lessonNow, { backgroundColor: P.green }]} /> : null}
            </View>
            <Text style={[styles.lessonText, l.state === 'next' && { color: P.ink3 }]} numberOfLines={1}>
              {l.t}
            </Text>
          </View>
        ))}
      </Glass>
    );
  }

  if (which === 'journal') {
    const bars = [0.35, 0.6, -0.3, 0.75, 0.45, -0.2, 0.9, 0.5, -0.15, 0.65, 0.8, 0.4];
    return (
      <Glass radius={28} style={styles.visualCard}>
        <CardHead icon="book-outline" label={k('jrnLabel')} />
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={[styles.statValue, { color: P.green }]}>+8.2%</Text>
            <Text style={styles.statLabel}>{k('jRet')}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>64%</Text>
            <Text style={styles.statLabel}>{k('jWin')}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>28</Text>
            <Text style={styles.statLabel}>{k('jTrades')}</Text>
          </View>
        </View>
        <View style={styles.bars}>
          {bars.map((b, i) => (
            <View
              key={i}
              style={[styles.bar, { height: 6 + Math.abs(b) * 56, backgroundColor: b >= 0 ? P.green : P.red, opacity: b >= 0 ? 0.9 : 0.75 }]}
            />
          ))}
        </View>
      </Glass>
    );
  }

  // all — everything Premium includes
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

  const liveTrades = useQuery({ queryKey: ['premium', 'live-trades'], queryFn: fetchLiveTrades, staleTime: 10 * 60_000 });
  const [index, setIndex] = useState(0);
  const [stageW, setStageW] = useState(0);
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
        <Animated.View key={slide} entering={FadeIn.duration(260)} style={styles.slide} pointerEvents="none">
          <View style={styles.visualWrap}>
            {slide !== 'intro' ? <Glow size={300} /> : null}
            <Animated.View entering={FadeInDown.duration(420).easing(EASE_OUT)} style={styles.visualInner}>
              <SlideVisual which={slide} live={liveTrades.data} />
            </Animated.View>
          </View>
          <Animated.View entering={FadeInDown.duration(420).delay(80).easing(EASE_OUT)} style={styles.textBlock}>
            <Text style={styles.title}>{k(text.title)}</Text>
            <Text style={styles.subtitle}>{k(text.sub)}</Text>
          </Animated.View>
        </Animated.View>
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
    visualWrap: { flex: 1, justifyContent: 'center' },
    visualInner: { alignSelf: 'stretch' },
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

    perkRow: { flexDirection: ROW, alignItems: 'center', gap: 12, height: 46 },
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
