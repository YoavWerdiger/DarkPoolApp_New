import i18n from '../../lib/i18n';
import React, { useCallback } from 'react';
import { Pressable, Text, type TextStyle } from 'react-native';
import { openUserProfile } from '../../lib/openUserProfile';

type Props = {
  userId?: string;
  name: string;
  onPress?: () => void;
  disabled?: boolean;
  style?: TextStyle | TextStyle[];
  numberOfLines?: number;
};

export default function UserNameButton({
  userId,
  name,
  onPress,
  disabled = false,
  style,
  numberOfLines,
}: Props) {

  // ברירת מחדל: פותח את הפרופיל הציבורי; קורא יכול להעביר onPress משלו (למשל לסגור שיט קודם)
  const handlePress = useCallback(() => {
    if (onPress) onPress();
    else openUserProfile(userId);
  }, [onPress, userId]);

  const canPress = !disabled && (!!onPress || !!userId);
  if (!canPress) {
    return (
      <Text style={style} numberOfLines={numberOfLines}>
        {name}
      </Text>
    );
  }

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={i18n.t('auto.components__profile__UserNameButton.s1', { v0: name })}
      // shrinks in a row (name · badges · Follow) — a long name truncates instead of pushing Follow over the next button
      // a plain style (a function style isn't applied here) — shrinks so a long name truncates instead of pushing Follow over the next button
      style={{ flexShrink: 1, minWidth: 0 }}
    >
      <Text style={style} numberOfLines={numberOfLines}>
        {name}
      </Text>
    </Pressable>
  );
}
