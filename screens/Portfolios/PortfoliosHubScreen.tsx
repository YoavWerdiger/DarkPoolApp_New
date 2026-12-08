import i18n from '../../lib/i18n';
import { JournalSkeleton } from './components/JournalSkeleton';
import {
  getJournalPortfolioList,
  loadJournalPortfolioList,
  saveJournalPortfolioList,
} from '../../services/portfolios/journalSnapshotCache';
import { PortfolioSwitcherSkeleton } from './components/PortfolioSwitcher';
import { ChatSessionBackdrop } from '../../components/chat/ChatSessionBackdrop';
import { JOURNAL_HEADER_SECTION_STYLE } from './PortfolioDetailScreen';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarInset, useTabBarContainerInset } from '../../navigation/tabBarInset';
import { useNavigation, useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { ScreenChrome } from '../../components/ui/ScreenChrome';
import { MainDrawerScreenHeader } from '../../components/ui/MainDrawerScreenHeader';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { DRAWER_MENU_BUTTON_SIZE, DayNavBlurButton } from '../../components/ui/DayNavBlurButton';
import PortfoliosTab from './PortfoliosTab';
import PortfolioDetailScreen from './PortfolioDetailScreen';
import { listPortfolios } from '../../services/portfolios/portfolioService';
import type { Portfolio } from './portfolioTypes';
import { dispatchOpenMainDrawer, type DrawerParentNavigation } from '../../navigation/mainDrawerNav';
import { HapticFeedback, triggerDrawerMenuHaptic } from '../../utils/hapticFeedback';
import type { PortfoliosStackParamList } from '../../navigation/PortfoliosStack';
import { journalRtlRoot } from '../Journal/journalLayout';
import { silent } from '../../utils/silentError';

type Nav = NativeStackNavigationProp<PortfoliosStackParamList, 'PortfoliosHub'>;
type Route = RouteProp<PortfoliosStackParamList, 'PortfoliosHub'>;

const LAST_PORTFOLIO_KEY = 'journal:lastPortfolioId';

/**
 * יומן מסחר — מציג ישירות תיק אחד; שם התיק בכותרת עם שברון פותח דרופדאון למעבר בין תיקים.
 * בלי תיקים: מסך ריק עם יצירת תיק (PortfoliosTab).
 */
export default function PortfoliosHubScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const tokens = useDesignTokens();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const tabBarContainerInset = useTabBarContainerInset();
  // כניסה אופטימיסטית: רשימת התיקים והתיק האחרון מהזיכרון (סינכרוני) / מהדיסק — בלי שלב שלד
  const cachedList = getJournalPortfolioList();
  const [portfolios, setPortfolios] = useState<Portfolio[] | null>(cachedList?.portfolios ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(cachedList?.selectedId ?? null);

  useEffect(() => {
    if (cachedList) return;
    let alive = true;
    void loadJournalPortfolioList().then((v) => {
      if (!alive || !v) return;
      setPortfolios((cur) => cur ?? v.portfolios);
      setSelectedId((cur) => cur ?? v.selectedId);
    });
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectPortfolio = useCallback((portfolioId: string) => {
    setSelectedId(portfolioId);
    AsyncStorage.setItem(LAST_PORTFOLIO_KEY, portfolioId).catch(silent('PortfoliosHubScreen'));
    const cur = getJournalPortfolioList();
    if (cur) saveJournalPortfolioList(cur.portfolios, portfolioId);
  }, []);

  const loadPortfolios = useCallback(async () => {
    try {
      const [list, saved] = await Promise.all([
        listPortfolios(),
        AsyncStorage.getItem(LAST_PORTFOLIO_KEY).catch(() => null),
      ]);
      setPortfolios(list);
      const valid = (id: string | null) => !!id && list.some((p) => p.id === id);
      setSelectedId((current) => {
        const next = valid(current) ? current : valid(saved) ? saved : list[0]?.id ?? null;
        saveJournalPortfolioList(list, next);
        return next;
      });
    } catch (e) {
      console.error('load portfolios:', e);
      setPortfolios([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadPortfolios();
    }, [loadPortfolios])
  );

  // חזרה מיצירת תיק — בוחרים את התיק החדש
  const requestedId = route.params?.selectPortfolioId;
  useEffect(() => {
    if (!requestedId) return;
    selectPortfolio(requestedId);
    navigation.setParams({ selectPortfolioId: undefined });
  }, [requestedId, selectPortfolio, navigation]);

  const openMainDrawer = useCallback(() => {
    void triggerDrawerMenuHaptic();
    try {
      dispatchOpenMainDrawer(navigation as unknown as DrawerParentNavigation);
    } catch {
      /* noop */
    }
  }, [navigation]);

  const handleCreate = useCallback(() => {
    void HapticFeedback.medium();
    navigation.navigate('CreatePortfolio');
  }, [navigation]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        safeArea: { ...journalRtlRoot, backgroundColor: 'transparent' },
        loadingRoot: { ...journalRtlRoot, backgroundColor: 'transparent' },
        // התוכן נחתך מעל ה-safe area התחתון ולא נגלל מתחתיו
        content: { flex: 1, minHeight: 0, backgroundColor: 'transparent', marginBottom: tabBarInset ? tabBarContainerInset : insets.bottom, overflow: 'hidden' },
        createBtn: {
          width: DRAWER_MENU_BUTTON_SIZE,
          height: DRAWER_MENU_BUTTON_SIZE,
          borderRadius: DRAWER_MENU_BUTTON_SIZE / 2,
          backgroundColor: tokens.colors.primary.main,
          alignItems: 'center',
          justifyContent: 'center',
        },
      }),
    [tokens, insets.bottom, tabBarInset, tabBarContainerInset]
  );

  if (portfolios === null) {
    // אותו שלד כמו טעינת PortfolioDetailScreen (רקע, כותרת עם שם התיק, טאבים) — המעבר אליו לא מזיז כלום
    return (
      <View style={styles.loadingRoot}>
        <ChatSessionBackdrop />
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          <MainDrawerScreenHeader
            title={i18n.t('auto.screens__Portfolios__PortfolioDetailScreen.s4')}
            onMenuPress={openMainDrawer}
            inRtlTree
            sectionContainerStyle={JOURNAL_HEADER_SECTION_STYLE}
            section={<View style={{ direction: 'ltr', minHeight: 40, justifyContent: 'center', alignItems: 'flex-end' }}><PortfolioSwitcherSkeleton compact /></View>}
          />
          <JournalSkeleton />
        </SafeAreaView>
      </View>
    );
  }

  if (portfolios.length > 0 && selectedId) {
    return (
      <PortfolioDetailScreen
        // מעבר תיק = מסך חדש: בלי מיקום גלילה / מצב מהתיק הקודם (ריג'קט: התצוגה זזה הצידה)
        key={selectedId}
        embedded={{
          portfolioId: selectedId,
          portfolios,
          onSelect: selectPortfolio,
          onCreate: handleCreate,
          onMenuPress: openMainDrawer,
          onMissing: loadPortfolios,
        }}
      />
    );
  }

  return (
    <ScreenChrome>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <MainDrawerScreenHeader
          title={i18n.t('auto.screens__Portfolios__PortfoliosHubScreen.s1')}
          onMenuPress={openMainDrawer}
          inRtlTree
          rightAccessory={
            // the shared green + (same as Tweets / News / the journal)
            <DayNavBlurButton
              onPress={handleCreate}
              size={DRAWER_MENU_BUTTON_SIZE}
              style={{ backgroundColor: tokens.colors.primary.main }}
              accessibilityLabel={i18n.t('auto.screens__Portfolios__PortfoliosHubScreen.s2')}
            >
              <Ionicons name="add" size={26} color="#FFFFFF" />
            </DayNavBlurButton>
          }
        />

        <View style={styles.content}>
          <PortfoliosTab />
        </View>
      </SafeAreaView>
    </ScreenChrome>
  );
}
