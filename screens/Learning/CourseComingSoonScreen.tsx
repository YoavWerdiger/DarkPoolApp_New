import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { SafeAreaView as RNSafeAreaView } from 'react-native-safe-area-context';
import { AcademySubScreenBar } from '../../components/learning';
import {
  ACADEMY_TYPE,
  academyGroupLabelStyle,
} from '../../components/learning/academyLayout';
import {
  ORACLE_COURSE_SUBTITLE,
  getAcademyCourseAudience,
  isOracleCourse,
} from '../../components/learning/academyCourses';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { ScreenChrome } from '../../components/ui';
import UIButton from '../../components/ui/UIButton';
import UICard from '../../components/ui/UICard';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { useMainTabsHeight } from '../../hooks/useMainTabsHeight';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { CourseTeaserLock, isCourseTeaserLocked } from '../../components/learning/CourseTeaserLock';

export type CourseComingSoonParams = {
  courseId: string;
  title?: string;
  subtitle?: string;
  coverUrl?: string;
};

type Fact = { label: string; value: string };

export const CourseComingSoonScreen: React.FC = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const params = (route.params || {}) as CourseComingSoonParams;
  const tokens = useDesignTokens();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const bottomPad = useMainTabsHeight();

  const title = (params.title || i18n.t('auto.screens__Learning__CourseComingSoonScreen.s1')).trim();
  const courseRef = {
    id: params.courseId,
    // כמו ב-learningService: בלי slug משתמשים ב-id
    slug: params.courseId,
    title,
    description: '',
  };
  const subtitle = (
    params.subtitle || (isOracleCourse(courseRef) ? ORACLE_COURSE_SUBTITLE : '')
  ).trim();
  const audience = getAcademyCourseAudience(courseRef);

  const facts: Fact[] = isOracleCourse(courseRef)
    ? [
        { label: i18n.t('auto.screens__Learning__CourseComingSoonScreen.s2'), value: i18n.t('auto.screens__Learning__CourseComingSoonScreen.s3') },
        { label: i18n.t('auto.screens__Learning__CourseComingSoonScreen.s4'), value: i18n.t('auto.screens__Learning__CourseComingSoonScreen.s5') },
      ]
    : [{ label: i18n.t('auto.screens__Learning__CourseComingSoonScreen.s2'), value: i18n.t('auto.screens__Learning__CourseComingSoonScreen.s3') }];

  const handleBack = () => {
    void HapticFeedback.impactLight();
    navigation.goBack();
  };

  // קורס עם טיזר (האורקל) — אותו דיאלוג «בקרוב» כמו בשאר הקורסים הנעולים
  if (isCourseTeaserLocked(params.courseId)) {
    return (
      <ScreenChrome>
        <CourseTeaserLock courseId={params.courseId} onBack={() => navigation.goBack()} />
      </ScreenChrome>
    );
  }

  return (
    <ScreenChrome>
      <RNSafeAreaView style={styles.flex} edges={['top']}>
        <AcademySubScreenBar onBackPress={handleBack} title={title} subtitle={subtitle} />

        <View style={[styles.body, { paddingBottom: bottomPad }]}>
          <Text style={styles.groupLabel}>{i18n.t('auto.screens__Learning__CourseComingSoonScreen.s6')}</Text>
          <UICard variant="soft" padding="none" style={styles.card}>
            {facts.map((fact, index) => (
              <View key={fact.label}>
                <View style={styles.factRow}>
                  <Text style={styles.factValue}>{fact.value}</Text>
                  <Text style={styles.factLabel}>{fact.label}</Text>
                </View>
                {index < facts.length - 1 ? <View style={styles.divider} /> : null}
              </View>
            ))}
            {audience ? (
              <>
                <View style={styles.divider} />
                <Text style={styles.note}>{audience}</Text>
              </>
            ) : null}
          </UICard>

          <View style={styles.ctaWrap}>
            <UIButton
              title={i18n.t('auto.screens__Learning__CourseComingSoonScreen.s7')}
              variant="primary"
              fullWidth
              onPress={handleBack}
            />
          </View>
        </View>
      </RNSafeAreaView>
    </ScreenChrome>
  );
};

const createStyles = (tokens: ReturnType<typeof useDesignTokens>) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    body: {
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: APP_LAYOUT.sectionHeaderToContent,
    },
    groupLabel: {
      ...academyGroupLabelStyle,
      color: tokens.colors.text.secondary,
    },
    card: {
      borderWidth: 0,
    },
    factRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 15,
      paddingHorizontal: APP_LAYOUT.cardPadding,
      gap: APP_LAYOUT.cardStackGap,
    },
    factLabel: {
      ...ACADEMY_TYPE.cardSubtitle,
      color: tokens.colors.text.secondary,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
    },
    factValue: {
      ...ACADEMY_TYPE.body,
      color: tokens.colors.text.primary,
      textAlign: 'left',
      writingDirection: TEXT_DIR,
      flexShrink: 1,
    },
    divider: {
      height: 1,
      backgroundColor: tokens.colors.border.divider,
      marginHorizontal: APP_LAYOUT.cardPadding,
    },
    note: {
      ...ACADEMY_TYPE.body,
      color: tokens.colors.text.secondary,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
      paddingHorizontal: APP_LAYOUT.cardPadding,
      paddingTop: APP_LAYOUT.cardTitleToBodyGap,
      paddingBottom: APP_LAYOUT.cardPadding,
    },
    ctaWrap: {
      marginTop: APP_LAYOUT.cardStackGap,
    },
  });
