import i18n from '../../lib/i18n';
import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { AccessLevel } from '../../types/learning';
import { useDesignTokens } from '../ui/DesignTokens';
import { ACADEMY_TYPE } from './academyLayout';

import { PURE_WHITE } from '../ui/designTokensStatic';
interface AccessBadgeProps {
  access: AccessLevel;
}

export const AccessBadge: React.FC<AccessBadgeProps> = ({ access }) => {
  const DesignTokens = useDesignTokens();
  
  const styles = useMemo(() => StyleSheet.create({
    badge: {
      paddingHorizontal: DesignTokens.spacing.sm,
      paddingVertical: DesignTokens.spacing.xs,
      borderRadius: DesignTokens.borderRadius.sm,
      ...DesignTokens.shadows.sm,
    },
    badgeText: {
      ...ACADEMY_TYPE.caption,
      textAlign: 'center',
    },
  }), [DesignTokens]);
  
  const getBadgeConfig = (access: AccessLevel) => {
    switch (access) {
      case 'free':
        return {
          text: i18n.t('auto.components__learning__AccessBadge.s1'),
          backgroundColor: DesignTokens.colors.success.main,
          textColor: PURE_WHITE,
        };
      case 'registration':
        return {
          text: i18n.t('auto.components__learning__AccessBadge.s2'),
          backgroundColor: DesignTokens.colors.info.main,
          textColor: PURE_WHITE,
        };
      case 'paid':
        return {
          text: i18n.t('auto.components__learning__AccessBadge.s3'),
          backgroundColor: DesignTokens.colors.warning.main,
          textColor: PURE_WHITE,
        };
      default:
        return {
          text: i18n.t('auto.components__learning__AccessBadge.s4'),
          backgroundColor: DesignTokens.colors.text.tertiary,
          textColor: PURE_WHITE,
        };
    }
  };

  const config = getBadgeConfig(access);

  return (
    <View style={[styles.badge, { backgroundColor: config.backgroundColor }]}>
      <Text style={[styles.badgeText, { color: config.textColor }]}>
        {config.text}
      </Text>
    </View>
  );
};

