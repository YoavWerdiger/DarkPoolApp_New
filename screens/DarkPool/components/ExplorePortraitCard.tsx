import { ROOT_DIR } from '../../../lib/i18n/direction';
import i18n from '../../../lib/i18n';
import React, { memo, useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useDesignTokens } from '../../../components/ui/DesignTokens';
import { SoftUI } from '../../../components/ui/softUiPalette';
import { HapticFeedback } from '../../../utils/hapticFeedback';
import type { ExplorePerson } from '../../../services/darkpool/uwExploreService';
import { formatInsiderDisplayName } from '../utils/investorPlaceholder';
import { InvestorPortrait } from './InvestorPortrait';
import { hebrewText, ltrNameText, toDataIsland } from '../utils/bidi';
import { isNegativeReturnMetric } from '../utils/exploreDisplay';
import { DARK_POOL_TYPE } from '../darkPoolLayout';
import { EXPLORE_PROFILE_CARD } from '../utils/exploreGrid';
import { congressMemberLabel, isKnownCongressMember } from '../utils/congressGender';
import StaticDesignTokens from '../../../components/ui/DesignTokens';
import { blackAlpha, PREMIUM_GOLD, PURE_WHITE } from '../../../components/ui/designTokensStatic';
import { I18nManager } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getStoredLanguage, isRtlLanguage } from '../../../lib/i18n/language';
import { fundDisplayName } from '../utils/knownInvestorPortraits';
import { isFreeInsiderProfile, useInsidersLocked, useOpenPremiumPromo } from '../utils/insidersPremium';

const HEBREW_LETTER = /[\u0590-\u05FF]/;

function isolateNumericRuns(text: string): string {
  return text.replace(/\d+(?:[.,]\d+)*/g, (run) => `\u2066${run}\u2069`);
}

/** תפקיד או שיוך — לא מונה עסקאות, לא «דיווח», לא מדד. */
function profileRole(subtitle: string | null | undefined, metric: string | null | undefined): string | null {
  const raw = subtitle?.trim() ?? '';
  if (!raw || raw === metric?.trim()) return null;
  if (raw === 'קונגרס' || raw === 'בכיר' || raw === 'פעילות אחרונה') return null;
  // אותן תוויות בשפת הממשק (מגיעות מהשירותים המתורגמים)
  if (
    raw === i18n.t('auto.services__darkpool__exploreDiscoveryService.s1') ||
    raw === i18n.t('auto.services__darkpool__personPortraitService.s1') ||
    raw === i18n.t('auto.screens__DarkPool__DarkPoolTradeDetailScreen.s1') ||
    raw === i18n.t('auto.screens__DarkPool__DarkPoolExploreScreen.s3')
  )
    return null;
  if (/^דיווח\b/.test(raw)) return null;
  if (/עסקאות|עוקב/.test(raw)) return null;
  return raw;
}

interface Props {
  person: ExplorePerson;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** מציג את person.metric (למשל עודף תשואה) בירוק/אדום מתחת לשם */
  showMetric?: boolean;
}

export const ExplorePortraitCard = memo(function ExplorePortraitCard({
  person,
  onPress,
  style,
  showMetric = false,
}: Props) {
  const tokens = useDesignTokens();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  // free users: every profile but the free ones is Premium — gold badge, a tap opens the promo
  const insidersLocked = useInsidersLocked();
  const openPromo = useOpenPremiumPromo();
  const locked = insidersLocked && !isFreeInsiderProfile(person.id);
  const { width: cardW, height: cardH } = EXPLORE_PROFILE_CARD;
  const baseName =
    person.kind === 'insider'
      ? formatInsiderDisplayName(person.name)
      : person.name;
  // funds shown under their own name (Berkshire) — whatever list the card came from
  const displayName = fundDisplayName(person.id, baseName);
  const renamed = displayName !== baseName;
  const nameIsLatin = displayName.trim().length > 0 && !HEBREW_LETTER.test(displayName);
  const isCompany = person.entity_type === 'company';
  // חבר/חברת קונגרס — תמיד אותה תווית (בלי «דיווח לפני…» / מפלגה), מגדר מהמאגר הרשמי
  const role =
    person.kind === 'politician' && isKnownCongressMember(person.id)
      ? congressMemberLabel(person.id)
      : renamed
        ? null
        : profileRole(person.subtitle, person.metric);
  const roleIsLatin = !!role && !HEBREW_LETTER.test(role);

  const content = (
    <View
      style={[styles.card, { width: cardW, height: cardH }, style]}
    >
      <InvestorPortrait
        name={displayName}
        imageUrl={person.image_url}
        ticker={person.ticker}
        kind={person.kind}
        personId={person.id}
        logoTicker={person.entity_type === 'company' ? person.ticker : undefined}
        layout="card"
        style={styles.bg}
        priority="high"
      >
        <LinearGradient
          colors={['transparent', StaticDesignTokens.colors.onMedia.scrimHalf, blackAlpha(0.94)]}
          locations={[0.08, 0.46, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.footer}
        >
          <Text
            style={[styles.name, nameIsLatin ? styles.nameLatin : styles.nameHebrew, isCompany && styles.left]}
            numberOfLines={2}
          >
            {nameIsLatin ? displayName : isolateNumericRuns(displayName)}
          </Text>
          {showMetric && person.metric ? (
            <Text
              style={[
                styles.metric,
                { color: isNegativeReturnMetric(person.metric) ? tokens.colors.text.danger : tokens.colors.text.success },
              ]}
              numberOfLines={1}
            >
              {toDataIsland(person.metric)}
            </Text>
          ) : null}
          {role ? (
            <Text
              style={[styles.role, roleIsLatin ? styles.roleLatin : null, isCompany && styles.left]}
              numberOfLines={1}
            >
              {roleIsLatin ? role : isolateNumericRuns(role)}
            </Text>
          ) : null}
        </LinearGradient>
      </InvestorPortrait>
      {locked ? (
        <View style={styles.premiumPill} pointerEvents="none">
          <Text style={styles.premiumPillText}>{i18n.t('auto.screens__ChatNew__ChatGroupsListScreen.prem2')}</Text>
          <Ionicons name="lock-closed" size={11} color={PURE_WHITE} />
        </View>
      ) : null}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      onPress={() => {
        void HapticFeedback.selection();
        if (locked) openPromo();
        else onPress();
      }}
      style={({ pressed }) => pressed && { opacity: 0.92 }}
    >
      {content}
    </Pressable>
  );
});

function createStyles(tokens: ReturnType<typeof useDesignTokens>) {
  return StyleSheet.create({
    // תג מפלגה בפינה העליונה (לא נוגע בשם/תפקיד בתחתית)
    partyTag: {
      position: 'absolute',
      top: 8,
      left: 8,
    },
    // same gold pill as a locked group in the chats — on the card's left
    premiumPill: {
      position: 'absolute',
      top: 10,
      end: 10,
      flexDirection: isRtlLanguage(getStoredLanguage()) === I18nManager.isRTL ? 'row' : 'row-reverse',
      alignItems: 'center',
      gap: 4,
      backgroundColor: PREMIUM_GOLD,
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 4,
    },
    premiumPillText: {
      color: PURE_WHITE,
      fontSize: 12,
      fontWeight: '700',
    },
    card: {
      borderRadius: tokens.borderRadius.xl,
      overflow: 'hidden',
      backgroundColor: 'transparent',
      borderWidth: 0,
    },
    bg: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    footer: {
      direction: ROOT_DIR,
      alignItems: 'stretch',
      paddingHorizontal: 12,
      paddingBottom: 10,
      paddingTop: 72,
      gap: 0,
    },
    name: {
      width: '100%',
      fontSize: DARK_POOL_TYPE.cardBody.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.groupLabel.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
      letterSpacing: DARK_POOL_TYPE.cardTitle.letterSpacing,
      color: PURE_WHITE,
      includeFontPadding: false,
    },
    nameLatin: {
      ...ltrNameText,
    },
    // חברה ציבורית (שם לועזי) — לשמאל
    left: {
      textAlign: 'left',
    },
    nameHebrew: {
      ...hebrewText,
    },
    metric: {
      width: '100%',
      fontSize: DARK_POOL_TYPE.cardSubtitle.fontSize,
      lineHeight: DARK_POOL_TYPE.cardSubtitle.lineHeight,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
      marginTop: -2,
      includeFontPadding: false,
    },
    role: {
      ...hebrewText,
      width: '100%',
      fontSize: DARK_POOL_TYPE.cardSubtitle.fontSize,
      fontVariant: ['tabular-nums'],
      lineHeight: DARK_POOL_TYPE.cardSubtitle.lineHeight,
      fontWeight: DARK_POOL_TYPE.cardTitle.fontWeight,
      color: SoftUI.textSecondary,
      marginTop: -2,
      includeFontPadding: false,
    },
    roleLatin: {
      ...ltrNameText,
    },
  });
}
