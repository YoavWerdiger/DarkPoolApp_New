import { ROOT_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
// ============================================
// Chat Group Info Screen - Modern Design
// ============================================

import { isAnnouncementGroup } from '../../utils/isAnnouncementGroup';
import { legacyAlert } from '../../utils/appDialog';
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Pressable, Modal, TextInput, KeyboardAvoidingView, Platform, Animated, LayoutAnimation, UIManager } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useChat } from '../../context/ChatContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { chatGroupDisplayName, groupChatIcon } from '../../assets/chatGroups/groupChatIcons';
import { CommonActions, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useLockParentDrawerWhileFocused } from '../../hooks/useLockParentDrawerWhileFocused';
import { scheduleAfterNavigationTransition } from '../../hooks/afterNavigationTransition';
import { ChatGroupMember, ChatMemberRole } from '../../types/chat.types';
import {
  Bell,
  BellOff,
  ChevronDown,
  Play,
  Star,
  UserPlus,
  Users,
  type LucideIcon,
} from '../../components/ui/icons';
import { Collapsible } from '../../components/ui/Collapsible';
import UICard from '../../components/ui/UICard';
import ErrorState from '../../components/ui/ErrorState';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import UIButton from '../../components/ui/UIButton';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { ChatScreenShell, ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { chatGroupService } from '../../services/chat';
import { getChatMediaDisplayUri } from '../../services/chat/chatSignedMediaUrl';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { chatRtlRoot, chatRtlRow } from '../../components/chat/chatDesignTokens';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import {
  formatUserPresenceLabel,
  isUserPresenceOnline,
} from '../../utils/userPresence';
import { isolateNumericRuns } from '../DarkPool/utils/bidi';
import { useGroupNotificationMute } from '../../hooks/useGroupNotificationMute';
import { UserBadges, badgeSizeForLineHeight } from '../../components/ui/badges/UserBadges';
import { openUserProfile } from '../../lib/openUserProfile';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import AddMemberSheet from '../../components/chat/AddMemberSheet';
import { logger } from '../../utils/logger';
import { adminService } from '../../services/admin/adminService';
import {
  settingsHeroType,
  settingsGroupLabelStyle,
  settingsRowType,
  settingsBodyType,
  settingsMetaType,
  settingsCaptionType,
  settingsCaption2Type,
  settingsHebrewText,
} from '../../components/profile/settingsType';
import StaticDesignTokens from '../../components/ui/DesignTokens';

import { PURE_WHITE } from '../../components/ui/designTokensStatic';
if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function ChatGroupInfoScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { user } = useAuth();
  const { theme, isDarkMode } = useTheme();
  const DesignTokens = useDesignTokens();
  useLockParentDrawerWhileFocused();

  const { groupId } = route.params as { groupId: string };
  const { currentGroup, leaveGroup, messages, refreshCurrentGroupDetails } = useChat();
  const [retryingLoad, setRetryingLoad] = useState(false);

  const [promptVisible, setPromptVisible] = useState(false);
  const [promptTitle, setPromptTitle] = useState('');
  const [promptValue, setPromptValue] = useState('');
  const [promptCallback, setPromptCallback] = useState<((value: string) => void) | null>(null);
  const { muted: isMuted, toggleMuted } = useGroupNotificationMute(
    groupId,
    !!currentGroup?.is_muted,
  );
  const [presenceTick, setPresenceTick] = useState(0);

  const showPrompt = (title: string, defaultValue: string, callback: (value: string) => void) => {
    setPromptTitle(title);
    setPromptValue(defaultValue);
    setPromptCallback(() => callback);
    setPromptVisible(true);
  };
  const styles = useMemo(() => createStyles(DesignTokens), [DesignTokens]);
  
  // Extract media from group messages
  const groupMediaItems = useMemo(() => {
    if (!messages || messages.length === 0) return [];
    
    return messages
      .filter(msg => 
        msg.group_id === groupId && 
        msg.media_url && 
        (msg.message_type === 'image' || msg.message_type === 'video')
      )
      .map(msg => ({
        id: msg.id,
        url: msg.media_url!,
        thumbnail: msg.media_thumbnail_url || msg.media_url!,
        type: msg.message_type,
      }))
      .slice(0, 4); // One row of four — «הצג הכל» opens the gallery
  }, [messages, groupId]);

  const [gallerySignedThumbs, setGallerySignedThumbs] = useState<Record<string, string>>({});

  const galleryVideoCornerStyle = useMemo(
    () => ({
      top: DesignTokens.spacing.xs,
      right: DesignTokens.spacing.xs,
    }),
    [DesignTokens.spacing.xs],
  );

  useFocusEffect(
    useCallback(() => {
      let interval: ReturnType<typeof setInterval> | undefined;
      const stop = scheduleAfterNavigationTransition(navigation, () => {
        void refreshCurrentGroupDetails();
        interval = setInterval(() => setPresenceTick((t) => t + 1), 30_000);
      });
      return () => {
        stop();
        if (interval) clearInterval(interval);
      };
    }, [navigation, refreshCurrentGroupDetails])
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const item of groupMediaItems) {
        const t = await getChatMediaDisplayUri(item.thumbnail);
        next[item.id] = t || item.thumbnail;
      }
      if (!cancelled) setGallerySignedThumbs(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [groupMediaItems]);

  const isAdmin = currentGroup?.is_admin || false;
  // מחיקת קבוצה (QA 7.1) — למנהלי הקהילה, כמו במסך האדמין (admin-api)
  const { isAdmin: isAppAdmin } = useIsAdmin();

  const presenceNow = Date.now() + presenceTick * 0;

  const getMemberPresence = useCallback(
    (member: ChatGroupMember) => {
      const isSelf = member.user_id === user?.id;
      const isOnline = isSelf
        ? true
        : isUserPresenceOnline(member.user?.is_online, member.user?.last_active, presenceNow);
      const label = isSelf
        ? i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s1')
        : formatUserPresenceLabel(member.user?.is_online, member.user?.last_active, presenceNow);
      return { isOnline, label };
    },
    [user?.id, presenceNow],
  );

  const sortedMembers = useMemo(() => {
    const list = [...(currentGroup?.members || [])];
    return list.sort((a, b) => {
      if (a.role === 'admin' && b.role !== 'admin') return -1;
      if (a.role !== 'admin' && b.role === 'admin') return 1;

      const aOnline = getMemberPresence(a).isOnline;
      const bOnline = getMemberPresence(b).isOnline;
      if (aOnline !== bOnline) return aOnline ? -1 : 1;

      return (a.user?.display_name || '').localeCompare(b.user?.display_name || '', 'he');
    });
  }, [currentGroup?.members, getMemberPresence]);

  const currentUserId = user?.id;

  const { activeMembers, otherRows } = useMemo(() => {
    let me: ChatGroupMember | null = null;
    const admins: ChatGroupMember[] = [];
    const others: ChatGroupMember[] = [];
    for (const member of sortedMembers) {
      if (currentUserId && member.user_id === currentUserId) {
        me = member;
        continue;
      }
      if (member.role === 'admin') {
        admins.push(member);
      } else {
        others.push(member);
      }
    }
    return {
      activeMembers: me ? [me, ...admins] : admins,
      otherRows: others,
    };
  }, [sortedMembers, currentUserId]);

  const [expandedMembers, setExpandedMembers] = useState(false);
  const chevronAnim = useRef(new Animated.Value(0)).current;

  const toggleExpandedMembers = useCallback(() => {
    void HapticFeedback.selection();
    setExpandedMembers((prev) => {
      const next = !prev;
      Animated.timing(chevronAnim, {
        toValue: next ? 1 : 0,
        duration: 260,
        useNativeDriver: true,
      }).start();
      return next;
    });
  }, [chevronAnim]);

  const chevronRotate = chevronAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  // ============================================
  // Handle Actions
  // ============================================

  const handleBack = () => {
    void HapticFeedback.impactLight();
    navigation.goBack();
  };

  const renderSectionHeader = (
    title: string,
    action?: React.ReactNode,
  ) => (
    <View style={styles.sectionHeader}>
      {action}
      <Text style={styles.sectionHeaderTitle}>{title}</Text>
    </View>
  );

  // חיפוש משתמשים לפי שם (קודם: הזנת מזהה משתמש ידנית)
  const [addMembersOpen, setAddMembersOpen] = useState(false);
  const handleAddMembers = () => setAddMembersOpen(true);
  const addMemberById = async (memberId: string) => {
    if (!user?.id) return;
    const { error } = await chatGroupService.addGroupMember(groupId, memberId, user.id);
    if (error) {
      legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), error.message || i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s4'));
      return;
    }
    void HapticFeedback.success();
    void refreshCurrentGroupDetails();
  };

  const handleMemberPress = (member: ChatGroupMember) => {
    if (!isAdmin) return;

    const options: any[] = [];

    if (member.role === 'member') {
      options.push({ text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s7'), onPress: () => handlePromoteMember(member) });
    } else {
      options.push({ text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s8'), onPress: () => handleDemoteMember(member) });
    }

    if (member.user_id !== user?.id) {
      options.push({
        text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s9'),
        style: 'destructive',
        onPress: () => handleRemoveMember(member),
      });
    }

    options.push({ text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s10'), style: 'cancel' });

    legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s11'), '', options);
  };

  const handlePromoteMember = (member: ChatGroupMember) => {
    legacyAlert(
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s7'),
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s12', { v0: member.user?.display_name }),
      [
        { text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s10'), style: 'cancel' },
        {
          text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s13'),
          onPress: async () => {
            if (!user?.id) return;
            const { error } = await chatGroupService.updateGroupMemberRole(groupId, member.user_id, ChatMemberRole.ADMIN, user.id);
            if (error) {
              legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s14'));
            }
          },
        },
      ]
    );
  };

  const handleDemoteMember = (member: ChatGroupMember) => {
    legacyAlert(
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s8'),
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s15', { v0: member.user?.display_name }),
      [
        { text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s10'), style: 'cancel' },
        {
          text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s13'),
          onPress: async () => {
            if (!user?.id) return;
            const { error } = await chatGroupService.updateGroupMemberRole(groupId, member.user_id, ChatMemberRole.MEMBER, user.id);
            if (error) {
              legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s16'));
            }
          },
        },
      ]
    );
  };

  const handleRemoveMember = (member: ChatGroupMember) => {
    legacyAlert(
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s17'),
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s18', { v0: member.user?.display_name }),
      [
        { text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s10'), style: 'cancel' },
        {
          text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s19'),
          style: 'destructive',
          onPress: async () => {
            if (!user?.id) return;
            const { error } = await chatGroupService.removeGroupMember(groupId, member.user_id, user.id);
            if (error) {
              legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s20'));
            }
          },
        },
      ]
    );
  };

  const handleStarredMessages = () => {
    (navigation as any).navigate('ChatGroupStarredMessages', { groupId });
  };

  const handleToggleMute = async (value: boolean) => {
    void HapticFeedback.selection();
    const { success } = await toggleMuted(value);
    if (!success) {
      legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s21'));
      return;
    }
    await refreshCurrentGroupDetails();
  };

  const handleOpenGallery = (initialMediaId?: string) => {
    void HapticFeedback.selection();
    (navigation as any).navigate('GroupMediaGallery', {
      groupId,
      ...(initialMediaId ? { initialMediaId } : {}),
    });
  };

  const handleDeleteGroup = () => {
    legacyAlert(
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s45'),
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s46'),
      [
        { text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s10'), style: 'cancel' },
        {
          text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s47'),
          style: 'destructive',
          onPress: async () => {
            try {
              await adminService.deleteGroup(groupId);
              void HapticFeedback.success();
              navigation.dispatch(
                CommonActions.reset({
                  index: 0,
                  routes: [{ name: 'ChatGroupsList' }],
                })
              );
            } catch (error) {
              logger.error('ChatGroupInfo', 'delete group failed', error);
              legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s48'));
            }
          },
        },
      ]
    );
  };

  const handleLeaveGroup = () => {
    legacyAlert(
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s22'),
      i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s23'),
      [
        { text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s10'), style: 'cancel' },
        {
          text: i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s24'),
          style: 'destructive',
          onPress: async () => {
            try {
              const result = await leaveGroup(groupId);
              if (result.success) {
                // Reset so Back cannot return into the left group
                navigation.dispatch(
                  CommonActions.reset({
                    index: 0,
                    routes: [{ name: 'ChatGroupsList' }],
                  })
                );
              } else {
                legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), result.error || i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s25'));
              }
            } catch (error) {
              legacyAlert(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s3'), i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s26'));
            }
          },
        },
      ]
    );
  };

  // ============================================
  // Render
  // ============================================

  const renderMemberRow = (member: ChatGroupMember) => {
    const { isOnline, label } = getMemberPresence(member);
    const isMe = member.user_id === user?.id;
    const role = member.role === 'admin' ? i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.admin') : isMe ? i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.you') : null;
    return (
      <TouchableOpacity
        style={styles.memberRow}
        onPress={() => handleMemberPress(member)}
        disabled={!isAdmin && !isMe}
        activeOpacity={0.7}
      >
        {/* Role — quiet text at the row's end, no coloured badge */}
        {role ? <Text style={styles.memberRole}>{role}</Text> : null}
        <View style={styles.menuTextCol}>
          <View style={styles.memberNameRow}>
            <UserBadges userId={member.user_id} size={badgeSizeForLineHeight(20)} style={styles.memberBadges} />
            <Text style={styles.memberName} numberOfLines={1}>
              {member.user?.display_name || i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s29')}
            </Text>
          </View>
          {label ? (
            <Text style={[styles.memberStatus, isOnline && { color: DesignTokens.colors.success.main }]} numberOfLines={1}>
              {isolateNumericRuns(label)}
            </Text>
          ) : null}
        </View>
        <View style={styles.leadingIcon}>
          {/* לחיצה על התמונה — הפרופיל הציבורי (לחיצה על השורה נשארת לניהול) */}
          <TouchableOpacity
            style={styles.memberAvatarWrap}
            onPress={() => openUserProfile(member.user_id)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s30', { v0: member.user?.display_name || 'משתמש' })}
          >
            {member.user?.profile_picture ? (
              <Image source={{ uri: member.user.profile_picture }} style={styles.memberAvatar} />
            ) : (
              <View style={styles.memberAvatarPlaceholder}>
                <Text style={styles.memberAvatarText}>{member.user?.display_name?.charAt(0) || '?'}</Text>
              </View>
            )}
            {isOnline ? <View style={styles.avatarOnlineDot} /> : null}
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  if (!groupId) {
    navigation.goBack();
    return null;
  }

  if (!currentGroup) {
    return (
      <ChatScreenShell>
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <ChatSubScreenHeader title={i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s31')} onBack={handleBack} />
          <View style={styles.errorStateBody}>
            {retryingLoad ? (
              <ActivityIndicator />
            ) : (
              <ErrorState
                title={i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s32')}
                onRetry={() => {
                  setRetryingLoad(true);
                  void refreshCurrentGroupDetails().finally(() => setRetryingLoad(false));
                }}
              />
            )}
          </View>
        </SafeAreaView>
      </ChatScreenShell>
    );
  }

  const onlineCount = sortedMembers.filter((m) => getMemberPresence(m).isOnline).length;

  const groupAvatar =
    groupChatIcon(currentGroup.name, isDarkMode) ||
    (currentGroup.avatar_url ? { uri: currentGroup.avatar_url } : null);

  return (
    <ChatScreenShell>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ChatSubScreenHeader title={i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s31')} onBack={handleBack} />

        <View style={styles.rtlRoot}>
          <ScrollView
            style={styles.scrollView}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
          {/* One card for who the group is and what you do with it: photo, name, members, description —
              then the quick actions as an even segmented row under a hairline */}
          <UICard variant="soft" padding="none" style={[styles.sectionSurface, styles.heroCardWrap]}>
          <View style={styles.heroBlock}>
              {groupAvatar ? (
                <Image source={groupAvatar} style={styles.avatar} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Users size={44} color={DesignTokens.colors.text.secondary} strokeWidth={2} />
                </View>
              )}
              <Text style={styles.groupName} numberOfLines={2}>
                {chatGroupDisplayName(currentGroup.name)}
              </Text>
              <Text style={styles.groupStatus}>
                {isolateNumericRuns(
                  [
                    i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s33', { v0: sortedMembers.length }),
                    onlineCount > 0 ? i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.online', { v0: onlineCount }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                )}
              </Text>
              {currentGroup.description ? (
                <Text style={styles.aboutText}>{currentGroup.description}</Text>
              ) : null}
          </View>

          <View style={styles.quickRow}>
            <QuickAction
              icon={isMuted ? BellOff : Bell}
              label={isMuted ? i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.qaMuted') : i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.qaMute')}
              active={isMuted}
              onPress={() => {
                void HapticFeedback.selection();
                void handleToggleMute(!isMuted);
              }}
              styles={styles}
              tokens={DesignTokens}
            />
            <View style={styles.quickDivider} />
            <QuickAction
              icon={Star}
              label={i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.qaStarred')}
              onPress={() => {
                void HapticFeedback.selection();
                handleStarredMessages();
              }}
              styles={styles}
              tokens={DesignTokens}
            />
            {isAdmin ? <View style={styles.quickDivider} /> : null}
            {isAdmin ? (
              <QuickAction
                icon={UserPlus}
                label={i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.qaAdd')}
                onPress={() => {
                  void HapticFeedback.selection();
                  handleAddMembers();
                }}
                styles={styles}
                tokens={DesignTokens}
              />
            ) : null}
          </View>
          </UICard>

          {groupMediaItems.length > 0 ? (
          <View style={styles.sectionBlock}>
            {renderSectionHeader(
              i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s34'),
              groupMediaItems.length > 0 ? (
                <TouchableOpacity
                  onPress={() => handleOpenGallery()}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.sectionHeaderAction}>{i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s35')}</Text>
                </TouchableOpacity>
              ) : undefined,
            )}
            <View>
              <View>
                {groupMediaItems.length > 0 ? (
                  <View style={styles.mediaGrid}>
                    {groupMediaItems.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.mediaItem}
                        activeOpacity={0.85}
                        onPress={() => handleOpenGallery(item.id)}
                      >
                        <Image
                          source={{ uri: gallerySignedThumbs[item.id] || item.thumbnail }}
                          style={styles.mediaImage}
                        />
                        {item.type === 'video' && (
                          <View style={[styles.videoBadge, galleryVideoCornerStyle]}>
                            <Play size={11} color={PURE_WHITE} fill={PURE_WHITE} strokeWidth={2} />
                          </View>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          </View>
          ) : null}

          <View style={styles.sectionBlock}>
            {renderSectionHeader(
              i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s37'),
              undefined,
            )}
            <UICard variant="soft" padding="none" style={styles.sectionSurface}>
              {activeMembers.map((member, index) => (
                <React.Fragment key={member.id}>
                  {renderMemberRow(member)}
                  {index < activeMembers.length - 1 ? <View style={styles.separator} /> : null}
                </React.Fragment>
              ))}
              {otherRows.length > 0 ? (
                <>
                  {activeMembers.length > 0 ? <View style={styles.separator} /> : null}
                  <TouchableOpacity
                    style={styles.menuRow}
                    onPress={toggleExpandedMembers}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: expandedMembers }}
                  >
                    <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                      <ChevronDown
                        size={20}
                        color={DesignTokens.colors.text.tertiary}
                        strokeWidth={2}
                      />
                    </Animated.View>
                    <View style={styles.menuTextCol}>
                      <Text style={styles.menuTitle}>
                        {isolateNumericRuns(i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s39', { v0: otherRows.length }))}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <Collapsible open={expandedMembers}>
                    {otherRows.map((member) => (
                      <React.Fragment key={member.id}>
                        <View style={styles.separator} />
                        {renderMemberRow(member)}
                      </React.Fragment>
                    ))}
                  </Collapsible>
                </>
              ) : null}
            </UICard>
          </View>

          {/* פעולות הרסניות — כרטיס נפרד בתחתית, טקסט אדום ממורכז (לא ליד המתגים) */}
          {!isAnnouncementGroup(currentGroup?.name, groupId) ? (
            <UICard variant="soft" padding="none" style={[styles.sectionSurface, styles.dangerCard]}>
              <Pressable
                style={({ pressed }) => [styles.dangerRow, pressed && styles.rowPressed]}
                onPress={() => { void HapticFeedback.impactLight(); handleLeaveGroup(); }}
                accessibilityRole="button"
              >
                <Text style={styles.dangerText}>{i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s43')}</Text>
              </Pressable>
              {isAppAdmin ? (
                <>
                  <View style={styles.separator} />
                  <Pressable
                    style={({ pressed }) => [styles.dangerRow, pressed && styles.rowPressed]}
                    onPress={() => { void HapticFeedback.impactLight(); handleDeleteGroup(); }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.dangerText}>{i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s44')}</Text>
                  </Pressable>
                </>
              ) : null}
            </UICard>
          ) : null}
          </ScrollView>
        </View>
      </SafeAreaView>

      <AddMemberSheet
        visible={addMembersOpen}
        onClose={() => setAddMembersOpen(false)}
        existingMemberIds={currentGroup?.members?.map((m) => m.user_id) ?? []}
        onAdd={addMemberById}
      />

      {/* Cross-platform prompt modal */}
      <Modal visible={promptVisible} transparent animationType="fade" onRequestClose={() => setPromptVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.promptOverlay}>
          <View style={styles.promptContainer}>
            <Text style={styles.promptTitle}>{promptTitle}</Text>
            <TextInput
              style={styles.promptInput}
              value={promptValue}
              onChangeText={setPromptValue}
              autoFocus
              placeholderTextColor={DesignTokens.colors.text.tertiary}
            />
            <View style={styles.promptButtons}>
              <TouchableOpacity onPress={() => setPromptVisible(false)} style={styles.promptBtn}>
                <Text style={styles.promptBtnCancel}>{i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s10')}</Text>
              </TouchableOpacity>
              <UIButton
                title={i18n.t('auto.screens__ChatNew__ChatGroupInfoScreen.s13')}
                variant="primary"
                size="sm"
                haptic={false}
                onPress={() => {
                  setPromptVisible(false);
                  promptCallback?.(promptValue);
                }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ChatScreenShell>
  );
}

// ============================================
// Styles - Exact Design from Reference
// ============================================

const createStyles = (tokens: ReturnType<typeof useDesignTokens>) => StyleSheet.create({
  rtlRoot: chatRtlRoot,
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
    paddingTop: tokens.spacing.sm,
    paddingBottom: tokens.spacing['3xl'],
  },
  errorStateBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
  },
  heroCardWrap: { marginBottom: APP_LAYOUT.sectionGap - 8 },
  heroBlock: {
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 20,
    paddingHorizontal: APP_LAYOUT.cardPadding,
    gap: 4,
  },
  // Segmented actions inside the card: equal columns, hairline above and between
  quickRow: {
    flexDirection: 'row',
    direction: ROOT_DIR,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.colors.border.divider,
  },
  quickTile: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  quickDivider: {
    width: StyleSheet.hairlineWidth,
    marginVertical: 12,
    backgroundColor: tokens.colors.border.divider,
  },
  quickLabel: {
    ...settingsMetaType,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  dangerCard: { marginTop: APP_LAYOUT.sectionGap - 8 },
  dangerRow: { minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: APP_LAYOUT.cardPadding },
  dangerText: {
    ...settingsBodyType,
    fontWeight: '600',
    color: tokens.colors.danger.main,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  rowPressed: { opacity: 0.6 },
  sectionBlock: {
    marginBottom: APP_LAYOUT.cardStackGap,
  },
  sectionSurface: {
    borderRadius: UI_CARD_RADIUS,
    overflow: 'hidden',
    backgroundColor: tokens.colors.background.cardSolid,
  },
  sectionHeader: {
    flexDirection: 'row',
    direction: ROOT_DIR,
    alignItems: 'center',
    width: '100%',
    alignSelf: 'stretch',
    marginBottom: APP_LAYOUT.groupLabelToContent,
  },
  sectionHeaderTitle: {
    ...settingsHebrewText,
    ...(({ width: _width, marginBottom: _marginBottom, ...label }) => label)(settingsGroupLabelStyle),
    flex: 1,
    minWidth: 0,
    color: tokens.colors.text.secondary,
  },
  sectionHeaderAction: {
    ...settingsHebrewText,
    ...settingsCaptionType,
    color: tokens.colors.text.primary,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tokens.colors.border.divider,
    marginBottom: APP_LAYOUT.cardStackGap,
  },
  avatarPlaceholder: {
    width: 88,
    height: 88,
    borderRadius: 44,
    marginBottom: APP_LAYOUT.cardStackGap,
    backgroundColor: tokens.colors.background.tertiary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  groupName: {
    ...settingsHeroType,
    color: tokens.colors.text.primary,
    marginBottom: APP_LAYOUT.titleSubtitleGap,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
    paddingHorizontal: tokens.spacing.sm,
  },
  groupStatus: {
    ...settingsMetaType,
    color: tokens.colors.text.secondary,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
  },
  aboutText: {
    ...settingsBodyType,
    color: tokens.colors.text.secondary,
    textAlign: 'center',
    writingDirection: TEXT_DIR,
    marginTop: 8,
    maxWidth: 320,
  },
  // One row of four square thumbnails straight on the page — the photos are the content
  mediaGrid: {
    ...chatRtlRow,
    gap: 6,
  },
  mediaItem: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  mediaImage: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    backgroundColor: StaticDesignTokens.colors.overlay,
    borderRadius: tokens.borderRadius.sm,
    padding: 4,
  },
  menuRow: {
    flexDirection: 'row',
    direction: ROOT_DIR,
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: APP_LAYOUT.cardPadding,
  },
  memberRow: {
    flexDirection: 'row',
    direction: ROOT_DIR,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: APP_LAYOUT.cardPadding,
  },
  menuTextCol: {
    flex: 1,
    minWidth: 0,
  },
  leadingIcon: {
    marginLeft: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: {
    ...settingsHebrewText,
    ...settingsRowType,
    lineHeight: 20,
    color: tokens.colors.text.primary,
  },
  menuTitleDanger: {
    color: tokens.colors.danger.main,
  },
  separator: {
    height: 1,
    backgroundColor: tokens.colors.border.divider,
    marginHorizontal: APP_LAYOUT.cardPadding,
  },
  memberAvatarWrap: {
    position: 'relative',
  },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  memberAvatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: tokens.colors.background.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  memberAvatarText: {
    ...settingsMetaType,
    fontWeight: '600',
    color: tokens.colors.text.primary,
  },
  avatarOnlineDot: {
    position: 'absolute',
    bottom: -1,
    end: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: tokens.colors.success.main,
    borderWidth: 2,
    borderColor: tokens.colors.background.cardSolid,
  },
  memberNameRow: {
    flexDirection: 'row',
    direction: ROOT_DIR,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  memberBadges: {
    marginRight: 4,
  },
  memberName: {
    ...settingsHebrewText,
    ...settingsRowType,
    lineHeight: 20,
    flexShrink: 1,
    color: tokens.colors.text.primary,
  },
  memberStatus: {
    ...settingsHebrewText,
    ...settingsCaption2Type,
    color: tokens.colors.text.secondary,
    marginTop: 2,
  },
  memberRole: {
    ...settingsHebrewText,
    ...settingsCaption2Type,
    color: tokens.colors.text.tertiary,
    marginRight: 12,
  },
  promptOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: tokens.colors.background.overlay,
  },
  promptContainer: {
    width: '85%',
    maxWidth: 340,
    backgroundColor: tokens.colors.background.cardSolid,
    borderRadius: UI_CARD_RADIUS,
    padding: APP_LAYOUT.cardPadding,
    borderWidth: 0,
    direction: ROOT_DIR,
  },
  promptTitle: {
    ...settingsHebrewText,
    ...settingsRowType,
    color: tokens.colors.text.primary,
    marginBottom: APP_LAYOUT.cardTitleToBodyGap,
  },
  promptInput: {
    ...settingsHebrewText,
    ...settingsBodyType,
    backgroundColor: tokens.colors.background.input,
    borderRadius: tokens.borderRadius.full,
    paddingHorizontal: APP_LAYOUT.cardPadding,
    paddingVertical: 12,
    color: tokens.colors.text.primary,
    borderWidth: 0,
  },
  promptButtons: {
    flexDirection: 'row',
    direction: ROOT_DIR,
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: APP_LAYOUT.cardStackGap,
    marginTop: APP_LAYOUT.cardTitleToBodyGap,
  },
  promptBtn: {
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.sm + 2,
  },
  promptBtnCancel: {
    ...settingsHebrewText,
    ...settingsBodyType,
    color: tokens.colors.text.secondary,
  },
});

/** אריח פעולה מהירה: אייקון + תווית; active = מצב דלוק (למשל מושתק) בגוון רך */
function QuickAction({
  icon: Icon,
  label,
  onPress,
  active = false,
  styles,
  tokens,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  active?: boolean;
  styles: ReturnType<typeof createStyles>;
  tokens: ReturnType<typeof useDesignTokens>;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      // Plain style (no function style — it isn't applied here and the tile lost its flex:1)
      style={[styles.quickTile, pressed && { backgroundColor: tokens.colors.background.primary }]}
    >
      <Icon size={20} color={active ? tokens.colors.text.accent : tokens.colors.text.primary} strokeWidth={1.75} />
      <Text style={[styles.quickLabel, { color: active ? tokens.colors.text.accent : tokens.colors.text.secondary }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
