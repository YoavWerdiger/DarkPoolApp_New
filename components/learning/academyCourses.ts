import i18n from '../../lib/i18n';
import type { CourseWithProgress, Enrollment, Lesson } from '../../types/learning';

import { PURE_WHITE } from '../ui/designTokensStatic';
export const DAVID_TRAINING_COURSE_ID = 'david-training-course';
export const ORACLE_COURSE_ID = 'oracle-course';
export const WHALES_COURSE_IDS = ['whales-course-1', 'whales-course'] as const;

export function isWhalesCourse(course: Pick<CourseWithProgress, 'id' | 'slug' | 'title'>): boolean {
  return (
    WHALES_COURSE_IDS.includes(course.id as (typeof WHALES_COURSE_IDS)[number]) ||
    course.slug === 'whales-course' ||
    course.title === 'הלווייתנים' ||
    course.title === 'קורס הלוויתנים'
  );
}

export function isOracleCourse(course: Pick<CourseWithProgress, 'id' | 'slug' | 'title'>): boolean {
  return (
    course.id === ORACLE_COURSE_ID ||
    course.slug === 'oracle-course' ||
    course.title === 'האורקל'
  );
}

/** קורסים שעדיין לא פתוחים — לחיצה מציגה מסך Coming Soon */
export function isComingSoonCourse(course: Pick<CourseWithProgress, 'id' | 'slug' | 'title'>): boolean {
  return isOracleCourse(course);
}

export function isDavidTrainingCourse(course: Pick<CourseWithProgress, 'id' | 'title'>): boolean {
  return (
    course.id === DAVID_TRAINING_COURSE_ID ||
    course.title === 'יסודות המסחר' ||
    course.title === 'הכשרה של דוד אריאל'
  );
}

/** שיעור נעול רק בקורסים בתשלום/הרשמה — לא בחינם (יסודות המסחר). */
export function isLessonLockedForUser(opts: {
  lesson: Pick<Lesson, 'is_preview'>;
  enrollment?: Enrollment | null;
  course?: Pick<CourseWithProgress, 'id' | 'title' | 'access'> | null;
}): boolean {
  const course = opts.course;
  if (course && (isDavidTrainingCourse(course) || course.access === 'free')) {
    return false;
  }
  if (opts.enrollment) return false;
  if (opts.lesson.is_preview) return false;
  return true;
}

/** כותרת משנה לתצוגה בכרטיס/Coming Soon */
export const WHALES_COURSE_SUBTITLE = i18n.t('auto.components__learning__academyCourses.s1');
export const ORACLE_COURSE_SUBTITLE = i18n.t('auto.components__learning__academyCourses.s2');

export function getAcademyCourseSubtitle(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title' | 'subtitle'>
): string {
  if (isWhalesCourse(course)) return WHALES_COURSE_SUBTITLE;
  if (isOracleCourse(course)) return ORACLE_COURSE_SUBTITLE;
  return (course.subtitle || '').trim();
}

/** שורת "למי הקורס מתאים" לתצוגה בכרטיס האקדמיה */
export function getAcademyCourseAudience(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title' | 'description'>
): string {
  if (isDavidTrainingCourse(course)) {
    return i18n.t('auto.components__learning__academyCourses.s3');
  }
  if (isOracleCourse(course)) {
    return i18n.t('auto.components__learning__academyCourses.s4');
  }
  if (isWhalesCourse(course)) {
    return i18n.t('auto.components__learning__academyCourses.s5');
  }
  const desc = (course.description || '').trim();
  const match = desc.match(/למי הקורס מתאים\?\s*\n([^\n]+)/);
  return match?.[1]?.trim() || '';
}

/** קורסים שנפתחים ב-LearningScreen (לא CourseDetailScreen) */
export function isNativeLearningCourse(course: Pick<CourseWithProgress, 'id' | 'slug' | 'title'>): boolean {
  return isWhalesCourse(course) || isDavidTrainingCourse(course);
}

export type AcademyCourseTier = 'free' | 'premium';

export function getAcademyCourseTier(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title' | 'access'> & { price?: number }
): AcademyCourseTier {
  if (isWhalesCourse(course) || isOracleCourse(course)) return 'premium';
  if (course.access === 'paid' || (typeof course.price === 'number' && course.price > 0)) {
    return 'premium';
  }
  return 'free';
}

/** משך בדקות — תומך גם ב-duration_hours מהמסד */
export function getCourseDurationMinutes(course: {
  duration_minutes?: number | null;
  duration_hours?: number | null;
}): number {
  if (typeof course.duration_minutes === 'number' && course.duration_minutes > 0) {
    return course.duration_minutes;
  }
  if (typeof course.duration_hours === 'number' && course.duration_hours > 0) {
    return Math.round(course.duration_hours * 60);
  }
  return 0;
}

/** מספר שיעורים, שיעורים שהושלמו ואחוז התקדמות — תומך גם בקורס שטוח (lessons/total_lessons) */
export function getCourseLessonStats(course: CourseWithProgress): {
  totalLessons: number;
  completedLessons: number;
  progressPct: number;
} {
  const flat = course as CourseWithProgress & { total_lessons?: number; lessons?: unknown[] };
  const lessonsFromModules =
    course.modules?.reduce((s, m) => s + (m.lessons?.length ?? 0), 0) ?? 0;
  const totalLessons =
    [
      course.progress?.total_lessons,
      flat.total_lessons,
      Array.isArray(flat.lessons) ? flat.lessons.length : 0,
      lessonsFromModules,
    ].find((n) => typeof n === 'number' && n > 0) ?? 0;
  const completedLessons = course.progress?.completed_lessons || 0;
  const progressPct =
    totalLessons > 0
      ? (completedLessons / totalLessons) * 100
      : course.progress?.progress_percentage || 0;
  return { totalLessons, completedLessons, progressPct };
}

/**
 * למשתמש יש גישה לקורס: רשום אליו, או מנוי פרימיום לקורס פרימיום. קורס «בקרוב» (האורקל)
 * עדיין סגור לכולם. עם גישה — כרטיס האקדמיה נכנס ישר לקורס; בלי — נפתח שיט פירוט.
 */
export function hasAcademyCourseAccess(
  course: CourseWithProgress & { price?: number },
  isPremiumUser: boolean
): boolean {
  if (isComingSoonCourse(course)) return false;
  if (course.enrollment) return true;
  return isPremiumUser && getAcademyCourseTier(course) === 'premium';
}

/** אורך שיעור לתצוגה — דקות שלמות («12 דק׳»); במסד נשמרות דקות בלבד, אז בלי שניות מומצאות */
export function formatLessonMinutes(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '';
  return i18n.t('auto.components__learning__academyCourses.lessonMinutes', { count: Math.round(minutes) });
}

/** רוחב אחיד לתג העליון */
export const ACADEMY_BADGE_MIN_WIDTH = 108;

const ADVANCED_COURSE_ACCENT = '#6366F1';
const ADVANCED_COURSE_BADGE_COLOR = '#FFD60A';
const ADVANCED_COURSE_BADGE_TEXT = '#1E1A24';

/** תווית תג על כרטיס הקורס */
export function getAcademyCourseBadgeLabel(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title' | 'access'> & { price?: number }
): string {
  if (isDavidTrainingCourse(course)) return i18n.t('auto.components__learning__academyCourses.s6');
  if (isWhalesCourse(course)) return i18n.t('auto.components__learning__academyCourses.s7');
  if (isOracleCourse(course)) return i18n.t('auto.components__learning__academyCourses.s8');
  if (getAcademyCourseTier(course) === 'premium') return i18n.t('auto.components__learning__academyCourses.s9');
  return i18n.t('auto.components__learning__academyCourses.s10');
}

/** צבע תג — בלי כתום «פרמיום» */
export function getAcademyCourseBadgeColor(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title' | 'access'> & { price?: number },
  primaryMain: string
): string {
  if (isOracleCourse(course)) return ADVANCED_COURSE_BADGE_COLOR;
  if (isWhalesCourse(course) || getAcademyCourseTier(course) === 'premium') return primaryMain;
  return primaryMain;
}

export function getAcademyCourseBadgeTextColor(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title'>
): string {
  if (isOracleCourse(course)) return ADVANCED_COURSE_BADGE_TEXT;
  return PURE_WHITE;
}

/** צבע הדגשה (מטא / CTA) לפי סוג הקורס */
export function getAcademyCourseAccentColor(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title' | 'access'> & { price?: number },
  primaryMain: string
): string {
  if (isOracleCourse(course)) return ADVANCED_COURSE_ACCENT;
  return primaryMain;
}

/** סדר מסלול הלמידה באקדמיה: יסודות → לוויתנים → אורקל */
const ACADEMY_COURSE_ORDER: string[] = [
  DAVID_TRAINING_COURSE_ID,
  ...WHALES_COURSE_IDS,
  ORACLE_COURSE_ID,
];

export function sortAcademyCourses<T extends { id: string }>(courses: T[]): T[] {
  return [...courses].sort((a, b) => {
    const ai = ACADEMY_COURSE_ORDER.indexOf(a.id);
    const bi = ACADEMY_COURSE_ORDER.indexOf(b.id);
    const aRank = ai === -1 ? Number.MAX_SAFE_INTEGER : ai;
    const bRank = bi === -1 ? Number.MAX_SAFE_INTEGER : bi;
    if (aRank !== bRank) return aRank - bRank;
    return a.id.localeCompare(b.id);
  });
}

/** רשימת האקדמיה הנראית: רק הלווייתנים והאורקל. */
export function isAcademyCatalogCourse(
  course: Pick<CourseWithProgress, 'id' | 'slug' | 'title'>
): boolean {
  return isWhalesCourse(course) || isOracleCourse(course);
}

/**
 * מסנן את קטלוג האקדמיה לכרטיס אחד של הלווייתנים וכרטיס אחד של האורקל.
 * יסודות המסחר, קורסים אחרים ושורות כפולות לא מוצגים. הנתונים עצמם לא נמחקים.
 */
export function selectAcademyCatalogCourses<
  T extends Pick<CourseWithProgress, 'id' | 'slug' | 'title'>,
>(courses: T[]): T[] {
  let keptWhales = false;
  let keptOracle = false;
  return sortAcademyCourses(courses.filter(isAcademyCatalogCourse)).filter((course) => {
    if (isWhalesCourse(course)) {
      if (keptWhales) return false;
      keptWhales = true;
      return true;
    }
    if (isOracleCourse(course)) {
      if (keptOracle) return false;
      keptOracle = true;
      return true;
    }
    return false;
  });
}
