import React, { ReactNode, createContext, useCallback, useContext } from 'react';
import { View } from 'react-native';
import { SafeAreaView as RNSafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ScreenChrome } from '../../components/ui/ScreenChrome';
import { MainDrawerScreenHeader } from '../../components/ui/MainDrawerScreenHeader';
import { ChatSubScreenHeader } from '../../components/chat/ChatScreenShell';
import { dispatchOpenMainDrawer, type DrawerParentNavigation } from '../../navigation/mainDrawerNav';
import { triggerDrawerMenuHaptic } from '../../utils/hapticFeedback';
import { useMainTabsHeight } from '../../hooks/useMainTabsHeight';
import { useTabBarScrollInset } from '../../navigation/tabBarInset';
import { useCollapsingPage } from '../../components/ui/CollapsingTitleBar';

/** The page's collapsing large title — the list inside puts `header` first and feeds `onScroll` */
type CollapseCtx = { header: ReactNode; onScroll: (e: any) => void } | null;
const NewsCollapseContext = createContext<CollapseCtx>(null);
export const useNewsCollapse = () => useContext(NewsCollapseContext);

type Props = {
  title: string;
  children: ReactNode;
  /** כפתור בצד ימין בכותרת (למשל מחיקה במסך כתבות שמורות) */
  headerRight?: ReactNode;
  /** מסך משני (למשל כתבות שמורות) — כפתור חזרה וכותרת כמו בשאר המסכים המשניים, במקום כפתור התפריט */
  onBack?: () => void;
  /** Large title that scrolls away + a bar that fills in (community pattern). The list must use useNewsCollapse */
  collapsing?: boolean;
};

/**
 * מעטפת אחידה למסכי חדשות / יומן / דיווחים — מרווח תחתון אחד (בלי כפל עם תוכן פנימי).
 */
export function NewsScreenShell({ title, children, headerRight, onBack, collapsing = false }: Props) {
  const navigation = useNavigation();
  const mainTabsHeight = useMainTabsHeight();
  const iosUnderBar = useTabBarScrollInset() > 0;

  const openMainDrawer = useCallback(() => {
    void triggerDrawerMenuHaptic();
    try {
      dispatchOpenMainDrawer(navigation as unknown as DrawerParentNavigation);
    } catch {
      /* noop */
    }
  }, [navigation]);

  const collapse = useCollapsingPage(title, { actions: headerRight });

  if (collapsing && !onBack) {
    return (
      <ScreenChrome>
        <NewsCollapseContext.Provider value={{ header: collapse.header, onScroll: collapse.onScroll }}>
          <RNSafeAreaView style={{ flex: 1 }} edges={[]}>
            <View style={{ flex: 1, minHeight: 0, marginBottom: iosUnderBar ? 0 : Math.max(0, mainTabsHeight - 12) }}>
              {children}
            </View>
          </RNSafeAreaView>
          {collapse.bar}
        </NewsCollapseContext.Provider>
      </ScreenChrome>
    );
  }

  return (
    <ScreenChrome>
      <RNSafeAreaView style={{ flex: 1 }} edges={['top']}>
        {onBack ? (
          <ChatSubScreenHeader title={title} onBack={onBack} rightSlot={headerRight} />
        ) : (
          <MainDrawerScreenHeader title={title} onMenuPress={openMainDrawer} rightAccessory={headerRight} />
        )}
        <View
          style={{
            flex: 1,
            minHeight: 0,
            // iOS tab page: runs under the glass bar (the list pads its end); otherwise stops above it
            marginBottom: iosUnderBar ? 0 : Math.max(0, mainTabsHeight - 12),
          }}
        >
          {children}
        </View>
      </RNSafeAreaView>
    </ScreenChrome>
  );
}
