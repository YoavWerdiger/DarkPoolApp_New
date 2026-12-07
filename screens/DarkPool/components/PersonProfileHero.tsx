import { UI_DIR, dirIcon } from '../../../lib/i18n/direction';
import { PartyTag } from './PartyTag';
import type { PartyCode } from '../utils/congressParty';
import i18n from '../../../lib/i18n';
import { companyFacilityPhotoUrl } from '../utils/companyFacilityPhotos';
import { useTheme } from '../../../context/ThemeContext';
import { companyBrandGradient } from '../utils/companyBrandColors';
import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ActivityIndicator } from '../../../components/ui/AppSpinner';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  DayNavBlurButton,
  DRAWER_MENU_BUTTON_SIZE,
} from '../../../components/ui/DayNavBlurButton';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { APP_TYPE } from '../../../components/ui/appType';
import { ltrNameText } from '../utils/bidi';
import { portraitDisplayUrl } from '../utils/investorPlaceholder';
import { TickerLogo } from '../../Portfolios/components/TickerLogo';
import StaticDesignTokens from '../../../components/ui/DesignTokens';
import { blackAlpha, PURE_BLACK, PURE_WHITE } from '../../../components/ui/designTokensStatic';

const HERO_ICON_SIZE = DRAWER_MENU_BUTTON_SIZE;
const HERO_ICON_GLYPH = 22;
const HERO_ACTION_GAP = 14;
const HERO_BAR_HP = 16;
const HERO_LOGO_SIZE = 140;
interface Props {
  name: string;
  photoCandidates: string[];
  height: number;
  topInset: number;
  onBack: () => void;
  onBell: () => void;
  /** בלי — אין כפתור שיתוף (תיקי אינסיידרים: תוכן בתשלום, לא מופץ) */
  onShare?: () => void;
  isFollowing: boolean;
  followBusy?: boolean;
  bellA11yLabel: string;
  shareA11yLabel?: string;
  /** contentOffset.y של ה-ScrollView — overscroll (y < 0) עושה pull-to-zoom. */
  scrollY?: Animated.Value;
  /**
   * שכבת תמונה מוצמדת מתחת ל-ScrollView (Android / RefreshControl).
   * scale בלבד ב-overscroll; בגלילה למטה עוקבת אחרי התוכן.
   */
  pinned?: boolean;
  /** בלי כפתורים/שם — רק התמונה (backdrop). */
  photoOnly?: boolean;
  /**
   * מעטפת ScrollView מעל backdrop מוצמד:
   * בלי תמונה כפולה — הכרום צף מעל התמונה שנשארת מאחור.
   */
  hidePhoto?: boolean;
  /** חברה ציבורית (13F) בלי דיוקן — לוגו הטיקר במרכז במקום תמונה */
  logoTicker?: string;
  /** פוליטיקאי: R / D מעל השם (QA 11.4) */
  party?: PartyCode | null;
}

/**
 * מעטפת InsiderWave: תמונת full-bleed, כפתורי אייקון עגולים קטנים, שם על הגרדיאנט.
 */
/** כמה פיקסלים של משיכה למטה מגדילים את התמונה — מעבר לזה הכל נעצר */
/** נקודת ייחוס לאינטרפולציה של המשיכה (ממשיך באותו יחס גם מעבר — בלי תקרה) */
export const HERO_MAX_STRETCH = 100;

function PersonProfileHeroInner({
  name,
  photoCandidates,
  height,
  topInset,
  onBack,
  onBell,
  onShare,
  isFollowing,
  followBusy,
  bellA11yLabel,
  shareA11yLabel,
  scrollY,
  pinned = false,
  photoOnly = false,
  hidePhoto = false,
  logoTicker,
  party,
}: Props) {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const iconColor = tokens.colors.text.primary;
  const { width: photoWidth } = useWindowDimensions();
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const candidates = useMemo(
    () => photoCandidates.filter((uri) => !failed.has(uri)),
    [photoCandidates, failed]
  );
  const rawUri = candidates[0] ?? null;
  const activeUri = rawUri ? portraitDisplayUrl(rawUri, 960) ?? rawUri : null;

  const onPhotoError = useCallback((uri: string) => {
    setFailed((prev) => {
      if (prev.has(uri)) return prev;
      const next = new Set(prev);
      next.add(uri);
      return next;
    });
  }, []);

  const photoZoomStyle = useMemo(() => {
    if (!scrollY || !(height > 0) || hidePhoto) return null;
    // משיכה למטה: התמונה גדלה למטה כמרחק המשיכה (בלי תקרה); השם יורד איתה והתוכן (שווי תיק) צמוד מתחת
    const scale = scrollY.interpolate({
      inputRange: [-HERO_MAX_STRETCH, 0],
      outputRange: [1 + HERO_MAX_STRETCH / height, 1],
      extrapolateLeft: 'extend',
      extrapolateRight: 'clamp',
    });
    // scale ממרכז → מזיזים למטה ב-(scale-1)*h/2: הראש נשאר למעלה והתחתית יורדת בדיוק כמרחק המשיכה
    const originFix = scrollY.interpolate({
      inputRange: [-HERO_MAX_STRETCH, 0],
      outputRange: [HERO_MAX_STRETCH / 2, 0],
      extrapolateLeft: 'extend',
      extrapolateRight: 'clamp',
    });
    if (!pinned) {
      return { transform: [{ translateY: originFix }, { scale }] };
    }
    const followY = scrollY.interpolate({
      inputRange: [0, 1],
      outputRange: [0, -1],
      extrapolateLeft: 'clamp',
    });
    return {
      transform: [{ translateY: followY }, { translateY: originFix }, { scale }],
    };
  }, [scrollY, height, pinned, hidePhoto]);

  // השם צמוד לתחתית התמונה: במשיכה למטה יורד באותו מרחק
  const nameFollowStyle = useMemo(() => {
    if (!scrollY) return null;
    return {
      transform: [
        {
          translateY: scrollY.interpolate({
            inputRange: [-HERO_MAX_STRETCH, 0],
            outputRange: [HERO_MAX_STRETCH, 0],
            extrapolateLeft: 'extend',
            extrapolateRight: 'clamp',
          }),
        },
      ],
    };
  }, [scrollY]);

  const photo = hidePhoto ? null : (
    <Animated.View
      style={[styles.photoLayer, { width: photoWidth, height }, photoZoomStyle]}
      pointerEvents="none"
    >
      {activeUri ? (
        <Image
          source={{ uri: activeUri }}
          style={{ width: photoWidth, height }}
          contentFit="cover"
          contentPosition="top"
          cachePolicy="memory-disk"
          recyclingKey={name || activeUri}
          priority="high"
          transition={0}
          onError={() => onPhotoError(rawUri!)}
          accessibilityLabel={name}
        />
      ) : (
        <LinearGradient
          // חברה (לוגו): אותו רקע כהה-מקצועי של כרטיס החברה; אדם בלי דיוקן — הגוון הירקרק הקודם
          // eslint-disable-next-line no-restricted-syntax -- גרדיאנט אמנותי מעל הפורטרט
          colors={logoTicker?.trim() ? companyBrandGradient(logoTicker, isDarkMode) : ['rgba(26,38,26,0.55)', 'rgba(15,22,15,0.28)', 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ width: photoWidth, height }}
        />
      )}
      {!activeUri && logoTicker?.trim() && companyFacilityPhotoUrl(logoTicker) ? (
        // המתקן של החברה — חלש מאוד ברקע הכותרת
        <Image
          source={{ uri: companyFacilityPhotoUrl(logoTicker)! }}
          style={[StyleSheet.absoluteFill, { opacity: isDarkMode ? 0.24 : 0.18 }]}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={200}
        />
      ) : null}
      {!activeUri && logoTicker?.trim() ? (
        <>
          <View style={[StyleSheet.absoluteFill, styles.logoCenter]}>
            <View style={styles.heroLogoPlate}>
              <TickerLogo symbol={logoTicker.trim()} size={HERO_LOGO_SIZE} />
            </View>
          </View>
        </>
      ) : null}
      <LinearGradient
        colors={[
          blackAlpha(0.42),
          'transparent',
          blackAlpha(0.12),
          StaticDesignTokens.colors.onMedia.scrimMedium,
          blackAlpha(0.92),
        ]}
        locations={[0, 0.28, 0.52, 0.78, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
    </Animated.View>
  );

  if (photoOnly) {
    return (
      <View
        collapsable={false}
        pointerEvents="none"
        // בלי חיתוך: התמונה גדלה מתחת לגובה בזמן משיכה
        style={[styles.root, { height, overflow: 'visible' }]}
      >
        {photo}
      </View>
    );
  }

  return (
    <View
      collapsable={false}
      pointerEvents={hidePhoto ? 'box-none' : 'auto'}
      // השם יורד מתחת לגובה בזמן משיכה — לא לחתוך
      style={[styles.root, { height }, scrollY ? { overflow: 'visible' } : null]}
    >
      {photo}

      <View style={[styles.topBar, { paddingTop: Math.max(topInset, 8) + 6 }]}>
        <DayNavBlurButton
          size={HERO_ICON_SIZE}
          glassIntensity="subtle"
          overMedia={!hidePhoto}
          onPress={onBack}
          accessibilityLabel={i18n.t('auto.screens__DarkPool__components__PersonProfileHero.s1')}
        >
          <Ionicons
            name={dirIcon('chevron-forward')}
            size={HERO_ICON_GLYPH}
            color={iconColor}
            style={styles.iconMark}
          />
        </DayNavBlurButton>
        <View style={styles.actions}>
          <DayNavBlurButton
            size={HERO_ICON_SIZE}
            glassIntensity="subtle"
            overMedia={!hidePhoto}
            onPress={onBell}
            accessibilityLabel={bellA11yLabel}
            disabled={followBusy}
          >
            {followBusy ? (
              <ActivityIndicator size="small" color={iconColor} />
            ) : (
              <Ionicons
                name={isFollowing ? 'notifications' : 'notifications-outline'}
                size={HERO_ICON_GLYPH}
                color={iconColor}
                style={styles.iconMark}
              />
            )}
          </DayNavBlurButton>
          {onShare ? (
            <DayNavBlurButton
              size={HERO_ICON_SIZE}
              glassIntensity="subtle"
              overMedia={!hidePhoto}
              onPress={onShare}
              accessibilityLabel={shareA11yLabel}
            >
              <Ionicons
                name="share-outline"
                size={HERO_ICON_GLYPH}
                color={iconColor}
                style={styles.iconMark}
              />
            </DayNavBlurButton>
          ) : null}
        </View>
      </View>

      <Animated.View style={[styles.nameWrap, nameFollowStyle]} pointerEvents="none">
        {party ? (
          <View style={styles.partyRow}>
            <PartyTag party={party} size="md" />
          </View>
        ) : null}
        <Text style={[styles.name, !!logoTicker?.trim() && styles.nameLeft]} numberOfLines={2}>
          {name}
        </Text>
      </Animated.View>
    </View>
  );
}

export const PersonProfileHero = memo(PersonProfileHeroInner);

const styles = StyleSheet.create({
  root: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  photoLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    width: '100%',
  },
  heroWatermark: {
    position: 'absolute',
    right: -60,
    top: 40,
    opacity: 0.08,
    transform: [{ rotate: '-12deg' }],
  },
  heroLogoPlate: {
    borderRadius: 999,
    shadowColor: PURE_BLACK,
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  logoCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    direction: UI_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: HERO_BAR_HP,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: HERO_ACTION_GAP,
  },
  iconMark: {
    width: HERO_ICON_GLYPH,
    height: HERO_ICON_GLYPH,
    textAlign: 'center',
    includeFontPadding: false,
    lineHeight: HERO_ICON_GLYPH,
  },
  nameWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  // תג המפלגה מעל השם, באותו צד (ימין פיזי)
  partyRow: {
    direction: 'ltr',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 6,
  },
  // חברה ציבורית (שם לועזי) — מיושר לשמאל
  nameLeft: {
    textAlign: 'left',
  },
  name: {
    ...ltrNameText,
    fontSize: APP_TYPE.pageTitle.fontSize,
    fontVariant: ['tabular-nums'],
    lineHeight: APP_TYPE.pageTitle.lineHeight,
    fontWeight: APP_TYPE.pageTitle.fontWeight,
    letterSpacing: APP_TYPE.pageTitle.letterSpacing,
    color: PURE_WHITE,
    alignSelf: 'stretch',
  },
});
