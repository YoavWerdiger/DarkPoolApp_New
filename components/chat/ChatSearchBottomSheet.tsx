import { AppSearchField } from '../ui/AppSearchField';
import { UI_DIR, dirIcon } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useBottomSheetClose } from '../ui/BottomSheet/BottomSheet';
import { useDesignTokens } from '../ui/DesignTokens';
import { DayNavBlurButton, DAY_NAV_BUTTON_SIZE } from '../ui/DayNavBlurButton';
import {
  ChatBottomSheet,
  ChatSheetEmptyState,
  ChatSheetLoading,
  useChatSheetStyles,
} from './ChatBottomSheet';
import { searchMessagesInGroup } from '../../services/chat/chatSearchService';
import { ChatMessage } from '../../types/chat.types';
import { getChatMessagePreview } from '../../utils/chatMessagePreview';
import { format, isToday, isYesterday } from 'date-fns';
import { he } from 'date-fns/locale';
import { APP_TYPE, appPhysicalRightText, appSectionTitleStyle } from '../ui/appType';
import type { TextInputInstance } from 'react-native';

interface ChatSearchBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  groupId: string;
  onMessagePress: (messageId: string) => void;
}


export default function ChatSearchBottomSheet({
  visible,
  onClose,
  groupId,
  onMessagePress,
}: ChatSearchBottomSheetProps) {
  const tokens = useDesignTokens();
  const sheet = useChatSheetStyles();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const animatedClose = useBottomSheetClose();
  const handleHeaderClose = useCallback(() => {
    (animatedClose ?? onClose)();
  }, [animatedClose, onClose]);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const searchInputRef = useRef<TextInputInstance>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleSearch = useCallback(async () => {
    if (!searchTerm.trim()) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }

    setIsSearching(true);
    setHasSearched(true);

    try {
      const { data, error } = await searchMessagesInGroup(groupId, searchTerm.trim(), 50);
      if (!isMountedRef.current) return;

      if (error) {
        setSearchResults([]);
      } else {
        setSearchResults(data || []);
      }
    } catch {
      if (!isMountedRef.current) return;
      setSearchResults([]);
    } finally {
      if (isMountedRef.current) setIsSearching(false);
    }
  }, [groupId, searchTerm]);

  const handleClear = () => {
    setSearchTerm('');
    setSearchResults([]);
    setHasSearched(false);
    searchInputRef.current?.focus();
  };

  const sanitizeSearchInput = (text: string) =>
    text
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[\u202A-\u202E]/g, '');

  useEffect(() => {
    if (visible) {
      const timer = setTimeout(() => {
        try {
          searchInputRef.current?.focus();
        } catch {
          /* non-critical */
        }
      }, 450);
      return () => clearTimeout(timer);
    }
    setSearchTerm('');
    setSearchResults([]);
    setHasSearched(false);
  }, [visible]);

  const formatMessageDate = (date: Date): string => {
    if (isToday(date)) return format(date, 'HH:mm');
    if (isYesterday(date)) return i18n.t('auto.components__chat__ChatSearchBottomSheet.s1');
    return format(date, i18n.t('auto.components__chat__ChatSearchBottomSheet.s2'), { locale: he });
  };

  const highlightText = (text: string, term: string): React.ReactNode => {
    if (!term.trim() || !text) return text;

    try {
      const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const parts = text.split(new RegExp(`(${escapedTerm})`, 'gi'));

      return (
        <Text>
          {parts.map((part, index) => {
            const uniqueKey = `${part}-${index}-${text.length}`;
            if (part.toLowerCase() === term.toLowerCase()) {
              return (
                <Text key={uniqueKey} style={sheet.resultHighlight}>
                  {part}
                </Text>
              );
            }
            return <Text key={uniqueKey}>{part}</Text>;
          })}
        </Text>
      );
    } catch {
      return text;
    }
  };

  const renderSearchResult = ({ item }: { item: ChatMessage }) => {
    const messageDate = new Date(item.created_at);
    const senderName = (item.sender as { display_name?: string })?.display_name || i18n.t('auto.components__chat__ChatSearchBottomSheet.s3');

    return (
      <Pressable
        style={({ pressed }) => [styles.resultItem, pressed && { opacity: 0.75 }]}
        onPress={() => {
          onMessagePress(item.id);
          onClose();
        }}
      >
        <View style={sheet.resultHeader}>
          <Text style={sheet.resultSender}>{senderName}</Text>
          <Text style={sheet.resultDate}>{formatMessageDate(messageDate)}</Text>
        </View>
        <Text style={sheet.resultBody} numberOfLines={2}>
          {item.message_type && item.message_type !== 'text'
            ? getChatMessagePreview(item.message_type, item.content)
            : highlightText(item.content || '', searchTerm)}
        </Text>
      </Pressable>
    );
  };


  const resultsBody = useMemo(() => {
    if (isSearching) {
      return <ChatSheetLoading label={i18n.t('auto.components__chat__ChatSearchBottomSheet.s4')} />;
    }
    if (hasSearched) {
      if (searchResults.length > 0) {
        return (
          <FlatList
            data={searchResults}
            renderItem={renderSearchResult}
            keyExtractor={(item) => item.id}
            style={styles.resultsList}
            contentContainerStyle={styles.resultsListContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          />
        );
      }
      return (
        <ChatSheetEmptyState
          icon="search-outline"
          title={i18n.t('auto.components__chat__ChatSearchBottomSheet.s5')}
          subtitle={i18n.t('auto.components__chat__ChatSearchBottomSheet.s6')}
        />
      );
    }
    return (
      <ChatSheetEmptyState
        icon="search-outline"
        title={i18n.t('auto.components__chat__ChatSearchBottomSheet.s7')}
        subtitle={i18n.t('auto.components__chat__ChatSearchBottomSheet.s8')}
      />
    );
  }, [hasSearched, isSearching, searchResults, searchTerm, sheet, styles]);

  return (
    <ChatBottomSheet visible={visible} onClose={onClose} snapPoints={[0.92]} showBrandWatermark={false}>
      <View style={styles.container}>
        <View style={styles.header}>
          <DayNavBlurButton
            onPress={handleHeaderClose}
            size={DAY_NAV_BUTTON_SIZE}
            glassIntensity="subtle"
            accessibilityLabel={i18n.t('auto.components__chat__ChatSearchBottomSheet.s9')}
          >
            <Ionicons name={dirIcon('chevron-forward')} size={22} color={tokens.colors.text.primary} />
          </DayNavBlurButton>

          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: tokens.colors.text.primary }]}>{i18n.t('auto.components__chat__ChatSearchBottomSheet.s10')}</Text>
          </View>

          <View style={styles.headerSideSpacer} />
        </View>

        <AppSearchField
          ref={searchInputRef}
          style={styles.searchShell}
          value={searchTerm}
          onChangeText={(text) => setSearchTerm(sanitizeSearchInput(text))}
          onClear={handleClear}
          onSubmitEditing={() => void handleSearch()}
          loading={isSearching}
          placeholder={i18n.t('auto.components__chat__ChatSearchBottomSheet.s11')}
          textContentType="none"
        />

        <View style={styles.resultsWrap}>{resultsBody}</View>
      </View>
    </ChatBottomSheet>
  );
}

const createStyles = (tokens: ReturnType<typeof useDesignTokens>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      minHeight: 280,
      paddingHorizontal: tokens.spacing.md,
      direction: UI_DIR,
      backgroundColor: 'transparent',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 12,
      gap: 10,
    },
    headerCenter: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerSideSpacer: {
      width: DAY_NAV_BUTTON_SIZE,
      height: DAY_NAV_BUTTON_SIZE,
    },
    headerTitle: {
      ...appSectionTitleStyle,
      textAlign: 'center',
      width: '100%',
    },
    headerSubtitle: {
      ...appPhysicalRightText,
      marginTop: 4,
      fontSize: APP_TYPE.sectionSubtitle.fontSize,
      fontWeight: '500',
      lineHeight: APP_TYPE.sectionSubtitle.lineHeight,
      textAlign: 'center',
      width: '100%',
    },
    searchShell: {
      marginTop: 14,
      marginBottom: 12,
    },
    resultsWrap: {
      flex: 1,
      minHeight: 0,
    },
    resultsList: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    resultsListContent: {
      flexGrow: 1,
      paddingBottom: 12,
    },
    resultItem: {
      paddingVertical: 14,
      paddingHorizontal: 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: tokens.colors.border.divider,
    },
  });
