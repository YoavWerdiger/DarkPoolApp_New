import { SegmentedTabs } from '../ui/SegmentedTabs';
import i18n from '../../lib/i18n';
import React, { useCallback, useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { ActivityIndicator } from '../ui/AppSpinner';
import { EyeOff, Heart, User } from '../ui/icons';
import { formatPostTime } from '../../services/tweetsService';
import Reanimated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { APP_TYPE } from '../ui/appType';
import { SlidingPillGroup } from '../ui/DayDividerPill';
import { useDesignTokens } from '../ui/DesignTokens';
import { UserNameRow } from '../ui/badges/UserBadges';
import { STORY_SCREEN_HEIGHT as H } from './storyLayout';

import { PURE_BLACK } from '../ui/designTokensStatic';
/* ── Viewers / reactions sheet (inline, no nested Modal) ── */
type ViewersSheetProps = {
  insetsBottom: number;
  insetsTop: number;
  loading: boolean;
  viewers: Array<{
    story_id: string;
    viewer_id: string;
    viewed_at: string;
    emoji?: string | null;
    user: { id: string; display_name: string | null; full_name: string | null; profile_picture: string | null };
  }>;
  reactions: Array<{
    id: string;
    story_id: string;
    reactor_id: string;
    emoji: string;
    created_at: string;
    updated_at: string;
    user: { id: string; display_name: string | null; full_name: string | null; profile_picture: string | null };
  }>;
  tab: 'viewers' | 'reactions';
  onChangeTab: (tab: 'viewers' | 'reactions') => void;
  onClose: () => void;
};

export function StoryViewersSheet({
  insetsBottom,
  insetsTop,
  loading,
  viewers,
  reactions,
  tab,
  onChangeTab,
  onClose,
}: ViewersSheetProps) {
  // לפי הטופו ולערכת הנושא — כמו שאר השיטים (לא בלור כהה עם צבעים קבועים)
  const tokens = useDesignTokens();
  const SHEET_HEIGHT = Math.max(H * 0.6, 420);
  const MAX_TRANSLATE = SHEET_HEIGHT;

  const translateY = useSharedValue(MAX_TRANSLATE);
  const startY = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    translateY.value = withSpring(0, { damping: 22, stiffness: 220, mass: 0.6 });
    opacity.value = withTiming(1, { duration: 220 });
  }, []);

  const handleClose = useCallback(() => {
    opacity.value = withTiming(0, { duration: 180 });
    translateY.value = withTiming(MAX_TRANSLATE, { duration: 220 }, (finished) => {
      'worklet';
      if (finished) runOnJS(onClose)();
    });
  }, [onClose, MAX_TRANSLATE]);

  const panGesture = Gesture.Pan()
    .activeOffsetY([12, 9999])
    .failOffsetX([-24, 24])
    .onStart(() => {
      'worklet';
      startY.value = translateY.value;
    })
    .onUpdate((e) => {
      'worklet';
      const y = Math.max(0, startY.value + e.translationY);
      translateY.value = y;
    })
    .onEnd((e) => {
      'worklet';
      const shouldClose = translateY.value > MAX_TRANSLATE * 0.28 || e.velocityY > 900;
      if (shouldClose) {
        translateY.value = withTiming(MAX_TRANSLATE, { duration: 200 }, (finished) => {
          'worklet';
          if (finished) runOnJS(onClose)();
        });
        opacity.value = withTiming(0, { duration: 200 });
      } else {
        translateY.value = withSpring(0, { damping: 22, stiffness: 220, mass: 0.6 });
      }
    });

  const backdropStyle = useAnimatedStyle(() => ({ opacity: opacity.value * 0.7 }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const displayName = (u?: { display_name: string | null; full_name: string | null } | null) =>
    u?.display_name || u?.full_name || i18n.t('auto.components__stories__StoryViewersSheet.s1');

  const listData = tab === 'viewers' ? viewers : reactions;

  return (
    <View style={sheetStyles.root} pointerEvents="box-none">
      <Reanimated.View style={[sheetStyles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
      </Reanimated.View>

      <Reanimated.View
          style={[
            sheetStyles.sheet,
            {
              height: SHEET_HEIGHT,
              top: H - SHEET_HEIGHT,
              backgroundColor: tokens.colors.background.primary,
              borderTopLeftRadius: tokens.borderRadius.xl,
              borderTopRightRadius: tokens.borderRadius.xl,
            },
            sheetStyle,
          ]}
        >
          {/* גרירה לסגירה רק מהראש (ידית + טאבים) — הרשימה עצמה נגללת */}
          <GestureDetector gesture={panGesture}>
          <View>
          {/* Grabber — כמו ידית השיטים באפליקציה */}
          <View style={sheetStyles.grabberWrap} pointerEvents="none">
            <View style={[sheetStyles.grabber, { backgroundColor: tokens.colors.text.secondary }]} />
          </View>

          {/* טאבים — סרגל הטאבים האחיד */}
          <SegmentedTabs
            options={[
              { id: 'viewers' as const, label: i18n.t('auto.components__stories__StoryViewersSheet.s2', { v0: viewers.length ? ` · ${viewers.length}` : '' }) },
              { id: 'reactions' as const, label: i18n.t('auto.components__stories__StoryViewersSheet.s3', { v0: reactions.length ? ` · ${reactions.length}` : '' }) },
            ]}
            value={tab}
            onChange={onChangeTab}
            style={sheetStyles.tabsRow}
          />
          </View>
          </GestureDetector>

          {/* List / states */}
          {loading ? (
            <View style={sheetStyles.center}>
              <ActivityIndicator color={tokens.colors.primary.main} />
            </View>
          ) : listData.length === 0 ? (
            <View style={sheetStyles.center}>
              {/* Same empty-state language as the app's placeholders: a quiet badge, then one line */}
              <View style={[sheetStyles.emptyBadge, { backgroundColor: tokens.colors.background.cardSolid, borderColor: tokens.colors.border.divider }]}>
                {tab === 'viewers' ? (
                  <EyeOff size={28} color={tokens.colors.text.secondary} strokeWidth={1.75} />
                ) : (
                  <Heart size={28} color={tokens.colors.text.secondary} strokeWidth={1.75} />
                )}
              </View>
              <Text style={[sheetStyles.emptyText, { color: tokens.colors.text.secondary }]}>
                {tab === 'viewers' ? i18n.t('auto.components__stories__StoryViewersSheet.s4') : i18n.t('auto.components__stories__StoryViewersSheet.s5')}
              </Text>
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: insetsBottom + 12 }}
              showsVerticalScrollIndicator={false}
            >
              {listData.map((row: any, idx) => {
                const emoji = tab === 'viewers' ? row.emoji : row.emoji;
                const at: string | undefined = row.viewed_at || row.updated_at || row.created_at;
                return (
                  <View
                    key={`${row.viewer_id || row.reactor_id}-${idx}`}
                    style={[sheetStyles.row, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tokens.colors.border.divider }]}
                  >
                    {emoji ? <Text style={sheetStyles.rowEmoji}>{emoji}</Text> : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <UserNameRow userId={row.viewer_id || row.reactor_id || row.user?.id}>
                        <Text style={[sheetStyles.rowName, { flexShrink: 1, color: tokens.colors.text.primary }]} numberOfLines={1}>{displayName(row.user)}</Text>
                      </UserNameRow>
                      {at ? (
                        <Text style={[sheetStyles.rowWhen, { color: tokens.colors.text.secondary }]} numberOfLines={1}>
                          {formatPostTime(at)}
                        </Text>
                      ) : null}
                    </View>
                    {row.user.profile_picture ? (
                      <Image source={{ uri: row.user.profile_picture }} style={sheetStyles.avatar} />
                    ) : (
                      <View style={[sheetStyles.avatar, sheetStyles.avatarPlaceholder, { backgroundColor: tokens.colors.background.cardSolid }]}>
                        <User size={18} color={tokens.colors.text.secondary} strokeWidth={2} />
                      </View>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </Reanimated.View>
    </View>
  );
}

const sheetStyles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: PURE_BLACK,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 8,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
  },
  // עטיפה בלבד (שוליים) — סרגל הטאבים האחיד נמתח לכל הרוחב כמו בשאר המסכים
  tabsRow: {
    paddingHorizontal: 16,
    marginTop: 4,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  // Tight under the name: the name's 22pt line box already leaves air — no extra margin
  rowWhen: { ...APP_TYPE.caption, textAlign: 'right', marginTop: -1 },
  emptyBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowName: {
    fontSize: APP_TYPE.cardTitle.fontSize,
    lineHeight: 20,
    fontWeight: APP_TYPE.cardTitle.fontWeight,
    textAlign: 'right',
  },
  rowEmoji: {
    fontSize: 22,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  emptyText: {
    fontSize: APP_TYPE.cardBody.fontSize,
    lineHeight: APP_TYPE.cardBody.lineHeight,
  },
});
