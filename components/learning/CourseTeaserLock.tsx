import { UI_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useEffect, useMemo, useState, type RefObject } from 'react';
import { View, Text, StyleSheet, Platform, useWindowDimensions, type ViewInstance } from 'react-native';
import { DayNavBlurButton, DRAWER_MENU_BUTTON_SIZE } from '../ui/DayNavBlurButton';
import { useNavigation } from '@react-navigation/native';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { supabase } from '../../lib/supabase';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesignTokens } from '../ui/DesignTokens';
import { APP_TYPE, appPhysicalRightText } from '../ui/appType';
import UIButton from '../ui/UIButton';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../ui/appLayout';
import { useTheme } from '../../context/ThemeContext';
import { getAcademyCourseAudience } from './academyCourses';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { blackAlpha } from '../../components/ui/designTokensStatic';

import { PURE_BLACK } from '../ui/designTokensStatic';
/**
 * קורסים שעדיין לא פתוחים — נכנסים לקורס, תמונת הקורס נשארת חדה, רשימת השיעורים מטושטשת,
 * ומלמטה פאנל בסגנון השיטים של האפליקציה עם טיזר «בקרוב».
 * לפתיחת קורס: להסיר אותו מ-LOCKED_COURSES.
 */
type Highlight = { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string };
type CourseTeaser = { title: string; pitch: string; highlights: Highlight[] };

const TRADING_BASICS: CourseTeaser = {
  title: i18n.t('auto.components__learning__CourseTeaserLock.s1'),
  pitch: i18n.t('auto.components__learning__CourseTeaserLock.s2'),
  highlights: [
    { icon: 'play-circle-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s3'), subtitle: i18n.t('auto.components__learning__CourseTeaserLock.s4') },
    { icon: 'trending-up-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s5'), subtitle: i18n.t('auto.components__learning__CourseTeaserLock.s6') },
    { icon: 'bar-chart-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s7'), subtitle: i18n.t('auto.components__learning__CourseTeaserLock.s8') },
  ],
};

const LOCKED_COURSES: Record<string, CourseTeaser> = {
  'david-training-course': TRADING_BASICS,
  'david-training-course-1': TRADING_BASICS,
  'oracle-course': {
    title: i18n.t('auto.components__learning__CourseTeaserLock.s9'),
    pitch: i18n.t('auto.components__learning__CourseTeaserLock.s10'),
    highlights: [
      { icon: 'layers-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s11'), subtitle: '' },
      { icon: 'shield-checkmark-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s12'), subtitle: '' },
      { icon: 'analytics-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s13'), subtitle: '' },
    ],
  },
};

/** קורסים ברכישה בודדת — נעולים עד שהשרת מאשר רכישה (has_course_access). CTA → CourseCheckout */
const WHALES_TEASER: CourseTeaser = {
  title: i18n.t('auto.components__learning__CourseTeaserLock.s17'),
  pitch: i18n.t('auto.components__learning__CourseTeaserLock.s18'),
  highlights: [
    { icon: 'play-circle-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s19'), subtitle: i18n.t('auto.components__learning__CourseTeaserLock.s20') },
    { icon: 'water-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s21'), subtitle: '' },
    { icon: 'trending-up-outline', title: i18n.t('auto.components__learning__CourseTeaserLock.s22'), subtitle: '' },
  ],
};
const PURCHASE_TEASERS: Record<string, CourseTeaser> = {
  'whales-course-1': WHALES_TEASER,
  'whales-course': WHALES_TEASER,
};

export function isCourseTeaserLocked(courseId?: string | null): boolean {
  return !!courseId && courseId in LOCKED_COURSES;
}

export function CourseTeaserLock({
  courseId,
  onBack,
  blurTarget,
}: {
  courseId: string;
  onBack: () => void;
  /** Android: התוכן לטשטוש (BlurTargetView) — בלי זה BlurView ב-Android הוא רק שכבה שקופה */
  blurTarget?: RefObject<ViewInstance | null>;
}) {
  const navigation = useNavigation<any>();
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const dialogWidth = Math.min(360, windowWidth - APP_LAYOUT.screenPaddingHorizontal * 2);
  // 16:9 מלא; במסכים נמוכים (SE) מגבילים כדי שהדיאלוג ייכנס במסך
  const bannerHeight = Math.min(Math.round((dialogWidth * 9) / 16), Math.round(windowHeight * 0.24));
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const purchaseTeaser = PURCHASE_TEASERS[courseId];
  const teaser = LOCKED_COURSES[courseId] ?? purchaseTeaser;
  const [price, setPrice] = useState<number | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabase.from('courses').select('cover_url, price').eq('id', courseId).maybeSingle();
      const row = data as { cover_url?: string | null; price?: number | string | null } | null;
      if (!alive) return;
      setCoverUrl(row?.cover_url ?? null);
      const p = Number(row?.price);
      setPrice(Number.isFinite(p) && p > 0 ? p : null);
    })();
    return () => {
      alive = false;
    };
  }, [courseId]);
  if (!teaser) return null;

  // אותו הסבר כמו בכרטיס הקורס באקדמיה (בלי הכותרת «למי הקורס מתאים»)
  const explanation =
    getAcademyCourseAudience({ id: courseId, slug: courseId, title: teaser.title, description: '' }) ||
    teaser.pitch;
  const canvas = tokens.colors.background.primary;
  // Android לפני SDK 31 / בלי יעד לטשטוש — אין בלר אמיתי, לכן עמעום חזק שמסתיר את התוכן
  const androidNoRealBlur = Platform.OS === 'android' && (!blurTarget || Number(Platform.Version) < 31);
  const dimColor = androidNoRealBlur
    ? isDarkMode
      ? blackAlpha(0.82)
      : StaticDesignTokens.colors.overlay
    : isDarkMode
      ? blackAlpha(0.3)
      : blackAlpha(0.18);
  const goPurchase = () => {
    void HapticFeedback.impactLight();
    if (purchaseTeaser) {
      // רכישה בודדת — דף תשלום ייעודי (CardCom), הגישה נפתחת רק אחרי אישור שרת
      navigation.navigate('CourseCheckout', { courseId });
      return;
    }
    // SubscriptionPlans יושב ב-ProfileStack (route «Profile» ב-root)
    navigation.navigate('Profile', { screen: 'SubscriptionPlans' });
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* חוסם נגיעה בתוכן — הקורס סגור */}
      <View style={StyleSheet.absoluteFill} pointerEvents="auto" />

      {/* בלר מלא מאחורי הדיאלוג — רואים שיש קורס, אבל לא את התוכן */}
      <BlurView
        intensity={isDarkMode ? 55 : 45}
        tint={isDarkMode ? 'dark' : 'light'}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        {...(Platform.OS === 'android' && blurTarget
          ? { blurTarget, blurMethod: 'dimezisBlurViewSdk31Plus' as const, blurReductionFactor: 2 }
          : {})}
      />

      <View style={[StyleSheet.absoluteFill, styles.dialogCenter]} pointerEvents="box-none">
        <View style={[StyleSheet.absoluteFill, { backgroundColor: dimColor }]} pointerEvents="none" />
        <View
          style={[
            styles.dialog,
            {
              width: dialogWidth,
              backgroundColor: canvas,
              borderRadius: UI_CARD_RADIUS,
            },
          ]}
        >
          {/* באנר: תמונת הקורס בכל רוחב הדיאלוג, עם תג נעילה */}
          <View style={[styles.banner, { height: bannerHeight }]}>
            {coverUrl ? (
              <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.bannerFallback, { backgroundColor: tokens.colors.background.secondary }]}>
                <Ionicons name="school" size={40} color={tokens.colors.text.primary} />
              </View>
            )}
            <View style={[styles.lockBadge, { backgroundColor: tokens.colors.background.primary }]}>
              <Ionicons name="lock-closed" size={16} color={tokens.colors.text.primary} />
            </View>
          </View>

          <View style={styles.body}>
          <Text style={[styles.title, { color: tokens.colors.text.primary }]}>{teaser.title}</Text>
          <Text style={[styles.pitch, { color: tokens.colors.text.secondary }]}>{explanation}</Text>

          <Text style={[styles.groupLabel, { color: tokens.colors.text.secondary }]}>{i18n.t('auto.components__learning__CourseTeaserLock.s14')}</Text>
          <View style={[styles.card, { backgroundColor: tokens.colors.background.secondary }]}>
            {teaser.highlights.map((h, i) => (
              <View key={h.title}>
                <View style={styles.row}>
                  <View style={[styles.rowIcon, { backgroundColor: tokens.colors.background.navChrome }]}>
                    <Ionicons name={h.icon} size={17} color={tokens.colors.text.primary} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: tokens.colors.text.primary }]}>{h.title}</Text>
                  </View>
                </View>
                {i < teaser.highlights.length - 1 ? (
                  <View style={[styles.divider, { backgroundColor: tokens.colors.border.divider }]} />
                ) : null}
              </View>
            ))}
          </View>


          <View style={styles.cta}>
            <UIButton
              title={
                purchaseTeaser && price
                  ? i18n.t('auto.components__learning__CourseTeaserLock.s23', { v0: price.toLocaleString('he-IL') })
                  : i18n.t('auto.components__learning__CourseTeaserLock.s15')
              }
              variant="primary"
              fullWidth
              onPress={goPurchase}
              style={{ backgroundColor: tokens.colors.primary.main }}
              textStyle={{ color: PURE_BLACK }}
            />
          </View>
          </View>
        </View>

        {/* יציאה — מחוץ לדיאלוג */}
        {/* אותו כפתור יציאה כמו בכותרות האפליקציה (ChatSubScreenHeader) */}
        <View style={styles.closeWrap}>
          <DayNavBlurButton
            onPress={onBack}
            size={DRAWER_MENU_BUTTON_SIZE}
            glassIntensity="subtle"
            accessibilityLabel={i18n.t('auto.components__learning__CourseTeaserLock.s16')}
          >
            <Ionicons name="close" size={24} color={tokens.colors.text.primary} />
          </DayNavBlurButton>
        </View>
      </View>
    </View>
  );
}

const createStyles = (_tokens: ReturnType<typeof useDesignTokens>) =>
  StyleSheet.create({
    dialogCenter: {
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
    },
    // כמו InlineAppDialog / UIAlert
    dialog: {
      alignItems: 'center',
      overflow: 'hidden',
    },
    lockBadge: {
      position: 'absolute',
      top: 12,
      left: 12,
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // באנרי הקורסים הם 16:9 — הגובה מחושב ברכיב (bannerHeight)
    banner: {
      alignSelf: 'stretch',
    },
    bannerFallback: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      alignSelf: 'stretch',
      alignItems: 'center',
      padding: APP_LAYOUT.cardPadding,
      paddingTop: 18,
    },
    title: {
      ...APP_TYPE.pageTitle,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
      marginBottom: APP_LAYOUT.cardTitleToBodyGap,
    },
    pitch: {
      ...APP_TYPE.body,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
    },
    groupLabel: {
      ...APP_TYPE.groupLabel,
      ...appPhysicalRightText,
      alignSelf: 'stretch',
      marginTop: 20,
      marginBottom: APP_LAYOUT.sectionHeaderToContent - 4,
    },
    // כמו כרטיסי ההגדרות: רדיוס כרטיס, שורות 15/16, מפרידים מקצה לקצה (בתוך ריפוד הכרטיס)
    card: {
      alignSelf: 'stretch',
      borderRadius: UI_CARD_RADIUS,
      overflow: 'hidden',
    },
    row: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 15,
      paddingHorizontal: APP_LAYOUT.cardPadding,
    },
    rowIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      ...APP_TYPE.cardTitle,
      ...appPhysicalRightText,
    },
    divider: {
      height: 1,
      marginHorizontal: APP_LAYOUT.cardPadding,
    },
    closeWrap: {
      marginTop: 20,
    },
    cta: {
      alignSelf: 'stretch',
      marginTop: 20,
    },
  });

export default CourseTeaserLock;
