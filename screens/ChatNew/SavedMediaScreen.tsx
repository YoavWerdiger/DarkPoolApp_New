import i18n from '../../lib/i18n';
// ============================================
// Saved Media Screen - Starred media from group
// ============================================

import React, { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal } from 'react-native';
import { Image } from 'expo-image';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useLockParentDrawerWhileFocused } from '../../hooks/useLockParentDrawerWhileFocused';
import { scheduleAfterNavigationTransition } from '../../hooks/afterNavigationTransition';
import { Ionicons } from '@expo/vector-icons';
import { Video, ResizeMode, type VideoHandle } from '../../lib/expoAvSafe';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { getChatMediaDisplayUri } from '../../services/chat/chatSignedMediaUrl';
import { chatMessageService } from '../../services/chat';
import { useAuth } from '../../context/AuthContext';
import { ChatScreenShell, ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { logger } from '../../utils/logger';
import { settingsRowType, settingsMetaType } from '../../components/profile/settingsType';
import { noteError } from '../../utils/silentError';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { blackAlpha, whiteAlpha } from '../../components/ui/designTokensStatic';

/** כרום מעל מדיה — טוקנים קבועים (פריט 44) */
const M = StaticDesignTokens.colors.onMedia;

interface SavedMediaItem {
  id: string;
  url: string;
  thumbnail: string;
  type: string;
  senderName: string;
  createdAt: string;
}

export default function SavedMediaScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const DesignTokens = useDesignTokens();
  const { user } = useAuth();
  useLockParentDrawerWhileFocused();
  const { groupId } = route.params as { groupId: string };

  const [savedMedia, setSavedMedia] = useState<SavedMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMedia, setSelectedMedia] = useState<{ url: string; type: string } | null>(null);
  const videoRef = useRef<VideoHandle>(null);

  const handleCloseModal = useCallback(async () => {
    if (videoRef.current) {
      try {
        await videoRef.current.stopAsync();
        await videoRef.current.unloadAsync();
      } catch (e) {
        noteError('SavedMediaScreen', e);
      }
    }
    setSelectedMedia(null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const stop = scheduleAfterNavigationTransition(navigation, () => {
      void (async () => {
        if (!user?.id) {
          setSavedMedia([]);
          setLoading(false);
          return;
        }

        setLoading(true);
        try {
          const { data, error } = await chatMessageService.getStarredMessages(user.id, groupId, {
            limit: 100,
          });

          if (cancelled) return;

          if (error || !data) {
            setSavedMedia([]);
            return;
          }

          const items: SavedMediaItem[] = data
            .map((row: any) => row.message)
            .filter(
              (msg: any) =>
                msg &&
                msg.media_url &&
                (msg.message_type === 'image' || msg.message_type === 'video')
            )
            .map((msg: any) => ({
              id: msg.id,
              url: msg.media_url,
              thumbnail: msg.media_thumbnail_url || msg.media_url,
              type: msg.message_type,
              senderName: msg.sender?.display_name || i18n.t('auto.screens__ChatNew__SavedMediaScreen.s1'),
              createdAt: msg.created_at,
            }));

          setSavedMedia(items);
        } catch (error) {
          logger.error('SavedMediaScreen', 'Failed to load starred media', error);
          if (!cancelled) setSavedMedia([]);
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    });

    return () => {
      cancelled = true;
      stop();
    };
  }, [user?.id, groupId, navigation]);

  const [signedThumbs, setSignedThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const item of savedMedia) {
        const t = await getChatMediaDisplayUri(item.thumbnail);
        next[item.id] = t || item.thumbnail;
      }
      if (!cancelled) setSignedThumbs(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [savedMedia]);

  const styles = useMemo(() => createStyles(DesignTokens), [DesignTokens]);

  const renderItem = ({ item }: { item: SavedMediaItem }) => (
    <TouchableOpacity
      style={styles.gridItem}
      onPress={async () => {
        const signed = await getChatMediaDisplayUri(item.url);
        setSelectedMedia({ url: signed || item.url, type: item.type });
      }}
    >
      <Image
        source={{ uri: signedThumbs[item.id] || item.thumbnail }}
        style={styles.thumbnail}
        contentFit="cover"
      />
      {item.type === 'video' && (
        <View style={styles.videoBadge}>
          <Ionicons name="play" size={16} color={M.text} />
        </View>
      )}
    </TouchableOpacity>
  );

  return (
    <ChatScreenShell>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ChatSubScreenHeader title={i18n.t('auto.screens__ChatNew__SavedMediaScreen.s2')} onBack={() => navigation.goBack()} />

        {loading ? (
          <View style={styles.centerContent}>
            <ActivityIndicator size="small" color={DesignTokens.colors.primary.main} />
            <Text style={styles.emptyText}>{i18n.t('auto.screens__ChatNew__SavedMediaScreen.s3')}</Text>
          </View>
        ) : savedMedia.length === 0 ? (
          <View style={styles.centerContent}>
            <Ionicons name="images-outline" size={48} color={DesignTokens.colors.text.secondary} />
            <Text style={styles.emptyTitle}>{i18n.t('auto.screens__ChatNew__SavedMediaScreen.s4')}</Text>
            <Text style={styles.emptyText}>{i18n.t('auto.screens__ChatNew__SavedMediaScreen.s5')}</Text>
          </View>
        ) : (
          <FlatList
            data={savedMedia}
            renderItem={renderItem}
            keyExtractor={(item) => item.id}
            numColumns={3}
            contentContainerStyle={styles.gridContainer}
          />
        )}

        <Modal visible={!!selectedMedia} transparent animationType="fade" onRequestClose={handleCloseModal}>
          <View style={styles.modalOverlay}>
            <TouchableOpacity style={styles.modalClose} onPress={handleCloseModal}>
              <Ionicons name="close" size={28} color={M.text} />
            </TouchableOpacity>
            {selectedMedia?.type === 'video' ? (
              <Video
                ref={videoRef}
                source={{ uri: selectedMedia.url }}
                style={styles.fullMedia}
                useNativeControls
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay
              />
            ) : selectedMedia ? (
              <Image source={{ uri: selectedMedia.url }} style={styles.fullMedia} contentFit="contain" />
            ) : null}
          </View>
        </Modal>
      </SafeAreaView>
    </ChatScreenShell>
  );
}

const createStyles = (tokens: any) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: 'transparent' },
    centerContent: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
    },
    emptyTitle: {
      ...settingsRowType,
      marginTop: 12,
      color: tokens.colors.text.primary,
    },
    emptyText: {
      ...settingsMetaType,
      marginTop: 8,
      color: tokens.colors.text.secondary,
      textAlign: 'center',
    },
    gridContainer: { padding: 4 },
    gridItem: {
      flex: 1 / 3,
      aspectRatio: 1,
      padding: 2,
      position: 'relative',
    },
    thumbnail: {
      width: '100%',
      height: '100%',
      borderRadius: 8,
      backgroundColor: whiteAlpha(0.08),
    },
    videoBadge: {
      position: 'absolute',
      bottom: 8,
      right: 8,
      backgroundColor: StaticDesignTokens.colors.onMedia.scrimMedium,
      borderRadius: 12,
      padding: 4,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: blackAlpha(0.92),
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalClose: {
      position: 'absolute',
      top: 56,
      right: 20,
      zIndex: 10,
      padding: 8,
    },
    fullMedia: {
      width: '100%',
      height: '80%',
    },
  });
