import i18n from '../../lib/i18n';
import React, { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { TEXT_DIR } from '../../lib/i18n/language';
import {
  useRegistration,
  type RegistrationData,
} from '../../context/RegistrationContext';
import CashAppScreen from '../../components/ui/CashAppScreen';
import CashAppButton from '../../components/ui/CashAppButton';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import OnboardingChoiceRow, {
  OnboardingChoiceGroup,
} from '../../components/onboarding/OnboardingChoiceRow';
import OnboardingSwipeCards from '../../components/onboarding/OnboardingSwipeCards';
import { StopSlider } from '../../components/onboarding/StopSlider';
import { PortfolioCurve } from '../../components/onboarding/PortfolioCurve';
import { ExpandingTiles } from '../../components/onboarding/ExpandingTiles';
import { ExperienceStairs } from '../../components/onboarding/ExperienceStairs';
import { GoalPath, MarketHeatmap, ReferralOrbit, StyleRange } from '../../components/onboarding/PlayfulPickers';
import { VerticalStopSlider } from '../../components/onboarding/VerticalStopSlider';
import { HapticFeedback } from '../../utils/hapticFeedback';
import type { OnboardingStepKey } from '../../constants/onboardingFlow';
import { ONBOARDING_STEPS, ONBOARDING_TOTAL_STEPS } from '../../constants/onboardingFlow';
import {
  safeRegistrationBack,
  useRegistrationExitOptional,
} from '../../hooks/useExitRegistration';

type IntroField =
  | 'ageRange'
  | 'experienceLevel'
  | 'tradingFocus'
  | 'tradingStyles'
  | 'markets'
  | 'goals'
  | 'tradingPlatform'
  | 'portfolioSize'
  | 'referralSource';

export type IntroQuestionConfig = {
  field: IntroField;
  stepKey: OnboardingStepKey;
  title: string;
  subtitle: string;
  options: {
    label: string;
    value: string;
    emoji?: string;
    icon?: React.ComponentProps<typeof import('@expo/vector-icons').Ionicons>['name'];
    level?: number;
    description?: string;
    shortLabel?: string;
    logo?: string | number;
  }[];
  nextRoute: string;
  /** Optional questions stay continuable without a selection */
  optional?: boolean;
  allowDeselect?: boolean;
  /** Display mode: 'list' (default), 'swipe', או סליידר עם עצירות */
  displayMode?: 'list' | 'swipe' | 'curve' | 'sliderLevel' | 'sliderIcon' | 'sliderMoney' | 'sliderGauge' | 'sliderRank' | 'stairs' | 'sliderVertical' | 'tiles' | 'styleCards' | 'marketCards' | 'goalCards' | 'sourceCards';
  /** Multi-select question — the answer is stored as an array of values */
  multiple?: boolean;
  /** Picking this option opens a free-text field (e.g. «Other» platform) */
  otherText?: { value: string; field: 'platformOther'; placeholder: string };
};

/** Registration state holds either a single value or an array, depending on the question. */
const toValueArray = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.filter((v): v is string => typeof v === 'string' && v !== '');
  }
  return typeof raw === 'string' && raw !== '' ? [raw] : [];
};

type Props = {
  navigation: any;
  config: IntroQuestionConfig;
};

/**
 * One-question intro step (Revolut logic: title = question, glass radio list, single CTA).
 * Supports two display modes: 'list' (default) and 'swipe'.
 */
const RegistrationIntroQuestionScreen = ({ navigation, config }: Props) => {
  const { data, setData } = useRegistration();
  const exitRegistration = useRegistrationExitOptional();
  const tokens = useDesignTokens();
  const isMulti = !!config.multiple;
  const [selected, setSelected] = useState<string[]>(() => toValueArray(data[config.field]));
  const [otherText, setOtherText] = useState<string>(() => (config.otherText ? String(data[config.otherText.field] ?? '') : ''));
  const showOther = !!config.otherText && selected.includes(config.otherText.value);

  const canContinue = config.optional ? true : selected.length > 0;
  const displayMode = config.displayMode || 'list';
  // a horizontal slider (portfolio size etc.): dragging its knob sideways was taken as the swipe-back
  // gesture and closed the step — back stays on the header arrow here
  const hasHorizontalSlider =
    displayMode === 'sliderLevel' ||
    displayMode === 'sliderIcon' ||
    displayMode === 'sliderMoney' ||
    displayMode === 'sliderGauge';
  useEffect(() => {
    if (!hasHorizontalSlider) return;
    navigation.setOptions({ gestureEnabled: false });
  }, [hasHorizontalSlider, navigation]);

  const handleNext = () => {
    if (!canContinue) return;
    setData({
      ...data,
      [config.field]: isMulti ? selected : selected[0] ?? '',
      ...(config.otherText ? { [config.otherText.field]: showOther ? otherText.trim() : '' } : null),
      accountType: data.accountType || 'free',
    } as RegistrationData);
    navigation.navigate(config.nextRoute);
  };

  const handleSkip = () => {
    void HapticFeedback.selection();
    setData({
      ...data,
      [config.field]: isMulti ? [] : '',
      accountType: data.accountType || 'free',
    } as RegistrationData);
    navigation.navigate(config.nextRoute);
  };

  const handleValueChange = (newValue: string) => {
    setSelected(newValue ? [newValue] : []);
  };

  const handleOptionPress = (optionValue: string) => {
    setSelected((prev) => {
      if (isMulti) {
        return prev.includes(optionValue)
          ? prev.filter((v) => v !== optionValue)
          : [...prev, optionValue];
      }
      if (prev[0] === optionValue) {
        return config.allowDeselect ? [] : prev;
      }
      return [optionValue];
    });
  };

  return (
    <CashAppScreen
      title={config.title}
      subtitle={displayMode === 'swipe' ? undefined : config.subtitle}
      currentStep={ONBOARDING_STEPS[config.stepKey]}
      totalSteps={ONBOARDING_TOTAL_STEPS}
      progressVariant="dots"
      showBack
      onBack={() => {
        void HapticFeedback.impactLight();
        safeRegistrationBack(navigation, { exit: exitRegistration });
      }}
      footer={
        <View>
          <CashAppButton
            title={displayMode === 'swipe' ? i18n.t('auto.screens__Auth__RegistrationIntroQuestionScreen.s2') : i18n.t('auto.screens__Auth__RegistrationIntroQuestionScreen.s3')}
            variant="primary"
            size="lg"
            onPress={handleNext}
            disabled={!canContinue}
          />
          {/* שאלה אופציונלית (גודל תיק): הסליידר מתחיל עם ערך מסומן — «דלג» שומר בלי תשובה */}
          {config.optional ? (
            <CashAppButton
              title={i18n.t('auto.screens__Auth__RegistrationIntroQuestionScreen.s4')}
              variant="ghost"
              size="lg"
              onPress={handleSkip}
            />
          ) : null}
        </View>
      }
    >
      {displayMode === 'styleCards' || displayMode === 'marketCards' || displayMode === 'goalCards' || displayMode === 'sourceCards' ? (
        <>
          {/* one small interaction per question (scenario / heatmap / path / orbit) */}
          {displayMode === 'styleCards' ? (
            <StyleRange options={config.options} selected={selected} onToggle={handleOptionPress} />
          ) : displayMode === 'marketCards' ? (
            <MarketHeatmap options={config.options} selected={selected} onToggle={handleOptionPress} />
          ) : displayMode === 'goalCards' ? (
            <GoalPath options={config.options} selected={selected} onToggle={handleOptionPress} />
          ) : (
            <ReferralOrbit options={config.options} selected={selected} onToggle={handleOptionPress} />
          )}
          <View style={{ flex: 1 }} />
        </>
      ) : displayMode === 'curve' ? (
        <>
          <PortfolioCurve options={config.options} value={selected[0] ?? ''} onChange={handleValueChange} />
          <View style={{ flex: 1 }} />
        </>
      ) : displayMode === 'sliderVertical' ? (
        <>
          <VerticalStopSlider
            options={config.options}
            value={selected[0] ?? ''}
            onChange={handleValueChange}
          />
          <View style={{ flex: 1 }} />
        </>
      ) : displayMode === 'stairs' ? (
        <>
          <ExperienceStairs
            options={config.options}
            value={selected[0] ?? ''}
            onChange={handleValueChange}
          />
          <View style={{ flex: 1 }} />
        </>
      ) : displayMode === 'tiles' ? (
        <>
          <ExpandingTiles
            options={config.options}
            value={selected[0] ?? ''}
            onChange={handleValueChange}
          />
          <View style={{ flex: 1 }} />
        </>
      ) : displayMode === 'sliderLevel' ||
        displayMode === 'sliderIcon' ||
        displayMode === 'sliderMoney' ||
        displayMode === 'sliderGauge' ||
        displayMode === 'sliderRank' ? (
        <>
          <StopSlider
            options={config.options}
            value={selected[0] ?? ''}
            onChange={handleValueChange}
            control={displayMode === 'sliderRank' ? 'list' : 'slider'}
            hero={
              displayMode === 'sliderMoney'
                ? 'money'
                : displayMode === 'sliderGauge'
                  ? 'gauge'
                  : displayMode === 'sliderRank'
                    ? 'rank'
                  : displayMode === 'sliderLevel'
                    ? 'level'
                    : 'icon'
            }
          />
          <View style={{ flex: 1 }} />
        </>
      ) : displayMode === 'swipe' ? (
        <OnboardingSwipeCards
          options={config.options}
          currentValue={selected[0] ?? ''}
          onValueChange={handleValueChange}
        />
      ) : (
        <>
          <OnboardingChoiceGroup>
            {config.options.map((opt, i) => (
              <OnboardingChoiceRow
                key={opt.value}
                index={i}
                icon={opt.icon}
                logo={opt.logo}
                level={opt.level}
                description={opt.description}
                label={opt.label}
                selected={selected.includes(opt.value)}
                allowDeselect={!!config.allowDeselect}
                multiple={isMulti}
                onPress={() => handleOptionPress(opt.value)}
              />
            ))}
          </OnboardingChoiceGroup>
          {showOther ? (
            <TextInput
              value={otherText}
              onChangeText={setOtherText}
              placeholder={config.otherText!.placeholder}
              placeholderTextColor={tokens.colors.text.secondary}
              maxLength={80}
              autoFocus
              returnKeyType="done"
              style={{
                marginTop: APP_LAYOUT.componentGap,
                minHeight: 52,
                borderRadius: 16,
                paddingHorizontal: 16,
                fontSize: 16,
                color: tokens.colors.text.primary,
                backgroundColor: tokens.colors.background.cardSolid,
                textAlign: 'right',
                writingDirection: TEXT_DIR,
              }}
            />
          ) : null}
          <View style={{ flex: 1 }} />
        </>
      )}
    </CashAppScreen>
  );
};

export default RegistrationIntroQuestionScreen;
