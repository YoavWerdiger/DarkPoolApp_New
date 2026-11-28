import { companyFacilityPhotoUrl } from '../utils/companyFacilityPhotos';
import { useTheme } from '../../../context/ThemeContext';
import { companyBrandGradient } from '../utils/companyBrandColors';
import React, { memo, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { APP_TYPE } from '../../../components/ui/appType';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { TickerLogo } from '../../Portfolios/components/TickerLogo';
import {
  portraitDisplayUrl,
  portraitPhotoCandidates,
} from '../utils/investorPlaceholder';

import { PURE_BLACK, PURE_WHITE } from '../../../components/ui/designTokensStatic';
/** פולבק בלי תמונה — מונוגרם ראשי־תיבות (לא לוגו מניה), חוץ מחברה (logoTicker) — לוגו הטיקר שלה. */

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function monogramColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const palette = ['#1B4332', '#2D6A4F', '#1D3557', '#457B9D', '#3D348B', '#5C4D7A'];
  return palette[Math.abs(hash) % palette.length];
}

interface Props {
  name: string;
  imageUrl?: string | null;
  ticker?: string;
  kind?: 'politician' | 'insider' | 'fund_manager';
  personId?: string;
  /** card = רקע מלא לכרטיס גילוי; circle = אווטאר עגול */
  layout: 'card' | 'circle';
  size?: number;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  children?: React.ReactNode;
  /** עדיפות לטעינה — visible / high לרשימות על המסך */
  priority?: 'low' | 'normal' | 'high';
  /** חברה ציבורית (13F): אין דיוקן — מציגים את לוגו הטיקר במקום מונוגרם */
  logoTicker?: string;
}

function circleStyle(n: number) {
  return { width: n, height: n, borderRadius: n / 2 };
}

function InvestorPortraitFallbackInner({
  name,
  imageUrl,
  ticker,
  kind,
  personId,
  layout,
  size = 52,
  style,
  imageStyle,
  children,
  priority = 'normal',
  logoTicker,
}: Props) {
  const tokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const brandBg = companyBrandGradient(logoTicker, isDarkMode);
  const facilityUri = companyFacilityPhotoUrl(logoTicker);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());

  const candidates = useMemo(
    () =>
      portraitPhotoCandidates({
        imageUrl,
        kind,
        personId,
        name,
      }).filter((u) => !failed.has(u) && !u.includes('transback.png')),
    [imageUrl, kind, personId, name, failed]
  );

  const rawUri = candidates[0] ?? null;
  const thumbEdge = layout === 'circle' ? Math.max(128, size * 3) : 720;
  const uri = rawUri ? portraitDisplayUrl(rawUri, thumbEdge) ?? rawUri : null;
  const initials = initialsFromName(name);
  const monoBg = monogramColor(personId || name || ticker || 'x');
  const recyclingKey = personId || name || uri || 'portrait';

  const logo = logoTicker?.trim();
  if (!uri && logo) {
    if (layout === 'circle') {
      return (
        <View
          style={[circleStyle(size), styles.ring, { borderColor: tokens.colors.border.subtle }, style]}
          accessibilityLabel={name}
        >
          <TickerLogo symbol={logo} size={size} />
        </View>
      );
    }
    return (
      // חברה: רקע «פיננסי» כהה (זהה בבהיר ובכהה), סימן מים גדול של הלוגו בפינה, והלוגו על אריח נקי במרכז
      <View style={[styles.cardBg, { backgroundColor: brandBg[1] }, style]}>
        <LinearGradient colors={brandBg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        {facilityUri ? (
          // המתקן של החברה — חלש מאוד ברקע
          <Image
            source={{ uri: facilityUri }}
            style={[StyleSheet.absoluteFill, { opacity: isDarkMode ? 0.22 : 0.16 }]}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
          />
        ) : null}
        <View style={styles.cardMonoCenter} accessibilityLabel={name}>
          <View style={styles.logoPlate}>
            <TickerLogo symbol={logo} size={84} />
          </View>
        </View>
        {children}
      </View>
    );
  }

  if (layout === 'circle') {
    if (!uri) {
      return (
        <View
          style={[
            circleStyle(size),
            styles.ring,
            styles.mono,
            { borderColor: tokens.colors.border.subtle, backgroundColor: monoBg },
            style,
          ]}
          accessibilityLabel={name}
        >
          <Text style={[styles.monoText, { fontSize: Math.round(size * 0.34) }]}>
            {initials}
          </Text>
        </View>
      );
    }
    return (
      <View
        style={[
          circleStyle(size),
          styles.ring,
          { borderColor: tokens.colors.border.subtle },
          style,
        ]}
      >
        <Image
          source={{ uri }}
          style={[circleStyle(size), imageStyle]}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={recyclingKey}
          priority={priority}
          transition={0}
          onError={() =>
            setFailed((prev) => {
              const next = new Set(prev);
              next.add(rawUri!);
              return next;
            })
          }
          accessibilityLabel={name}
        />
      </View>
    );
  }

  if (!uri) {
    return (
      <View style={[styles.cardBg, { backgroundColor: tokens.colors.background.cardSolid }, style]}>
        <LinearGradient
          colors={[monoBg, tokens.colors.background.primary]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.cardMonoCenter}>
          <View
            style={[
              styles.cardMonoCircle,
              { backgroundColor: tokens.colors.background.navChrome },
            ]}
          >
            <Text style={styles.cardMonoText}>{initials}</Text>
          </View>
        </View>
        {children}
      </View>
    );
  }

  return (
    <View style={[styles.cardBg, { backgroundColor: tokens.colors.background.cardSolid }, style]}>
      <Image
        source={{ uri }}
        style={[StyleSheet.absoluteFill, styles.cardImage, imageStyle]}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={recyclingKey}
        priority={priority}
        transition={0}
        onError={() =>
          setFailed((prev) => {
            const next = new Set(prev);
            next.add(rawUri!);
            return next;
          })
        }
        accessibilityLabel={name}
      />
      {children}
    </View>
  );
}

function InvestorPortraitInner({
  name,
  imageUrl,
  ticker,
  kind,
  personId,
  layout,
  size = 52,
  style,
  imageStyle,
  children,
  priority = 'normal',
  logoTicker,
}: Props) {
  const tokens = useDesignTokens();
  const [failed, setFailed] = useState<Set<string>>(() => new Set());

  const candidates = useMemo(
    () =>
      portraitPhotoCandidates({
        imageUrl,
        kind,
        personId,
        name,
      }).filter((u) => !failed.has(u) && !u.includes('transback.png')),
    [imageUrl, kind, personId, name, failed]
  );

  const rawUri = candidates[0] ?? null;
  const thumbEdge = layout === 'circle' ? Math.max(128, size * 3) : 720;
  const uri = rawUri ? portraitDisplayUrl(rawUri, thumbEdge) ?? rawUri : null;
  const recyclingKey = personId || name || uri || 'portrait';

  if (uri) {
    if (layout === 'circle') {
      return (
        <View
          style={[
            circleStyle(size),
            styles.ring,
            { backgroundColor: tokens.colors.background.cardSolid, borderWidth: 0 },
            style,
          ]}
        >
          <Image
            source={{ uri }}
            style={[circleStyle(size), { backgroundColor: 'transparent' }, imageStyle]}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={recyclingKey}
            priority={priority}
            transition={0}
            onError={() =>
              setFailed((prev) => {
                const next = new Set(prev);
                next.add(rawUri!);
                return next;
              })
            }
            accessibilityLabel={name}
          />
        </View>
      );
    }
    return (
      <View style={[styles.cardBg, { backgroundColor: tokens.colors.background.cardSolid }, style]}>
        <Image
          source={{ uri }}
          style={[StyleSheet.absoluteFill, styles.cardImageFull, imageStyle]}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={recyclingKey}
          priority={priority}
          transition={0}
          onError={() =>
            setFailed((prev) => {
              const next = new Set(prev);
              next.add(rawUri!);
              return next;
            })
          }
          accessibilityLabel={name}
        />
        {children}
      </View>
    );
  }

  return (
    <InvestorPortraitFallbackInner
      name={name}
      imageUrl={imageUrl}
      ticker={ticker}
      kind={kind}
      personId={personId}
      layout={layout}
      size={size}
      style={style}
      imageStyle={imageStyle}
      priority={priority}
      logoTicker={logoTicker}
    >
      {children}
    </InvestorPortraitFallbackInner>
  );
}

export const InvestorPortraitFallback = memo(InvestorPortraitFallbackInner);
export const InvestorPortrait = memo(InvestorPortraitInner);

const styles = StyleSheet.create({
  cardBg: {
    flex: 1,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  cardImage: {
    opacity: 0.55,
  },
  cardImageFull: {},
  ring: {
    overflow: 'hidden',
    borderWidth: 1,
  },
  mono: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  monoText: {
    fontWeight: APP_TYPE.sectionTitle.fontWeight,
    color: PURE_WHITE,
    letterSpacing: 0.5,
  },
  // בלי מסגרת סביב הלוגו — רק צל רך
  logoPlate: {
    borderRadius: 999,
    shadowColor: PURE_BLACK,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  companyWatermark: {
    position: 'absolute',
    right: -50,
    bottom: -30,
    opacity: 0.09,
    transform: [{ rotate: '-12deg' }],
  },
  cardMonoCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 28,
  },
  cardMonoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMonoText: {
    fontSize: APP_TYPE.cardMetricValue.fontSize,
    fontVariant: ['tabular-nums'],
    lineHeight: APP_TYPE.cardMetricValue.lineHeight,
    fontWeight: APP_TYPE.cardMetricValue.fontWeight,
    color: PURE_WHITE,
    letterSpacing: 0.5,
  },
});

export { INVESTOR_PORTRAIT_PLACEHOLDER_URI } from '../utils/investorPlaceholder';
