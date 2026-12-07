import i18n from '../../lib/i18n';
import { useTheme } from '../../context/ThemeContext';
import { SoftUI } from '../../components/ui/softUiPalette';
import React, { useState, ErrorInfo, ReactNode, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT } from '../../components/ui/appLayout';
import { APP_TYPE, appSectionTitleStyle } from '../../components/ui/appType';
import { DRAWER_MENU_BUTTON_SIZE } from '../../components/ui/DayNavBlurButton';
import BreakingNewsTab from './BreakingNewsTab';
import { NewsScreenShell } from './NewsScreenShell';
import CreateNewsSheet, { type EditableNews } from './CreateNewsSheet';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { GlassBackdrop, HAS_LIQUID_GLASS } from '../../components/ui/GlassBackdrop';

type ErrorBoundaryProps = {
  children: ReactNode;
  errorStyles: {
    container: ViewStyle;
    title: TextStyle;
    message: TextStyle;
  };
};

class ErrorBoundary extends React.Component<ErrorBoundaryProps, { hasError: boolean; error: Error | null }> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(_error: Error, _errorInfo: ErrorInfo) {}

  render() {
    if (this.state.hasError) {
      const { errorStyles } = this.props;
      return (
        <View style={errorStyles.container}>
          <Text style={errorStyles.title}>{i18n.t('auto.screens__News__index.s1')}</Text>
          <Text style={errorStyles.message}>{this.state.error?.message || i18n.t('auto.screens__News__index.s2')}</Text>
        </View>
      );
    }

    return this.props.children;
  }
}

/**
 * חדשות — רק חדשות מתפרצות. יומן כלכלי ודיווחי רווח במסכי מגירה נפרדים.
 */
export default function NewsScreen({ route }: { route?: any }) {
  const DesignTokens = useDesignTokens();
  const { isDarkMode } = useTheme();
  const navigation = useNavigation();
  const styles = React.useMemo(() => createStyles(DesignTokens), [DesignTokens]);
  const [createSheetVisible, setCreateSheetVisible] = useState(false);
  /** אדמין: כתבה בעריכה (null = יצירה חדשה) */
  const [editArticle, setEditArticle] = useState<EditableNews | null>(null);
  const { isAdmin } = useIsAdmin();
  const openArticleId =
    typeof route?.params?.articleId === 'string' ? route.params.articleId : null;

  /** תאימות לאחור: params.tab מנווט למסכי המגירה */
  useEffect(() => {
    const tab = route?.params?.tab;
    if (tab === 'calendar') {
      (navigation as any).navigate('NewsCalendar');
    } else if (tab === 'earnings') {
      (navigation as any).navigate('NewsEarnings');
    }
  }, [route?.params?.tab, navigation]);

  const handleOpenArticleConsumed = useCallback(() => {
    (navigation as any).setParams?.({ articleId: undefined });
  }, [navigation]);

  const handleOpenCreateSheet = useCallback(() => {
    void HapticFeedback.impactLight();
    // כתבה חדשה — בלי שאריות מעריכה קודמת
    setEditArticle(null);
    setCreateSheetVisible(true);
  }, []);

  const handleCloseCreateSheet = useCallback(() => {
    setCreateSheetVisible(false);
  }, []);

  /** כפתור "+" — בצד הנגדי לכפתור ההמבורגר; מוצג רק ל-admins.
   *  אותו רכיב + אותו גודל כמו כפתור התפריט, כדי שיהיה מראה זהה. */
  const adminCreateButton = isAdmin ? (
    <TouchableOpacity
      style={[styles.createBtn, HAS_LIQUID_GLASS ? { backgroundColor: 'transparent' } : null]}
      onPress={handleOpenCreateSheet}
      activeOpacity={0.88}
      accessibilityRole="button"
      accessibilityLabel={i18n.t('auto.screens__News__index.s3')}
    >
      {/* iOS: green-tinted glass, like the other brand buttons */}
      <GlassBackdrop radius={DRAWER_MENU_BUTTON_SIZE / 2} tint={`${SoftUI.brand}${isDarkMode ? '99' : 'E0'}`} />
      <Ionicons name="add" size={26} color={HAS_LIQUID_GLASS ? '#FFFFFF' : DesignTokens.colors.text.inverse} />
    </TouchableOpacity>
  ) : null;

  return (
    <>
      <NewsScreenShell title={i18n.t('auto.screens__News__index.s4')} headerRight={adminCreateButton} collapsing>
        {/* בלי השהיה וספינר — הרשימה מהקאש מיד, או השלד של כרטיסי החדשות */}
        <ErrorBoundary errorStyles={styles.errorBoundary}>
          <BreakingNewsTab
            openArticleId={openArticleId}
            onOpenArticleConsumed={handleOpenArticleConsumed}
            isAdmin={isAdmin}
            onAdminEdit={(article) => {
              setEditArticle({
                id: article.id,
                title: article.title,
                content: article.content,
                source: article.source,
                image_url: article.image_url ?? null,
              });
              setCreateSheetVisible(true);
            }}
          />
        </ErrorBoundary>
      </NewsScreenShell>

      {isAdmin ? (
        <CreateNewsSheet
          visible={createSheetVisible}
          editArticle={editArticle}
          onClose={() => {
            setEditArticle(null);
            handleCloseCreateSheet();
          }}
        />
      ) : null}
    </>
  );
}

const createStyles = (tokens: ReturnType<typeof useDesignTokens>) =>
  ({
    createBtn: {
      width: DRAWER_MENU_BUTTON_SIZE,
      height: DRAWER_MENU_BUTTON_SIZE,
      borderRadius: DRAWER_MENU_BUTTON_SIZE / 2,
      backgroundColor: tokens.colors.primary.main,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    } as ViewStyle,
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      marginTop: APP_LAYOUT.componentGap,
      ...APP_TYPE.body,
      color: tokens.colors.text.secondary,
    },
    errorBoundary: {
      container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: tokens.spacing.xl,
        backgroundColor: tokens.colors.background.screen,
      },
      title: {
        color: tokens.colors.text.primary,
        ...appSectionTitleStyle,
        textAlign: 'center',
        marginBottom: tokens.spacing.sm,
      },
      message: {
        color: tokens.colors.text.secondary,
        ...APP_TYPE.body,
        textAlign: 'center',
      },
    },
  } as const);
