import { APP_TYPE } from './appType';
import { UI_DIR } from '../../lib/i18n/direction';
/**
 * SkeletonLoader - ספריית skeleton placeholders לכל סוגי התוכן
 * משמש להצגת מבנה התוכן במהלך טעינה במקום spinners
 */

import React, { useEffect } from 'react';
import { View, Animated, StyleSheet, ViewStyle } from 'react-native';
import { useDesignTokens } from './DesignTokens';
import { LIGHT_CANVAS, brandGreenAlpha } from './designTokensStatic';
import UICard from './UICard';
import { APP_LAYOUT, UI_CARD_RADIUS } from './appLayout';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { blackAlpha, whiteAlpha } from '../../components/ui/designTokensStatic';

/**
 * Yoga בשורש LTR (App.tsx) גם כש-forceRTL פעיל.
 * הסקלטונים האלה חייבים `row` כמו הכרטיס האמיתי — לא row-reverse
 * (ListItemSkeleton של רשימת מניות נשאר נפרד).
 */
export const EARNINGS_REPORT_SKELETON_LAYOUT = {
  rowDirection: 'row' as const,
  accentBar: 'left' as const,
  logoOnStart: true,
  revenueBeforeEps: true,
};

export const ECONOMIC_EVENT_SKELETON_LAYOUT = {
  rowDirection: 'row' as const,
  accentBar: 'right' as const,
  titleBeforeTimeBadge: true,
  metricsRowDirection: 'row' as const,
};

/** לולאה אחת לכל המסך — לא N שימרים עם delay מדורג. */
const SHARED_PULSE = new Animated.Value(0.3);
let sharedPulseLoop: Animated.CompositeAnimation | null = null;
let sharedPulseRetain = 0;

/** עצירה דחויה: שלד שמתחלף בשלד (מסך טעינה → טעינת טאב) ממשיך את אותו פעימה בלי איפוס — אחרת מהבהב */
let sharedPulseStopTimer: ReturnType<typeof setTimeout> | null = null;

function retainSharedSkeletonPulse(): Animated.Value {
  if (sharedPulseStopTimer) {
    clearTimeout(sharedPulseStopTimer);
    sharedPulseStopTimer = null;
  }
  if (sharedPulseRetain === 0 && !sharedPulseLoop) {
    sharedPulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(SHARED_PULSE, {
          toValue: 0.65,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(SHARED_PULSE, {
          toValue: 0.3,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    );
    sharedPulseLoop.start();
  }
  sharedPulseRetain += 1;
  return SHARED_PULSE;
}

function releaseSharedSkeletonPulse(): void {
  sharedPulseRetain = Math.max(0, sharedPulseRetain - 1);
  if (sharedPulseRetain === 0 && !sharedPulseStopTimer) {
    sharedPulseStopTimer = setTimeout(() => {
      sharedPulseStopTimer = null;
      if (sharedPulseRetain > 0) return;
      sharedPulseLoop?.stop();
      sharedPulseLoop = null;
      SHARED_PULSE.setValue(0.3);
    }, 400);
  }
}

interface SkeletonBoxProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
  /** נשמר לתאימות API — לא מדורג יותר (גורם לעשרות לולאות מקבילות). */
  delay?: number;
}

/**
 * קופסת Skeleton בסיסית עם אנימציה
 */
export const SkeletonBox: React.FC<SkeletonBoxProps> = ({
  width = '100%',
  height = 20,
  borderRadius = 8,
  style,
}) => {
  const tokens = useDesignTokens();
  // לפי ערכת הנושא — בבהיר שחור 18% (כפול הפעימה 0.3–0.65 ≈ 5–12%; ב-8% השלד כמעט לא נראה)
  const fill = String(tokens.colors.background.primary) === LIGHT_CANVAS ? blackAlpha(0.18) : whiteAlpha(0.12);
  useEffect(() => {
    retainSharedSkeletonPulse();
    return () => {
      releaseSharedSkeletonPulse();
    };
  }, []);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: fill,
          opacity: SHARED_PULSE,
        },
        style,
      ]}
    />
  );
};

/**
 * שורת טקסט בטעינה — תופסת בדיוק את ה-lineHeight של הטקסט האמיתי, והצורה ממורכזת בה אנכית.
 * כך הגבהים והמרווחים של השלד זהים למסך הטעון, ושום דבר לא קופץ כשהתוכן מגיע
 * (אותו עיקרון כמו SkLine בשלד יומן המסחר).
 *
 * align — יישור אופקי בתוך ההורה: 'flex-start' (ברירת מחדל) / 'flex-end' / 'center'.
 * בעץ direction:UI_DIR ‏flex-start = תחילת השורה בשפה; בעץ «פיזי» (row-reverse, textAlign:'right') — 'flex-end'.
 */
export function SkeletonLine({
  lineHeight,
  width,
  box,
  align = 'flex-start',
  style,
}: {
  lineHeight: number;
  width: number | `${number}%`;
  /** גובה הצורה (ברירת מחדל ~70% מהשורה) */
  box?: number;
  align?: 'flex-start' | 'flex-end' | 'center';
  style?: ViewStyle;
}) {
  const h = box ?? Math.round(lineHeight * 0.7);
  return (
    <View style={[{ height: lineHeight, justifyContent: 'center', alignItems: align }, style]}>
      <SkeletonBox width={width} height={h} borderRadius={Math.min(8, h / 2)} />
    </View>
  );
}

/**
 * Skeleton לכרטיס פיד (DarkPool, Community)
 */
interface CardSkeletonProps {
  delay?: number;
}

export const CardSkeleton: React.FC<CardSkeletonProps> = ({ delay = 0 }) => {
  const tokens = useDesignTokens();

  return (
    <UICard
      variant="glass"
      glassIntensity="light"
      padding="none"
      disableBlur
      style={{
        borderRadius: tokens.borderRadius['2xl'],
        backgroundColor: 'transparent',
        marginBottom: 8,
        ...tokens.shadows.none,
      }}
    >
    <View
      style={{
        padding: tokens.spacing.base,
        gap: tokens.spacing.md,
        // direction:'rtl' כבר מתחיל מימין — row / flex-start (row-reverse + flex-end היפכו בחזרה לשמאל)
        direction: UI_DIR,
      }}
    >
      {/* Header row */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <SkeletonBox width={44} height={44} borderRadius={22} delay={delay} />
        <View style={{ flex: 1, gap: 6, alignItems: 'flex-start' }}>
          <SkeletonBox width="60%" height={16} delay={delay + 50} />
          <SkeletonBox width="40%" height={12} delay={delay + 100} />
        </View>
      </View>

      {/* Content */}
      <View style={{ gap: 8, alignItems: 'flex-start' }}>
        <SkeletonBox width="100%" height={14} delay={delay + 150} />
        <SkeletonBox width="85%" height={14} delay={delay + 200} />
        <SkeletonBox width="70%" height={14} delay={delay + 250} />
      </View>

      {/* Footer */}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <SkeletonBox width={60} height={12} delay={delay + 300} />
        <SkeletonBox width={80} height={12} delay={delay + 350} />
      </View>
    </View>
    </UICard>
  );
};

/**
 * שורת רשימה בעברית: אווטאר מימין, קווי טקסט לידו (יישור ימין), מספר משמאל.
 *
 * עץ Dark Pool הוא RTL (`direction: UI_DIR` + `row`, לא `row-reverse`).
 * `rtl` + `row-reverse` = היפוך כפול (אווטאר משמאל). `flex-end` בעץ RTL
 * דוחף את קווי הטקסט לשמאל — לכן `flex-start` (= ימין פיזי ב-RTL).
 */
export const listItemSkeletonRowStyle: ViewStyle = {
  flexDirection: 'row',
  alignItems: 'center',
  paddingHorizontal: 16,
  paddingVertical: 10,
  gap: 12,
  direction: UI_DIR,
};

export const listItemSkeletonTextStyle: ViewStyle = {
  flex: 1,
  gap: 8,
  alignItems: 'flex-start',
};

/**
 * Skeleton לפריט ברשימה
 */
interface ListItemSkeletonProps {
  delay?: number;
  showAvatar?: boolean;
}

export const ListItemSkeleton: React.FC<ListItemSkeletonProps> = ({
  delay = 0,
  showAvatar = true,
}) => {
  return (
    <View style={listItemSkeletonRowStyle}>
      {showAvatar && <SkeletonBox width={50} height={50} borderRadius={25} delay={delay} />}
      <View style={listItemSkeletonTextStyle}>
        <SkeletonBox width="60%" height={13} delay={delay + 50} />
        <SkeletonBox width="80%" height={11} delay={delay + 100} />
      </View>
      <SkeletonBox width={36} height={11} delay={delay + 150} />
    </View>
  );
};

/**
 * Skeleton לפרופיל משתמש
 */
interface ProfileSkeletonProps {
  delay?: number;
}

export const ProfileSkeleton: React.FC<ProfileSkeletonProps> = ({ delay = 0 }) => {
  const tokens = useDesignTokens();

  return (
    <View style={{ padding: tokens.spacing.lg, gap: tokens.spacing.lg, direction: UI_DIR }}>
      {/* Avatar + Name */}
      <View style={{ alignItems: 'center', gap: 12 }}>
        <SkeletonBox width={88} height={88} borderRadius={44} delay={delay} />
        <SkeletonBox width={150} height={20} delay={delay + 50} />
        <SkeletonBox width={120} height={14} delay={delay + 100} />
      </View>

      {/* Stats */}
      <View
        style={{
          flexDirection: 'row-reverse',
          justifyContent: 'space-around',
          gap: tokens.spacing.md,
        }}
      >
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ alignItems: 'center', gap: 6 }}>
            <SkeletonBox width={60} height={16} delay={delay + 150 + i * 50} />
            <SkeletonBox width={40} height={12} delay={delay + 200 + i * 50} />
          </View>
        ))}
      </View>

      {/* Bio */}
      <View style={{ gap: 8, alignItems: 'flex-end' }}>
        <SkeletonBox width="100%" height={14} delay={delay + 350} />
        <SkeletonBox width="90%" height={14} delay={delay + 400} />
        <SkeletonBox width="60%" height={14} delay={delay + 450} />
      </View>
    </View>
  );
};

/**
 * Skeleton לגרף
 */
interface ChartSkeletonProps {
  delay?: number;
  height?: number;
}

export const ChartSkeleton: React.FC<ChartSkeletonProps> = ({ delay = 0, height = 200 }) => {
  const tokens = useDesignTokens();

  return (
    <View
      style={{
        height,
        padding: tokens.spacing.base,
        gap: tokens.spacing.sm,
        direction: UI_DIR,
      }}
    >
      {/* Title */}
      <View style={{ alignItems: 'flex-end' }}>
        <SkeletonBox width="40%" height={16} delay={delay} />
      </View>

      {/* Chart area */}
      <View style={{ flex: 1, justifyContent: 'flex-end', gap: 8 }}>
        {[0.8, 0.6, 0.9, 0.4, 0.7, 0.5].map((heightRatio, i) => (
          <View key={i} style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 4 }}>
            <SkeletonBox
              width="100%"
              height={Math.round((height - 60) * heightRatio)}
              borderRadius={4}
              delay={delay + i * 50}
            />
          </View>
        ))}
      </View>

      {/* X-axis labels */}
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <SkeletonBox key={i} width={30} height={10} delay={delay + 300 + i * 30} />
        ))}
      </View>
    </View>
  );
};

/**
 * Skeleton לגרף קו (פרופיל אינסיידרים) — באותה פריסה כמו הגרף האמיתי:
 * אזור בגובה הגרף עם קו גלי ומילוי עדין, ומתחתיו שורת כפתורי התקופות.
 */
interface LineChartSkeletonProps {
  height?: number;
  periods?: number;
}

export const LineChartSkeleton: React.FC<LineChartSkeletonProps> = ({ height = 220, periods = 5 }) => {
  const tokens = useDesignTokens();
  // לפי ערכת הנושא (לבן בכהה, כהה בבהיר)
  const ink = tokens.colors.text.primary;
  const [w, setW] = React.useState(0);
  useEffect(() => {
    retainSharedSkeletonPulse();
    return () => {
      releaseSharedSkeletonPulse();
    };
  }, []);

  // קו שנראה כמו גרף מניה אמיתי: מגמה עולה + תנודות בכמה תדירויות (דטרמיניסטי — לא קופץ בין רינדורים)
  const left = 10;
  const right = Math.max(left, w - 10);
  const top = 12;
  const bottom = height - 10;
  const N = 72;
  const raw: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    raw.push(
      t * 0.55 +
        Math.sin(t * 9.1 + 0.4) * 0.09 +
        Math.sin(t * 23.7 + 1.3) * 0.045 +
        Math.sin(t * 57.3 + 2.1) * 0.022 +
        (t > 0.42 && t < 0.58 ? -Math.sin(((t - 0.42) / 0.16) * Math.PI) * 0.12 : 0)
    );
  }
  const lo = Math.min(...raw);
  const hi = Math.max(...raw);
  let d = '';
  raw.forEach((v, i) => {
    const x = left + ((right - left) * i) / (N - 1);
    // 15% שוליים מלמעלה/למטה כמו בגרף
    const y = top + (bottom - top) * (0.85 - ((v - lo) / (hi - lo || 1)) * 0.7);
    d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const fill = w > 0 ? `${d} L ${right} ${bottom} L ${left} ${bottom} Z` : '';

  return (
    <View>
      <Animated.View
        style={{ height, opacity: SHARED_PULSE }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
      >
        {w > 0 ? (
          <Svg width={w} height={height}>
            <Defs>
              <LinearGradient id="skelGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={ink} stopOpacity={0.14} />
                <Stop offset="100%" stopColor={ink} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d={fill} fill="url(#skelGrad)" />
            <Path
              d={d}
              stroke={ink}
              strokeOpacity={0.22}
              strokeWidth={2.5}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </Svg>
        ) : null}
      </Animated.View>
      {/* שורת התקופות — כמו periodsRow בגרף (periods={0}: הגרף בלבד — כשבורר התקופות הוא רכיב אמיתי נפרד) */}
      {periods > 0 ? (
        <View style={{ direction: UI_DIR, flexDirection: 'row', gap: 8, paddingTop: 6 }}>
          {Array.from({ length: periods }, (_, i) => (
            <SkeletonBox key={i} width={44} height={30} borderRadius={15} />
          ))}
        </View>
      ) : null}
    </View>
  );
};

/**
 * Skeleton להודעת צ'אט
 */
interface MessageSkeletonProps {
  delay?: number;
  isMe?: boolean;
}

export const MessageSkeleton: React.FC<MessageSkeletonProps> = ({ delay = 0, isMe = false }) => {
  const tokens = useDesignTokens();

  return (
    <View
      style={{
        flexDirection: isMe ? 'row' : 'row-reverse',
        alignItems: 'flex-end',
        paddingHorizontal: 16,
        paddingVertical: 6,
        gap: 8,
      }}
    >
      {!isMe && <SkeletonBox width={32} height={32} borderRadius={16} delay={delay} />}
      <View
        style={{
          maxWidth: '70%',
          backgroundColor: isMe
            ? brandGreenAlpha(0.15)
            : tokens.colors.background.secondary,
          borderRadius: 16,
          padding: 12,
          gap: 6,
        }}
      >
        {!isMe && <SkeletonBox width={80} height={11} delay={delay + 50} />}
        <SkeletonBox width="100%" height={13} delay={delay + 100} />
        <SkeletonBox width="80%" height={13} delay={delay + 150} />
      </View>
    </View>
  );
};

/**
 * Skeleton לכרטיס עסקה (Trade card)
 */
export const TradeCardSkeleton: React.FC<CardSkeletonProps> = ({ delay = 0 }) => {
  const tokens = useDesignTokens();

  return (
    <UICard
      variant="glass"
      glassIntensity="light"
      padding="none"
      disableBlur
      style={{
        borderRadius: tokens.borderRadius['2xl'],
        backgroundColor: 'transparent',
        marginBottom: 8,
        ...tokens.shadows.none,
      }}
    >
    <View
      style={{
        padding: tokens.spacing.base,
        gap: tokens.spacing.sm,
        direction: UI_DIR,
      }}
    >
      {/* Header */}
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
          <SkeletonBox width={36} height={36} borderRadius={18} delay={delay} />
          <View style={{ gap: 4, alignItems: 'flex-end' }}>
            <SkeletonBox width={100} height={14} delay={delay + 50} />
            <SkeletonBox width={70} height={11} delay={delay + 100} />
          </View>
        </View>
        <SkeletonBox width={60} height={12} delay={delay + 150} />
      </View>

      {/* Ticker + Amount */}
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
        <SkeletonBox width={80} height={20} delay={delay + 200} />
        <SkeletonBox width={100} height={18} delay={delay + 250} />
      </View>

      {/* Details */}
      <View style={{ gap: 6, alignItems: 'flex-end' }}>
        <SkeletonBox width="100%" height={12} delay={delay + 300} />
        <SkeletonBox width="75%" height={12} delay={delay + 350} />
      </View>
    </View>
    </UICard>
  );
};

/**
 * Skeleton לטבלה
 */
interface TableSkeletonProps {
  rows?: number;
  delay?: number;
}

export const TableSkeleton: React.FC<TableSkeletonProps> = ({ rows = 5, delay = 0 }) => {
  const tokens = useDesignTokens();

  return (
    <View style={{ gap: 0 }}>
      {/* Header */}
      <View
        style={{
          flexDirection: 'row-reverse',
          paddingHorizontal: 16,
          paddingVertical: 12,
          gap: 12,
          borderBottomWidth: 1,
          borderBottomColor: tokens.colors.border.divider,
        }}
      >
        <SkeletonBox width="30%" height={12} delay={delay} />
        <SkeletonBox width="25%" height={12} delay={delay + 30} />
        <SkeletonBox width="20%" height={12} delay={delay + 60} />
        <SkeletonBox width="25%" height={12} delay={delay + 90} />
      </View>

      {/* Rows */}
      {Array.from({ length: rows }).map((_, i) => (
        <View
          key={i}
          style={{
            flexDirection: 'row-reverse',
            paddingHorizontal: 16,
            paddingVertical: 10,
            gap: 12,
            borderBottomWidth: i < rows - 1 ? 1 : 0,
            borderBottomColor: tokens.colors.border.divider,
          }}
        >
          <SkeletonBox width="30%" height={13} delay={delay + 120 + i * 50} />
          <SkeletonBox width="25%" height={13} delay={delay + 150 + i * 50} />
          <SkeletonBox width="20%" height={13} delay={delay + 180 + i * 50} />
          <SkeletonBox width="25%" height={13} delay={delay + 210 + i * 50} />
        </View>
      ))}
    </View>
  );
};

/**
 * Skeleton לגריד של פרופילים (DarkPool Explore)
 */
interface ProfileGridSkeletonProps {
  columns?: number;
  rows?: number;
  delay?: number;
}

export const ProfileGridSkeleton: React.FC<ProfileGridSkeletonProps> = ({
  columns = 2,
  rows = 3,
  delay = 0,
}) => {
  const tokens = useDesignTokens();

  return (
    <View style={{ gap: tokens.spacing.md }}>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <View
          key={rowIndex}
          style={{
            flexDirection: 'row-reverse',
            gap: tokens.spacing.md,
          }}
        >
          {Array.from({ length: columns }).map((_, colIndex) => (
            <View
              key={colIndex}
              style={{
                flex: 1,
                backgroundColor: tokens.colors.background.card,
                borderRadius: tokens.borderRadius.lg,
                padding: tokens.spacing.base,
                gap: tokens.spacing.sm,
                alignItems: 'center',
              }}
            >
              <SkeletonBox
                width={60}
                height={60}
                borderRadius={30}
                delay={delay + (rowIndex * columns + colIndex) * 50}
              />
              <SkeletonBox
                width="80%"
                height={14}
                delay={delay + (rowIndex * columns + colIndex) * 50 + 50}
              />
              <SkeletonBox
                width="60%"
                height={11}
                delay={delay + (rowIndex * columns + colIndex) * 50 + 100}
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
};

/**
 * Skeleton פשוט לטקסט
 */
interface TextSkeletonProps {
  lines?: number;
  delay?: number;
}

export const TextSkeleton: React.FC<TextSkeletonProps> = ({ lines = 3, delay = 0 }) => {
  return (
    <View style={{ gap: 8, alignItems: 'flex-end', direction: UI_DIR }}>
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonBox
          key={i}
          width={i === lines - 1 ? '70%' : '100%'}
          height={14}
          delay={delay + i * 50}
        />
      ))}
    </View>
  );
};

/**
 * Skeleton לכרטיס דיווח רווח — לוגו/טיקר בתחילת ה-row (שמאל פיזי),
 * badge בצד השני, Revenue ואז EPS. פס צבע משמאל. לא row-reverse.
 */
/** אותו מבנה כמו EarningsReportCard (screens/News/EarningsReportsTab) — כרטיס soft, פס צד, לוגו 40,
 *  טיקר + שם חברה, תגית Pre/After, קו מפריד ושני בלוקים (הכנסות | EPS) עם קו אנכי. */
export const EarningsReportSkeleton: React.FC<CardSkeletonProps> = ({ delay = 0 }) => {
  const tokens = useDesignTokens();
  const divider = tokens.colors.border.divider;
  // Same text slots as EarningsReportCard: label (cardMetricLabel) → value (cardBody) → caption, each at its real line height
  const metric = (side: 'left' | 'right') => (
    <View style={{ flex: 1, alignItems: 'center', [side === 'left' ? 'paddingRight' : 'paddingLeft']: 8 }}>
      <SkeletonLine lineHeight={APP_TYPE.cardMetricLabel.lineHeight} width={44} box={10} align="center" />
      <SkeletonLine
        lineHeight={APP_TYPE.cardBody.lineHeight}
        width={68}
        box={14}
        align="center"
        style={{ marginTop: APP_LAYOUT.cardTitleToSubtitleGap }}
      />
      <SkeletonLine lineHeight={APP_TYPE.caption.lineHeight} width={36} box={10} align="center" style={{ marginTop: 2 }} />
    </View>
  );
  return (
    <View style={{ marginHorizontal: APP_LAYOUT.screenPaddingHorizontal, marginBottom: APP_LAYOUT.cardStackGap }}>
      <UICard variant="soft" padding="lg" disableBlur style={{ borderRadius: UI_CARD_RADIUS }} contentContainerStyle={{ overflow: 'visible' }}>
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: 3, backgroundColor: divider }}
        />
        {/* Height comes from the content (no flex:1 here) — inside an auto-height card flex:1 collapses the rows */}
        <View style={{ alignSelf: 'stretch', alignItems: 'flex-start', paddingLeft: 15 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', flexGrow: 1, flexShrink: 1, marginRight: 8 }}>
              <SkeletonBox width={40} height={40} borderRadius={20} delay={delay} />
              <View style={{ flex: 1, marginLeft: APP_LAYOUT.cardTitleToBodyGap }}>
                <SkeletonLine lineHeight={APP_TYPE.cardTitle.lineHeight} width={52} box={15} />
                <SkeletonLine
                  lineHeight={APP_TYPE.cardSubtitle.lineHeight}
                  width="65%"
                  box={11}
                  style={{ marginTop: APP_LAYOUT.cardTitleToSubtitleGap }}
                />
              </View>
            </View>
            {/* Session pill — same height and shape as the «Pre Market» badge */}
            <SkeletonBox width={92} height={24} borderRadius={999} delay={delay + 60} />
          </View>
          <View style={{ marginTop: APP_LAYOUT.cardTitleToBodyGap, width: '100%' }}>
            <View style={{ height: 1, backgroundColor: divider, marginBottom: APP_LAYOUT.cardTitleToBodyGap }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', justifyContent: 'space-between' }}>
              {metric('left')}
              <View style={{ width: 1, height: 48, backgroundColor: divider, marginHorizontal: 8 }} />
              {metric('right')}
            </View>
          </View>
        </View>
      </UICard>
    </View>
  );
};

/**
 * Skeleton לאירוע ביומן כלכלי — כותרת ואז שעת דיווח, פס חשיבות מימין (flex sibling),
 * שלוש מטריקות (תוצאה / תחזית / קודם). לא row-reverse.
 */
/**
 * כרטיס אירוע כלכלי בטעינה — אותה מעטפת כמו EconomicEventCard (UICard soft, רדיוס, ריפוד):
 * כותרת + גלולת שעה, קו מפריד, שלוש עמודות ערך (תחזית / תוצאה / קודם) עם מפרידים, ופס חשיבות בצד.
 */
export const EconomicEventSkeleton: React.FC<CardSkeletonProps> = ({ delay = 0 }) => {
  const tokens = useDesignTokens();
  const divider = tokens.colors.border.divider;
  const cardPad = APP_LAYOUT.cardPadding;
  const metric = (d: number) => (
    <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
      <SkeletonBox width={40} height={10} delay={d} />
      <SkeletonBox width={56} height={14} delay={d + 30} />
    </View>
  );
  const sep = <View style={{ width: 1, height: 34, backgroundColor: divider, marginHorizontal: 8 }} />;
  return (
    <View style={{ marginHorizontal: APP_LAYOUT.screenPaddingHorizontal, marginBottom: APP_LAYOUT.cardStackGap }} pointerEvents="none">
      <UICard variant="soft" padding="none" disableBlur style={{ overflow: 'hidden', borderRadius: UI_CARD_RADIUS }}>
        <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
          <View style={{ flex: 1, alignItems: 'flex-end', padding: cardPad }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <View style={{ flex: 1, marginRight: APP_LAYOUT.cardTitleToBodyGap, alignItems: 'flex-end', gap: 6 }}>
                <SkeletonBox width="72%" height={15} delay={delay} />
              </View>
              <SkeletonBox width={56} height={24} borderRadius={999} delay={delay + 40} />
            </View>
            <View style={{ marginTop: APP_LAYOUT.cardTitleToBodyGap, width: '100%' }}>
              <View style={{ height: 1, backgroundColor: divider, marginBottom: APP_LAYOUT.cardTitleToBodyGap }} />
              <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-start', width: '100%' }}>
                {metric(delay + 60)}
                {sep}
                {metric(delay + 90)}
                {sep}
                {metric(delay + 120)}
              </View>
            </View>
          </View>
          {/* פס חשיבות בצד (כמו בכרטיס האמיתי) */}
          <View style={{ width: 4, backgroundColor: divider }} />
        </View>
      </UICard>
    </View>
  );
};

export const EarningsReportsListSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <View>
    {/* Same as the «Pre Market» divider at the top of the list (SectionDivider: 4 above, 16 below) */}
    <View style={{ alignItems: 'center', marginTop: 4, marginBottom: 16 }}>
      <SkeletonBox width={128} height={32} borderRadius={999} />
    </View>
    {Array.from({ length: count }).map((_, i) => (
      <EarningsReportSkeleton key={i} delay={i * 70} />
    ))}
  </View>
);

export const EconomicCalendarListSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <View>
    {Array.from({ length: count }).map((_, i) => (
      <EconomicEventSkeleton key={i} delay={i * 70} />
    ))}
  </View>
);

/** שורות רשימה בתוך טאב של יומן מסחר (עסקאות / היסטוריה / ניתוח / לוח שנה) — במקום עיגול טעינה */
export const JournalListSkeleton: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <View style={{ paddingTop: 8 }}>
    {Array.from({ length: rows }, (_, i) => (
      <ListItemSkeleton key={i} delay={i * 60} showAvatar />
    ))}
  </View>
);
