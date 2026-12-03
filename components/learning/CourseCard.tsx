import { ROOT_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  Dimensions,
  ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { CourseWithProgress } from '../../types/learning';
import UICard from '../ui/UICard';
import UIButton from '../ui/UIButton';
import { useDesignTokens } from '../ui/DesignTokens';
import { SkeletonBox, SkeletonLine } from '../ui/SkeletonLoader';
import { HapticFeedback } from '../../utils/hapticFeedback';
import {
  ACADEMY_CARD_RADIUS,
  academyCardWidth,
} from './academyCardLayout';
import { APP_LAYOUT } from '../ui/appLayout';
import {
  APP_TYPE,
  appPhysicalRightText,
  appCaptionStyle,
  appCardSubtitleStyle,
  appCardTitleStyle,
} from '../ui/appType';
import {
  getAcademyCourseAccentColor,
  getAcademyCourseAudience,
  getAcademyCourseSubtitle,
  getCourseDurationMinutes,
  getCourseLessonStats,
} from './academyCourses';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { whiteAlpha } from '../../components/ui/designTokensStatic';

/** @deprecated השתמשו ב־academyCardWidth — נשמר לתאימות */
export const CARD_WIDTH = academyCardWidth(Dimensions.get('window').width);

interface CourseCardProps {
  course: CourseWithProgress;
  onPress: (course: CourseWithProgress) => void;
  onEnroll?: (course: CourseWithProgress) => void;
  /** רוחב קבוע לכרטיס אופקי; אם לא מועבר — רוחב מלא */
  width?: number;
  /** בשורה אופקית: למתוח לגובה הכרטיס הגבוה בשורה (כל הכרטיסים באותו אורך, CTA בתחתית) */
  fillHeight?: boolean;
  /** גובה קבוע לכרטיס (מתאים למסך): המלל נגלל בתוך הכרטיס והכפתור נשאר בתחתית — לא נחתך מתחת לסרגל הניווט */
  height?: number;
  /** יש גישה לקורס (רכש / רשום) — «המשך למידה»; ברירת מחדל: רשום לקורס */
  hasAccess?: boolean;
  /** מצב מורחב (אקדמיה אופקית): כל המלל בתוך הכרטיס + CTA רחב בתחתית — בלי שיט */
  expanded?: boolean;
  /** טקסט ה-CTA (למשל «לרכישת הקורס · ₪4,990») */
  ctaLabel?: string;
}

/** התיאור בלי פסקת «למי הקורס מתאים» — היא מוצגת בנפרד */
export function courseAboutText(description?: string): string {
  return (description || '')
    .replace(/למי הקורס מתאים\?\s*\n[^\n]+/, '')
    // «מה תלמדו בקורס?» באותה שורה עם הטקסט שאחריה (בלי שבירת שורה)
    .replace(/(מה תלמדו בקורס\?)[ \t]*\n+/, '$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const CourseCard: React.FC<CourseCardProps> = ({
  course,
  onPress,
  width,
  fillHeight = false,
  height,
  hasAccess,
  expanded = false,
  ctaLabel: ctaLabelOverride,
}) => {
  const T = useDesignTokens();
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = width ?? academyCardWidth(screenWidth);
  // באנרי הקורסים 16:9 — אותו יחס בדיוק, בלי חיתוך
  const coverHeight = Math.round((cardWidth * 9) / 16);
  const styles = React.useMemo(
    () => createStyles(T, coverHeight, cardWidth),
    [T, coverHeight, cardWidth]
  );

  const canContinue = hasAccess ?? !!course.enrollment;
  const { progressPct } = getCourseLessonStats(course);
  const subtitle = getAcademyCourseSubtitle(course);
  const accent = getAcademyCourseAccentColor(
    course as CourseWithProgress & { price?: number },
    T.colors.primary.main
  );

  // רשום → המשך למידה; לא רשום → פירוט הקורס בשיט (המלל המלא עבר לשם)
  const ctaLabel =
    ctaLabelOverride ??
    (canContinue
      ? i18n.t('auto.components__learning__CourseCard.s2')
      : i18n.t('auto.components__learning__CourseCard.s1'));
  const audience = expanded ? getAcademyCourseAudience(course) : '';
  const about = expanded ? courseAboutText(course.description) : '';
  const minutes = expanded ? getCourseDurationMinutes(course as CourseWithProgress & { duration_minutes?: number }) : 0;

  return (
    <TouchableOpacity
      style={[styles.wrapper, fillHeight && styles.fill, height ? { height } : null]}
      onPress={() => {
        void HapticFeedback.impactLight();
        onPress(course);
      }}
      activeOpacity={0.88}
    >
      <UICard
        variant="soft"
        padding="none"
        style={[styles.card, (fillHeight || !!height) && styles.fillFlex]}
        contentContainerStyle={fillHeight || !!height ? styles.fillFlex : undefined}
      >
        <View style={styles.cover}>
          {course.cover_url ? (
            <Image
              source={{ uri: course.cover_url }}
              style={styles.coverImg}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={course.id}
              transition={120}
            />
          ) : (
            <View style={styles.coverPlaceholder}>
              <Ionicons name="school-outline" size={56} color={T.colors.text.tertiary} />
            </View>
          )}

          <LinearGradient
            colors={['transparent', StaticDesignTokens.colors.onMedia.scrimMedium]}
            locations={[0, 1]}
            style={styles.coverGradient}
            pointerEvents="none"
          />
        </View>

        {expanded ? (
          // כל המלל בתוך הכרטיס (בלי שיט) — כותרת, תת-כותרת, למי מתאים, על הקורס, משך; CTA רחב בתחתית
          <View style={[styles.body, styles.expandedBody, (fillHeight || !!height) && styles.fillFlex]}>
            <ScrollView
              style={height ? styles.fillFlex : undefined}
              scrollEnabled={!!height}
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.expandedScroll}
            >
            {/* flex: 0 — בעמודה titleBlock (flex: 1) תפס חצי מהמקום הפנוי והוריד את הטקסט */}
            <View style={[styles.titleBlock, styles.titleBlockExpanded]}>
              <Text style={[styles.title, styles.titleExpanded]} numberOfLines={2}>
                {course.title}
              </Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            {audience ? <Text style={styles.bodyText}>{audience}</Text> : null}
            {about ? <Text style={styles.bodyText}>{about}</Text> : null}
            {minutes > 0 ? (
              <Text style={styles.meta}>
                {i18n.t('auto.components__learning__CourseInfoSheet.s2', { count: minutes })}
              </Text>
            ) : null}
            {canContinue ? (
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.min(100, Math.max(0, progressPct))}%`, backgroundColor: accent },
                  ]}
                />
              </View>
            ) : null}
            </ScrollView>
            {fillHeight && !height ? <View style={{ flex: 1 }} /> : null}
            <View pointerEvents="none" style={height ? styles.pinnedCta : undefined}>
              <UIButton title={ctaLabel} variant="primary" size="lg" fullWidth haptic={false} />
            </View>
          </View>
        ) : (
          // חלק תחתון קומפקטי — שם ותת-כותרת לצד כפתור קטן, ופס התקדמות מתחת
          <View style={[styles.body, fillHeight && styles.fillFlex]}>
            <View style={styles.headerRow}>
              <View pointerEvents="none" style={styles.ctaSlot}>
                <UIButton title={ctaLabel} variant="primary" size="sm" haptic={false} />
              </View>
              <View style={styles.titleBlock}>
                <Text style={styles.title} numberOfLines={1}>
                  {course.title}
                </Text>
                {subtitle ? (
                  <Text style={styles.subtitle} numberOfLines={2}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
            </View>
  
            {/* התקדמות בכל כרטיס — 0 למי שעוד לא התחיל */}
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, Math.max(0, progressPct))}%`,
                    backgroundColor: accent,
                  },
                ]}
              />
            </View>
          </View>
        )}
      </UICard>
    </TouchableOpacity>
  );
};

/**
 * כרטיס קורס בטעינה — אותה מעטפת, באנר 16:9 ופריסת גוף כמו CourseCard:
 * באנר כצורה, כפתור (גובה sm = 40) כצורה, שם ותת-כותרת כשורות בגובה ה-lineHeight האמיתי,
 * ופס ההתקדמות הריק אמיתי — כשהקורסים מגיעים כל כרטיס מחליף את השלד במקומו.
 */
export const CourseCardSkeleton: React.FC<{ width?: number; variant?: number }> = ({ width, variant = 0 }) => {
  const T = useDesignTokens();
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = width ?? academyCardWidth(screenWidth);
  const coverHeight = Math.round((cardWidth * 9) / 16);
  const styles = React.useMemo(() => createStyles(T, coverHeight, cardWidth), [T, coverHeight, cardWidth]);
  return (
    <View style={styles.wrapper} pointerEvents="none">
      <UICard variant="soft" padding="none" style={styles.card}>
        <SkeletonBox width="100%" height={coverHeight} borderRadius={0} />
        <View style={styles.body}>
          <View style={styles.headerRow}>
            <View style={styles.ctaSlot}>
              <SkeletonBox width={104} height={40} borderRadius={20} />
            </View>
            <View style={styles.titleBlock}>
              <SkeletonLine lineHeight={Number(appCardTitleStyle.lineHeight)} width={[`62%`, `48%`, `56%`][variant % 3] as `${number}%`} box={15} align="flex-end" />
              <SkeletonLine lineHeight={Number(appCardSubtitleStyle.lineHeight)} width="90%" box={11} align="flex-end" />
              <SkeletonLine lineHeight={Number(appCardSubtitleStyle.lineHeight)} width="64%" box={11} align="flex-end" />
            </View>
          </View>
          <View style={styles.progressTrack} />
        </View>
      </UICard>
    </View>
  );
};

const createStyles = (
  T: ReturnType<typeof useDesignTokens>,
  coverHeight: number,
  cardWidth: number
) =>
  StyleSheet.create({
    wrapper: {
      width: cardWidth,
      direction: ROOT_DIR,
    },
    fill: {
      alignSelf: 'stretch',
    },
    fillFlex: {
      flex: 1,
    },
    expandedScroll: { gap: APP_LAYOUT.cardTitleToBodyGap },
    pinnedCta: { paddingTop: 12 },
    card: {
      width: '100%',
      borderRadius: ACADEMY_CARD_RADIUS,
      overflow: 'hidden',
      borderWidth: 0,
      direction: ROOT_DIR,
    },
    cover: {
      width: '100%',
      height: coverHeight,
      position: 'relative',
      backgroundColor: whiteAlpha(0.04),
      overflow: 'hidden',
    },
    coverImg: {
      width: '100%',
      height: '100%',
    },
    coverPlaceholder: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    coverGradient: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: '40%',
    },
    body: {
      paddingHorizontal: APP_LAYOUT.cardPadding,
      // קצת יותר אוויר לטקסט: ריפוד אנכי 18 ותת-כותרת עד שתי שורות
      paddingTop: APP_LAYOUT.cardPadding + 2,
      paddingBottom: APP_LAYOUT.cardPadding + 2,
      gap: APP_LAYOUT.cardTitleToBodyGap + 2,
      direction: ROOT_DIR,
      alignItems: 'stretch',
      width: '100%',
    },
    // בשורש ROOT_DIR: row = כפתור בצד הנגדי לטקסט (שמאל בעברית, ימין באנגלית)
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      width: '100%',
    },
    titleBlock: {
      flex: 1,
      minWidth: 0,
      alignItems: 'stretch',
    },
    title: {
      ...appCardTitleStyle,
      color: T.colors.text.primary,
    },
    subtitle: {
      ...appCardSubtitleStyle,
      // appCardSubtitleStyle נושא צבע קבוע של מצב כהה — לפי ה-theme
      color: T.colors.text.secondary,
    },
    progressTrack: {
      width: '100%',
      height: 4,
      borderRadius: 2,
      backgroundColor: T.colors.border.divider,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 2,
      alignSelf: 'flex-end',
    },
    ctaSlot: {
      flexShrink: 0,
    },
    // מלל בתוך כרטיס — cardBody (15/22) כמו בשאר הכרטיסים, לא body (16) שמתחרה בכותרת
    bodyText: {
      ...appPhysicalRightText,
      alignSelf: 'stretch',
      fontSize: APP_TYPE.cardBody.fontSize,
      lineHeight: APP_TYPE.cardBody.lineHeight,
      fontWeight: APP_TYPE.cardBody.fontWeight,
      color: T.colors.text.secondary,
    },
    // כותרת ראשית של הכרטיס המורחב — sectionTitle (22) ולא כותרת כרטיס רגילה
    titleExpanded: {
      fontSize: APP_TYPE.sectionTitle.fontSize,
      lineHeight: APP_TYPE.sectionTitle.lineHeight,
      fontWeight: APP_TYPE.sectionTitle.fontWeight,
      letterSpacing: APP_TYPE.sectionTitle.letterSpacing,
    },
    titleBlockExpanded: {
      flex: 0,
    },
    expandedBody: {
      gap: APP_LAYOUT.cardTitleToBodyGap,
    },
    meta: {
      ...appCaptionStyle,
      alignSelf: 'stretch',
      color: T.colors.text.tertiary,
    },
  });
