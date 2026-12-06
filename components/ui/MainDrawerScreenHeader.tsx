import { ROOT_DIR, UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { USE_TAB_BAR } from '../../navigation/navMode';
import { useIsInMainTab } from '../../navigation/tabBarInset';
import { useDesignTokens } from './DesignTokens';
import { APP_LAYOUT } from './appLayout';
import { appPageTitleStyle, appScreenTitleStyle, appScreenSubtitleStyle, APP_TYPE } from './appType';
import {
  DayNavBlurButton,
  DRAWER_MENU_BUTTON_SIZE,
} from './DayNavBlurButton';
import { SkeletonLine } from './SkeletonLoader';

import { PURE_WHITE } from './designTokensStatic';
/** כמו מסך שווקים (בית) / רשימת צ׳אטים — מרווח אופקי לכותרת ול־section */
export const MAIN_SCREEN_HEADER_HP = APP_LAYOUT.screenPaddingHorizontal;

/** @deprecated — השתמש ב-APP_TYPE.screenTitle / appScreenTitleStyle */
export const MAIN_SCREEN_HEADER_TITLE_SIZE = APP_TYPE.screenTitle.fontSize;
export const MAIN_SCREEN_HEADER_TITLE_WEIGHT = APP_TYPE.screenTitle.fontWeight;
export const MAIN_SCREEN_HEADER_TITLE_LINE_HEIGHT = APP_TYPE.screenTitle.lineHeight;

export type MainDrawerScreenHeaderProps = {
  title: string;
  /** מחליף את טקסט הכותרת במרכז (למשל לוגו קהילה) — אותה שורה/מרווחים */
  centerAccessory?: React.ReactNode;
  /** כותרת משנה מתחת לכותרת (למשל מדד פחד במסך שווקים) */
  subtitle?: string;
  /** לחיצה על כותרת המשנה (אופציונלי) */
  onSubtitlePress?: () => void;
  /**
   * כותרת המשנה תלויה בנתונים שעדיין נטענים — שורת שלד בגובה שורת המשנה במקומה,
   * כדי שהכותרת לא «תקפוץ» כשהטקסט מגיע.
   */
  subtitleLoading?: boolean;
  onMenuPress: () => void;
  /** תוכן מתחת לכותרת — באותו padding אופקי כמו `sectionPicker` בשווקים */
  section?: React.ReactNode;
  /** עקיפת מרווחים סביב ה־section (למשל חדשות — רשת קומפקטית) */
  sectionContainerStyle?: ViewStyle;
  style?: ViewStyle;
  /** כפתור/אייקון בצד ימין (מיושר ל־minWidth כמו כפתור התפריט) */
  rightAccessory?: React.ReactNode;
  /**
   * מסך בתוך עץ `direction: UI_DIR` (למשל Dark Pool) — האפל ב-LTR גלובלי,
   * אז שורת הכפתורים משתמשת ב-row במקום row-reverse.
   * כותרת המסך תמיד ממורכזת — inRtlTree לא משנה textAlign.
   */
  inRtlTree?: boolean;
  /** פעולה בשורת הכותרת הגדולה, בצד שמאל — מתחת לכפתור הצד (למשל + ליצירה) */
  titleAccessory?: React.ReactNode;
};

/**
 * שורת תפריט, ומתחתיה כותרת מערכת גדולה מיושרת לימין — כמו «פרופיל».
 * לוגו במרכז השורה (צ׳אט) נשאר במקום כותרת הטקסט.
 */
export function MainDrawerScreenHeader({
  title,
  centerAccessory,
  subtitle,
  onSubtitlePress,
  subtitleLoading = false,
  onMenuPress,
  section,
  sectionContainerStyle,
  style,
  rightAccessory,
  inRtlTree = false,
  titleAccessory,
}: MainDrawerScreenHeaderProps) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => createStyles(tokens, inRtlTree), [tokens, inRtlTree]);
  const row = inRtlTree ? styles.rowLtrInRtlTree : styles.rowAppLtr;

  const showPageTitle = title.length > 0 && centerAccessory == null;
  const navigation = useNavigation();
  const inMainTab = useIsInMainTab();
  // With the tab bar, a page opened from the menu returns where it came from — back instead of the menu button
  const showBack = USE_TAB_BAR && !inMainTab && navigation.canGoBack();

  const subtitleNode = (align: 'center' | 'right') =>
    subtitleLoading && !subtitle ? (
      <SkeletonLine
        lineHeight={APP_TYPE.sectionSubtitle.lineHeight}
        width={140}
        box={12}
        align={align === 'center' ? 'center' : 'flex-end'}
        style={{ marginTop: APP_LAYOUT.titleSubtitleGap }}
      />
    ) : subtitle ? (
      onSubtitlePress ? (
        <Pressable
          onPress={onSubtitlePress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={subtitle}
        >
          <Text
            style={align === 'right' ? styles.pageSubtitle : styles.appHeaderSubtitle}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        </Pressable>
      ) : (
        <Text
          style={align === 'right' ? styles.pageSubtitle : styles.appHeaderSubtitle}
          numberOfLines={2}
        >
          {subtitle}
        </Text>
      )
    ) : null;

  // Tab-bar mode: no menu button any more → the big title on the right and the page's buttons on the left
  // in one row (a main page has no row above it)
  // One row: [page buttons] ……… title [back — only on a page opened from «עוד»]
  if (USE_TAB_BAR && showPageTitle) {
    const hasActions = rightAccessory != null || titleAccessory != null;
    return (
      <View style={style}>
        <View
          style={[styles.pageTitleWrap, styles.compactWrap]}
          accessibilityRole="header"
          accessibilityLabel={title}
        >
          {showBack ? (
            // A page opened from «עוד» — like WhatsApp: back (right) and the page's buttons (left) in the top
            // row, the page's large title on its own row under the back button
            <>
              <View style={[styles.pageTitleRow, styles.backRow]}>
                {hasActions ? (
                  <View style={styles.compactActions}>
                    {rightAccessory}
                    {titleAccessory}
                  </View>
                ) : null}
                <View style={styles.pageTitleFlex} />
                <DayNavBlurButton
                  onPress={() => navigation.goBack()}
                  size={DRAWER_MENU_BUTTON_SIZE}
                  glassIntensity="subtle"
                  accessibilityLabel={i18n.t('auto.components__chat__ChatScreenShell.s1')}
                >
                  <Ionicons name={dirIcon('chevron-forward')} size={24} color={tokens.colors.text.primary} />
                </DayNavBlurButton>
              </View>
              <Text style={[styles.pageTitle, { color: tokens.colors.text.primary }]} numberOfLines={1}>
                {title}
              </Text>
            </>
          ) : (
            <View style={styles.pageTitleRow}>
              {hasActions ? (
                <View style={styles.compactActions}>
                  {rightAccessory}
                  {titleAccessory}
                </View>
              ) : null}
              <Text style={[styles.pageTitle, styles.pageTitleFlex, { color: tokens.colors.text.primary }]} numberOfLines={1}>
                {title}
              </Text>
            </View>
          )}
          {subtitleNode('right')}
        </View>
        {section != null ? (
          <View style={[styles.sectionPicker, sectionContainerStyle]}>{section}</View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={style}>
      <View style={[styles.appHeader, row]}>
        <View style={styles.appHeaderActionsMenu}>
          {showBack ? (
            <DayNavBlurButton
              onPress={() => navigation.goBack()}
              size={DRAWER_MENU_BUTTON_SIZE}
              glassIntensity="subtle"
              accessibilityLabel={i18n.t('auto.components__chat__ChatScreenShell.s1')}
            >
              <Ionicons name={dirIcon('chevron-forward')} size={24} color={tokens.colors.text.primary} />
            </DayNavBlurButton>
          ) : USE_TAB_BAR ? (
            // With the tab bar the menu opens from «עוד» in the bar — no menu button here; the slot keeps the
            // title row at the same height on every screen
            <View style={styles.headerActionSpacer} />
          ) : (
          /* כפתור התפריט בירוק המותג (primary.main; lightCta הוא לבן/שחור) עם אייקון לבן */
          <DayNavBlurButton
            onPress={onMenuPress}
            glass={false}
            size={DRAWER_MENU_BUTTON_SIZE}
            style={{ backgroundColor: tokens.colors.primary.main }}
            accessibilityLabel={i18n.t('auto.components__ui__MainDrawerScreenHeader.s1')}
          >
            <Ionicons name="menu" size={24} color={PURE_WHITE} />
          </DayNavBlurButton>
          )}
        </View>
        <View
          style={styles.titleBlock}
          accessibilityRole={showPageTitle ? undefined : 'header'}
          accessibilityLabel={showPageTitle ? undefined : title}
        >
          {centerAccessory ??
            (showPageTitle ? null : (
              <Text style={styles.appHeaderTitle} numberOfLines={1}>
                {title}
              </Text>
            ))}
          {showPageTitle ? null : subtitleNode('center')}
        </View>
        <View style={styles.appHeaderActionsEnd} pointerEvents="box-none">
          {rightAccessory ?? <View style={styles.headerActionSpacer} />}
        </View>
      </View>
      {showPageTitle ? (
        <View style={styles.pageTitleWrap} accessibilityRole="header" accessibilityLabel={title}>
          {titleAccessory ? (
            <View style={styles.pageTitleRow}>
              <View style={styles.pageTitleAccessory}>{titleAccessory}</View>
              <Text style={[styles.pageTitle, styles.pageTitleFlex, { color: tokens.colors.text.primary }]} numberOfLines={1}>
                {title}
              </Text>
            </View>
          ) : (
            <Text style={[styles.pageTitle, { color: tokens.colors.text.primary }]} numberOfLines={1}>
              {title}
            </Text>
          )}
          {subtitleNode('right')}
        </View>
      ) : null}
      {section != null ? (
        <View style={[styles.sectionPicker, sectionContainerStyle]}>{section}</View>
      ) : null}
    </View>
  );
}

function createStyles(tokens: ReturnType<typeof useDesignTokens>, inRtlTree: boolean) {
  const menuEdgeMargin = inRtlTree
    ? { marginLeft: MAIN_SCREEN_HEADER_HP }
    : { marginRight: MAIN_SCREEN_HEADER_HP };
  const accessoryEdgeMargin = inRtlTree
    ? { marginRight: MAIN_SCREEN_HEADER_HP }
    : { marginLeft: MAIN_SCREEN_HEADER_HP };

  return StyleSheet.create({
    rowAppLtr: {
      flexDirection: 'row-reverse',
    },
    rowLtrInRtlTree: {
      flexDirection: 'row',
    },
    appHeader: {
      alignItems: 'center',
      paddingTop: 8,
      paddingBottom: 12,
      gap: APP_LAYOUT.stackGapSmall,
    },
    /** תפריט — מרווח נפרד מקצה המסך */
    appHeaderActionsMenu: {
      alignItems: 'center',
      justifyContent: 'center',
      ...menuEdgeMargin,
    },
    /** צד נגדי (rightAccessory) — מרווח נפרד מהקצה השני */
    appHeaderActionsEnd: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      ...accessoryEdgeMargin,
    },
    headerActionSpacer: {
      width: DRAWER_MENU_BUTTON_SIZE,
      height: DRAWER_MENU_BUTTON_SIZE,
    },
    titleBlock: {
      flex: 1,
      alignItems: 'stretch',
      justifyContent: 'center',
      paddingHorizontal: 4,
      minHeight: 44,
    },
    appHeaderTitle: {
      ...appScreenTitleStyle,
      color: tokens.colors.text.primary,
      width: '100%',
    },
    appHeaderSubtitle: {
      ...appScreenSubtitleStyle,
      color: tokens.colors.text.secondary,
    },
    pageTitleWrap: {
      direction: ROOT_DIR,
      width: '100%',
      alignSelf: 'stretch',
      alignItems: 'stretch',
      paddingHorizontal: MAIN_SCREEN_HEADER_HP,
      paddingBottom: APP_LAYOUT.cardPadding,
    },
    pageTitle: {
      ...appPageTitleStyle,
    },
    pageTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_LAYOUT.stackGapSmall,
    },
    pageTitleFlex: {
      flex: 1,
    },
    backRow: {
      marginBottom: APP_LAYOUT.stackGapSmall,
    },
    compactWrap: {
      // Breathing room under the status bar (the old menu row used to give it)
      paddingTop: 24,
    },
    compactActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: APP_LAYOUT.stackGapSmall,
    },
    pageTitleAccessory: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    pageSubtitle: {
      ...appScreenSubtitleStyle,
      direction: ROOT_DIR,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
      width: '100%',
      color: tokens.colors.text.secondary,
    },
    sectionPicker: {
      paddingHorizontal: MAIN_SCREEN_HEADER_HP,
      paddingTop: APP_LAYOUT.stackGapTight,
      paddingBottom: APP_LAYOUT.componentGap,
    },
  });
}
