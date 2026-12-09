import { AppSearchField } from '../../components/ui/AppSearchField';
import { useNewsCollapse } from './NewsScreenShell';
import { GlassBackdrop, glassBg, HAS_LIQUID_GLASS, useGlassPink } from '../../components/ui/GlassBackdrop';
import { useDesignTokens } from '../../components/ui/DesignTokens';
import { ROOT_DIR } from '../../lib/i18n/direction';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
import { legacyAlert } from '../../utils/appDialog';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, Pressable, TouchableOpacity, Image as RNImage, ScrollView, Dimensions, Platform } from 'react-native';
import { Image } from 'expo-image';
import { RefreshControl } from '../../components/ui/AppRefreshControl';
import { Ionicons } from '@expo/vector-icons';
import { DayNavBlurButton, headerExitButtonFill } from '../../components/ui/DayNavBlurButton';
// import { useDesignTokens } from '../../components/ui/DesignTokens';
import { SkeletonBox, SkeletonLine } from '../../components/ui/SkeletonLoader';
import BottomSheet, {
  useBottomSheetClose,
  BOTTOM_SHEET_EDGE_HANDLE_HEIGHT,
  SHEET_MOTION_MS,
  SHEET_OPEN_MS,
} from '../../components/ui/BottomSheet/BottomSheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import {
  newsService,
  NewsArticle,
  formatNewsDate,
  getNewsCategoryColor,
} from '../../services/newsService';
import { LikedArticlesService } from '../../services/likedArticlesService';
import { queryClient } from '../../lib/queryClient';
import { appQueryKeys } from '../../lib/appQueryKeys';
import UICard from '../../components/ui/UICard';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import { APP_TYPE, appSheetButtonLabelStyle } from '../../components/ui/appType';
import ShareDestinationSheet from '../../components/share/ShareDestinationSheet';
import { cleanNewsImage } from '../../services/newsService';
import { buildNewsAttachment } from '../../types/shareableEntity';

const BREAKING_NEWS_QUERY_KEY = appQueryKeys.newsList('breaking');
/** כמות כתבות שנשמרת ל-cache/דיסק (עמוד ראשון) */
const BREAKING_NEWS_CACHE_LIMIT = 50;
import { useNavigation } from '@react-navigation/native';
import { useMainTabsHeight } from '../../hooks/useMainTabsHeight';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { RefreshRing, useRefreshRing } from '../../components/ui/RefreshRing';
import { EmptyState } from '../../components/ui/EmptyState';
import { FlashList } from '@shopify/flash-list';
import { silent } from '../../utils/silentError';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { PURE_BLACK, LIKE_PINK, likePinkAlpha, LIKE_PINK_LIGHT } from '../../components/ui/designTokensStatic';
// Fear & Greed מוצג בטאב "עיקרי מדדים" בלבד

const NEWS_DETAIL_IMAGE_HEIGHT = 240;
const NEWS_DETAIL_MAX_SNAP = 0.68;
const NEWS_DETAIL_BODY_MAX_LINES = 6;
const NEWS_DETAIL_BODY_LINE_PX = APP_TYPE.body.lineHeight;
const NEWS_DETAIL_BODY_MAX_PX = NEWS_DETAIL_BODY_MAX_LINES * NEWS_DETAIL_BODY_LINE_PX;
const SCREEN_HEIGHT = Dimensions.get('window').height;
const SCREEN_WIDTH = Dimensions.get('window').width;

/** שורת מטא קצרה (מקור/תאריך) — בתוך row-reverse */
const newsDetailMetaText = {
  writingDirection: TEXT_DIR,
  textAlign: 'left' as const,
};

/** כותרת וגוף — כמו כרטיס החדשות ברשימה */
const newsDetailParagraphText = {
  writingDirection: TEXT_DIR,
  textAlign: 'right' as const,
};

/** כפתורי פעולה */
const newsDetailRtlText = {
  writingDirection: TEXT_DIR,
  textAlign: 'left' as const,
};

interface NewsCardProps {
  article: NewsArticle;
  onPress: (article: NewsArticle) => void;
  onLike: (article: NewsArticle) => void;
  onShare?: (article: NewsArticle) => void;
  isLiked: boolean;
  /** אדמין: לחיצה ארוכה — עריכה / מחיקה */
  onLongPress?: (article: NewsArticle) => void;
}

interface ShareModalProps {
  article: NewsArticle | null;
  onClose: () => void;
  visible: boolean;
}

/** Multiverse — שיתוף חדשה לציוץ / chat_messages (entity), לא legacy messages */
const ShareModal: React.FC<ShareModalProps> = ({ article, onClose, visible }) => {
  const attachment = React.useMemo(
    () => (article ? buildNewsAttachment(article) : null),
    [article]
  );
  return (
    <ShareDestinationSheet
      visible={visible && !!attachment}
      attachment={attachment}
      onClose={onClose}
    />
  );
};

// מודל מפורט לחדשות
interface NewsDetailModalProps {
  visible: boolean;
  article: NewsArticle | null;
  isLiked: boolean;
  onClose: () => void;
  onLike: (article: NewsArticle) => void;
  onShare: (article: NewsArticle) => void;
  currentIndex?: number;
  totalArticles?: number;
  onNext?: () => void;
  onPrevious?: () => void;
}

/**
 * כפתור סגירה בצבע ה-CTA של ערכת הנושא (לא זכוכית), עם אנימציית הסגירה של ה-BottomSheet.
 * על תמונה — צף בפינה; בלי תמונה (`inline`) — בשורה משלו מעל הכותרת, לא לצידה.
 */
const SHEET_CLOSE_SIZE = 36;
const SheetCloseButton: React.FC<{
  fallback: () => void;
  inline?: boolean;
}> = ({ fallback, inline = false }) => {
  const tokens = useDesignTokens();
  const animatedClose = useBottomSheetClose();
  const handleClose = useCallback(() => {
    if (animatedClose) animatedClose();
    else fallback();
  }, [animatedClose, fallback]);

  return (
    <View
      style={
        inline
          ? {
              direction: 'ltr',
              flexDirection: 'row',
              justifyContent: 'flex-end',
              paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
              paddingTop: 8,
            }
          : { position: 'absolute', top: 14, right: 14, zIndex: 100 }
      }
    >
      <DayNavBlurButton
        onPress={handleClose}
        size={SHEET_CLOSE_SIZE}
        glass={false}
        // the theme's glass, like every other close / back button (it was the CTA colour → a foreign tint)
        style={{ backgroundColor: headerExitButtonFill(tokens.colors.background.cardSolid) }}
        accessibilityLabel={i18n.t('auto.screens__News__BreakingNewsTab.s1')}
      >
        <Ionicons name="chevron-down" size={20} color={tokens.colors.text.primary} />
      </DayNavBlurButton>
    </View>
  );
};

const NewsDetailModal: React.FC<NewsDetailModalProps> = ({ 
  visible, 
  article, 
  isLiked, 
  onClose, 
  onLike, 
  onShare,
  currentIndex,
  totalArticles,
  onNext,
  onPrevious
}) => {
  const DesignTokens = useDesignTokens();
  const pinkGlass = useGlassPink();
  const detailPad = APP_LAYOUT.screenPaddingHorizontal;
  const insets = useSafeAreaInsets();
  const [likeCount, setLikeCount] = useState<number>(0);
  // שיט השיתוף נפתח מעל השיט הזה — לא אחרי סגירה (שני מודלים ברצף ב-iOS מקפיאים/מקריסים)
  const [shareOpen, setShareOpen] = useState(false);
  const shareAttachment = React.useMemo(() => (article ? buildNewsAttachment(article) : null), [article]);
  useEffect(() => {
    if (!visible) setShareOpen(false);
  }, [visible]);
  
  // טעינת מספר המועדפים - לפני return null
  useEffect(() => {
    if (visible && article?.id) {
      const articleId = article.id;
      // אחרי העלייה — re-render באמצע האנימציה גורם לגמגום
      const timer = setTimeout(() => {
        LikedArticlesService.getArticleLikeCount(articleId).then(count => {
          setLikeCount(count);
        }).catch(silent('BreakingNewsTab'));
      }, SHEET_OPEN_MS);
      return () => clearTimeout(timer);
    } else {
      setLikeCount(0);
    }
  }, [visible, article?.id]);

  const [titleBlockH, setTitleBlockH] = useState<number | null>(null);
  const [bodyNaturalH, setBodyNaturalH] = useState<number | null>(null);

  const sheetBottomPad = useMemo(
    () => Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 4),
    [insets.bottom],
  );

  useEffect(() => {
    if (!visible) {
      setTitleBlockH(null);
      setBodyNaturalH(null);
    }
  }, [visible, article?.id]);

  const bodyText = article?.content || article?.summary || '';
  const titleText = article?.label || article?.title || '';

  const estimatedTitleH = useMemo(() => {
    const lines = Math.min(3, Math.max(1, Math.ceil(titleText.length / 34)));
    return lines * 28 + 10;
  }, [titleText]);

  const estimatedBodyVisibleH = useMemo(() => {
    const lines = Math.max(1, Math.ceil(bodyText.length / 36));
    return Math.min(lines * NEWS_DETAIL_BODY_LINE_PX, NEWS_DETAIL_BODY_MAX_PX);
  }, [bodyText]);

  const titleTextStyle = {
    ...APP_TYPE.sectionTitle,
    color: DesignTokens.colors.text.primary,
    marginBottom: APP_LAYOUT.stackGapSmall,
    alignSelf: 'stretch' as const,
    ...newsDetailParagraphText,
  };
  const bodyTextStyle = {
    ...APP_TYPE.body,
    color: DesignTokens.colors.text.primary,
    alignSelf: 'stretch' as const,
    ...newsDetailParagraphText,
  };

  // גובה השיט ננעל בזמן העלייה — פותחים רק אחרי מדידה אמיתית, אחרת יש קפיצה בנחיתה
  const measured = titleBlockH != null && bodyNaturalH != null;

  const titleH = titleBlockH ?? estimatedTitleH;
  const bodyVisibleH =
    bodyNaturalH != null
      ? Math.min(bodyNaturalH, NEWS_DETAIL_BODY_MAX_PX)
      : estimatedBodyVisibleH;
  const bodyNeedsScroll = (bodyNaturalH ?? estimatedBodyVisibleH) > NEWS_DETAIL_BODY_MAX_PX + 4;

  const shellContentH = useMemo(() => {
    const topPad = article?.image_url ? 16 : 8;
    const metaH = 32;
    const actionsH = 52;
    return topPad + titleH + metaH + bodyVisibleH + 20 + actionsH;
  }, [article?.image_url, titleH, bodyVisibleH]);

  // QA 12.1: התמונה ביחס המקורי — רוחב מלא, גובה לפי היחס (160 עד חצי מסך), לא פס קבוע של 240 שחותך
  const [imageRatio, setImageRatio] = useState<number | null>(null);
  useEffect(() => {
    setImageRatio(null);
    const uri = article?.image_url;
    if (!uri) return;
    let alive = true;
    RNImage.getSize(
      uri,
      (w, h) => {
        if (alive && w > 0 && h > 0) setImageRatio(w / h);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [article?.image_url]);
  const chromeH = BOTTOM_SHEET_EDGE_HANDLE_HEIGHT;
  // הטקסט קודם: התמונה מקבלת רק את מה שנשאר מגובה השיט המקסימלי אחרי הכותרת, הגוף והכפתורים —
  // תמונה לאורך (סטורי/צילום מסך) נחתכת (cover) במקום לדחוף את הטקסט מתחת לקצה המסך
  const imageBudget = Math.max(
    140,
    Math.floor(NEWS_DETAIL_MAX_SNAP * SCREEN_HEIGHT - shellContentH - chromeH - sheetBottomPad),
  );
  const naturalImageH = imageRatio ? Math.max(160, Dimensions.get('window').width / imageRatio) : NEWS_DETAIL_IMAGE_HEIGHT;
  const imageH = article?.image_url
    ? Math.round(Math.min(SCREEN_HEIGHT * 0.5, naturalImageH, imageBudget))
    : 0;

  const dynamicSnapPoints = useMemo(() => {
    const totalPx = imageH + shellContentH + chromeH + sheetBottomPad;
    const snap = Math.min(NEWS_DETAIL_MAX_SNAP, totalPx / SCREEN_HEIGHT);
    return [Math.max(0.16, snap)];
  }, [imageH, shellContentH, chromeH, sheetBottomPad]);

  if (!article) return null;

  const articleBody = (
    <View
      style={{
        width: '100%',
        alignSelf: 'stretch',
        paddingHorizontal: detailPad,
        paddingTop: article.image_url ? 16 : 8,
      }}
    >
      <Text
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0) setTitleBlockH((prev) => (prev === h ? prev : h));
        }}
        // בלי תמונה כפתור הסגירה (14 + 36) יושב בפינה הימנית — הכותרת לא נכנסת מתחתיו
        style={[titleTextStyle, !article.image_url && { paddingRight: Math.max(0, 14 + SHEET_CLOSE_SIZE + 8 - detailPad) }]}
      >
        {titleText}
      </Text>

      <View
        style={{
          flexDirection: 'row-reverse',
          alignItems: 'center',
          alignSelf: 'stretch',
          width: '100%',
          marginBottom: APP_LAYOUT.cardTitleToBodyGap,
        }}
      >
        <Text
          style={{
            ...APP_TYPE.caption,
            color: DesignTokens.colors.text.secondary,
            ...newsDetailMetaText,
          }}
          numberOfLines={1}
        >
          {article.source || i18n.t('auto.screens__News__BreakingNewsTab.s2')}
        </Text>
        <Text
          style={{
            ...APP_TYPE.caption,
            color: DesignTokens.colors.text.tertiary,
            marginHorizontal: 6,
          }}
        >
          ·
        </Text>
        <Text
          style={{
            ...APP_TYPE.caption,
            color: DesignTokens.colors.text.secondary,
            ...newsDetailMetaText,
          }}
          numberOfLines={1}
        >
          {formatNewsDate(article.published_at)}
        </Text>
      </View>

      {bodyNeedsScroll ? (
        <ScrollView
          style={{ maxHeight: NEWS_DETAIL_BODY_MAX_PX, marginBottom: 20 }}
          showsVerticalScrollIndicator
          nestedScrollEnabled
        >
          <Text
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              if (h > 0) setBodyNaturalH((prev) => (prev === h ? prev : h));
            }}
            style={bodyTextStyle}
          >
            {bodyText}
          </Text>
        </ScrollView>
      ) : (
        <Text
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 0) setBodyNaturalH((prev) => (prev === h ? prev : h));
          }}
          style={{ ...bodyTextStyle, marginBottom: 20 }}
        >
          {bodyText}
        </Text>
      )}

      <View
        style={{
          flexDirection: 'row-reverse',
          gap: 12,
          alignSelf: 'stretch',
          width: '100%',
        }}
      >
        <TouchableOpacity
          style={{
            flex: 1,
            // שם הכפתור ואחריו האייקון (משמאל בעברית) — כמו UIButton; row-reverse + אייקון אחרון
            flexDirection: 'row-reverse',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderRadius: 24,
            // liked = pink-tinted glass
            backgroundColor: isLiked ? (HAS_LIQUID_GLASS ? 'transparent' : likePinkAlpha(0.22)) : glassBg(DesignTokens.colors.background.primary),
            overflow: 'hidden',
            borderWidth: 0,
          }}
          onPress={() => {
            if (!article?.id) return;
            onLike(article);
            LikedArticlesService.getArticleLikeCount(article.id)
              .then((count) => setLikeCount(count))
              .catch(silent('BreakingNewsTab'));
          }}
          activeOpacity={0.7}
        >
          <GlassBackdrop interactive radius={24} tint={isLiked ? pinkGlass : undefined} />
          <Text pointerEvents="none"
            style={{
              ...appSheetButtonLabelStyle,
              // labels on glass use the primary text colour — secondary sank into the glass
              color: DesignTokens.colors.text.primary,
              ...newsDetailRtlText,
            }}
          >
            {isLiked ? i18n.t('auto.screens__News__BreakingNewsTab.s3') : i18n.t('auto.screens__News__BreakingNewsTab.s4')}
          </Text>
          {likeCount > 0 ? (
            <Text pointerEvents="none"
              style={{
                ...APP_TYPE.caption,
                color: DesignTokens.colors.text.tertiary,
                ...newsDetailRtlText,
              }}
            >
              ({likeCount})
            </Text>
          ) : null}
          <Ionicons pointerEvents="none"
            name={isLiked ? 'heart' : 'heart-outline'}
            size={18}
            color={isLiked ? LIKE_PINK_LIGHT : DesignTokens.colors.text.primary}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={{
            flex: 1,
            // שם הכפתור ואחריו האייקון (משמאל בעברית) — כמו UIButton; row-reverse + אייקון אחרון
            flexDirection: 'row-reverse',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderRadius: 24,
            backgroundColor: glassBg(DesignTokens.colors.background.primary),
            borderWidth: 0,
          }}
          onPress={() => (shareAttachment ? setShareOpen(true) : onShare(article))}
          activeOpacity={0.7}
        >
          <GlassBackdrop interactive radius={24} />
          <Text pointerEvents="none"
            style={{
              ...appSheetButtonLabelStyle,
              color: DesignTokens.colors.text.primary,
              ...newsDetailRtlText,
            }}
          >{i18n.t('auto.screens__News__BreakingNewsTab.s5')}</Text>
          <Ionicons pointerEvents="none"
            name="share-outline"
            size={18}
            color={DesignTokens.colors.text.primary}
          />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <>
    {visible && !measured ? (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: SCREEN_WIDTH,
          paddingHorizontal: detailPad,
          opacity: 0,
        }}
      >
        <Text
          onLayout={(e) => setTitleBlockH(e.nativeEvent.layout.height)}
          style={titleTextStyle}
        >
          {titleText}
        </Text>
        <Text
          onLayout={(e) => setBodyNaturalH(e.nativeEvent.layout.height)}
          style={bodyTextStyle}
        >
          {bodyText}
        </Text>
      </View>
    ) : null}
    <BottomSheet
      isOpen={visible && measured}
      onClose={onClose}
      snapPoints={dynamicSnapPoints}
      fitContent
      enablePanDownToClose
      showHandle={!article.image_url}
      edgeToEdge
      showBrandBackground={false}
      showBrandWatermark={false}
      contentPaddingBottom={0}
    >
      <View style={{ paddingBottom: sheetBottomPad, width: '100%', alignSelf: 'stretch' }}>
        {article.image_url ? (
          <View
            style={{
              width: '100%',
              height: imageH,
              overflow: 'hidden',
              borderTopLeftRadius: DesignTokens.borderRadius.xl,
              borderTopRightRadius: DesignTokens.borderRadius.xl,
            }}
          >
            <Image
              source={{ uri: article.image_url }}
              style={{ width: '100%', height: '100%' }}
              contentFit="cover"
            />
            <View
              style={{
                position: 'absolute',
                top: 12,
                left: 0,
                right: 0,
                alignItems: 'center',
                zIndex: 10,
              }}
              pointerEvents="none"
            >
              <View
                style={{
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: StaticDesignTokens.colors.onMedia.scrimHalf,
                  shadowColor: PURE_BLACK,
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.3,
                  shadowRadius: 4,
                  elevation: 5,
                }}
              />
            </View>
            <SheetCloseButton fallback={onClose} />
          </View>
        ) : (
          <SheetCloseButton fallback={onClose} />
        )}

        {articleBody}
        {/* בתוך תוכן השיט (כמו בשיט פירוט הדוח) — ב-iOS מודל נפתח מעל מודל רק כשהוא בתוך העץ שלו */}
        <ShareDestinationSheet
          visible={visible && shareOpen && !!shareAttachment}
          attachment={shareAttachment}
          onClose={() => setShareOpen(false)}
          // אחרי שיתוף בפועל (מנווט לצ'אט / לציוצים) — סוגרים גם את הכתבה
          onShared={onClose}
        />
      </View>
    </BottomSheet>
    </>
  );
};

/**
 * כרטיס חדשה בטעינה — אותו כרטיס בדיוק (UICard, תמונה 92 מימין, כותרת + תקציר, מפריד ושורת פוטר).
 * כפתורי הלייק והשיתוף קבועים (אמיתיים, לא לחיצים); רק התמונה, הטקסט, המקור והזמן בשלד.
 */
export const BreakingNewsCardSkeleton: React.FC = () => {
  const DesignTokens = useDesignTokens();
  const pinkGlass = useGlassPink();
  const THUMB_SIZE = 92;
  const circle = {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: DesignTokens.colors.background.primary,
  };
  return (
    <View
      pointerEvents="none"
      style={{ marginHorizontal: APP_LAYOUT.screenPaddingHorizontal, marginBottom: APP_LAYOUT.cardStackGap }}
    >
      <UICard variant="blur" padding="none" disableBlur style={{ borderRadius: UI_CARD_RADIUS, overflow: 'hidden' }}>
        <View
          style={{
            flexDirection: 'row-reverse',
            alignItems: 'stretch',
            padding: APP_LAYOUT.cardPadding,
            gap: APP_LAYOUT.cardTitleToBodyGap,
          }}
        >
          <SkeletonBox width={THUMB_SIZE} height={THUMB_SIZE} borderRadius={DesignTokens.borderRadius.lg} />
          <View style={{ flex: 1, minHeight: THUMB_SIZE }}>
            <SkeletonLine lineHeight={APP_TYPE.cardTitle.lineHeight} width="95%" box={14} align="flex-end" />
            <SkeletonLine lineHeight={APP_TYPE.cardTitle.lineHeight} width="70%" box={14} align="flex-end" />
            <SkeletonLine
              lineHeight={APP_TYPE.cardSubtitle.lineHeight}
              width="88%"
              box={11}
              align="flex-end"
              style={{ marginTop: APP_LAYOUT.cardMetricLabelToValueGap }}
            />
            <SkeletonLine lineHeight={APP_TYPE.cardSubtitle.lineHeight} width="55%" box={11} align="flex-end" />
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: DesignTokens.colors.border.divider }} />
        <View
          style={{
            paddingHorizontal: APP_LAYOUT.cardPadding,
            paddingVertical: APP_LAYOUT.stackGapSmall,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={circle}>
              <Ionicons name="heart-outline" size={16} color={DesignTokens.colors.text.secondary} />
            </View>
            <View style={circle}>
              <Ionicons name="share-outline" size={16} color={DesignTokens.colors.text.secondary} />
            </View>
          </View>
          <SkeletonLine lineHeight={APP_TYPE.caption.lineHeight} width={110} box={10} />
        </View>
      </UICard>
    </View>
  );
};

export const BreakingNewsCard: React.FC<NewsCardProps> = ({ article, onPress, onLike, onShare, isLiked, onLongPress }) => {
  const DesignTokens = useDesignTokens();
  const pinkGlass = useGlassPink();
  const categoryColor = getNewsCategoryColor(article.category);

  const handleSharePress = () => {
    if (onShare) onShare(article);
  };

  const hasImage = !!article.image_url;
  // Square thumbnail on the right side — compact, doesn't dominate the card.
  const THUMB_SIZE = 92;
  const screenPad = APP_LAYOUT.screenPaddingHorizontal;
  const cardRadius = UI_CARD_RADIUS;

  const headline = article.label || article.title;
  const summary = article.summary;

  return (
    <Pressable
      onPress={() => onPress(article)}
      onLongPress={onLongPress ? () => onLongPress(article) : undefined}
      delayLongPress={400}
      style={{ marginHorizontal: screenPad, marginBottom: APP_LAYOUT.cardStackGap }}
      accessibilityRole="button"
    >
      <UICard
        variant="blur"
        padding="none"
        disableBlur
        style={{
          borderRadius: cardRadius,
          overflow: 'hidden',
        }}
      >
        {/* Top row — square image on the right, headline + summary on the left */}
        <View
          style={{
            flexDirection: 'row-reverse',
            alignItems: 'stretch',
            padding: APP_LAYOUT.cardPadding,
            gap: APP_LAYOUT.cardTitleToBodyGap,
          }}
        >
          {/* תמונה רק כשיש — בלי תמונה הטקסט מתפרס לכל רוחב הכרטיס (בלי placeholder) */}
          {hasImage ? (
            <View
              style={{
                width: THUMB_SIZE,
                height: THUMB_SIZE,
                borderRadius: DesignTokens.borderRadius.lg,
                overflow: 'hidden',
                backgroundColor: DesignTokens.colors.background.tertiary,
              }}
            >
              <Image
                source={{ uri: article.image_url }}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
              />
            </View>
          ) : null}

          {/* Headline + summary column. Title and summary sit tightly
             together at the top; the category is pushed to the bottom of
             the column with marginTop:'auto'. */}
          <View style={{ flex: 1, minHeight: hasImage ? THUMB_SIZE : undefined }}>
            <Text
              style={{
                ...APP_TYPE.cardTitle,
                color: DesignTokens.colors.text.primary,
                textAlign: 'right',
                writingDirection: TEXT_DIR,
              }}
              numberOfLines={summary ? 2 : 3}
            >
              {headline}
            </Text>

            {summary ? (
              <Text
                style={{
                  ...APP_TYPE.cardSubtitle,
                  color: DesignTokens.colors.text.secondary,
                  textAlign: 'right',
                  writingDirection: TEXT_DIR,
                  marginTop: APP_LAYOUT.cardMetricLabelToValueGap,
                }}
                numberOfLines={2}
              >
                {summary}
              </Text>
            ) : null}

            {/* Category — pinned to the bottom of the text column */}
            {article.category && article.category !== 'כללי' && article.category !== i18n.t('auto.screens__News__BreakingNewsTab.s12') ? (
              <View
                style={{
                  // בלי תמונה אין גובה מינימלי — רווח קבוע במקום דחיפה לתחתית
                  marginTop: hasImage ? 'auto' : APP_LAYOUT.stackGapSmall,
                  alignSelf: 'flex-end',
                  backgroundColor: categoryColor + '25',
                  paddingHorizontal: 10,
                  paddingVertical: 3,
                  borderRadius: 8,
                }}
              >
                <Text style={{ ...APP_TYPE.caption, color: categoryColor }}>
                  {article.category}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={{ height: 1, backgroundColor: DesignTokens.colors.border.divider }} />

        {/* Footer — actions on the left, source + time on the right */}
        <View
          style={{
            paddingHorizontal: APP_LAYOUT.cardPadding,
            paddingVertical: APP_LAYOUT.stackGapSmall,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* Action buttons */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: isLiked ? (HAS_LIQUID_GLASS ? 'transparent' : likePinkAlpha(0.15)) : glassBg(DesignTokens.colors.background.primary),
                overflow: 'hidden',
              }}
              onPress={(e) => {
                e?.stopPropagation?.();
                onLike(article);
              }}
              activeOpacity={0.7}
            >
              <GlassBackdrop interactive radius={16} tint={isLiked ? pinkGlass : undefined} />
              <Ionicons pointerEvents="none"
                name={isLiked ? 'heart' : 'heart-outline'}
                size={16}
                color={isLiked ? LIKE_PINK : DesignTokens.colors.text.primary}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: glassBg(DesignTokens.colors.background.primary),
              }}
              onPress={(e) => {
                e?.stopPropagation?.();
                handleSharePress();
              }}
            >
              <GlassBackdrop interactive radius={16} />
              <Ionicons pointerEvents="none" name="share-outline" size={16} color={DesignTokens.colors.text.secondary} />
            </TouchableOpacity>
          </View>

          {/* Source + time — RTL */}
          <View
            style={{
              flexDirection: 'row-reverse',
              alignItems: 'center',
              flexShrink: 1,
            }}
          >
            <Text
              style={{
                ...APP_TYPE.caption,
                color: DesignTokens.colors.text.secondary,
                writingDirection: TEXT_DIR,
              }}
              numberOfLines={1}
            >
              {article.source}
            </Text>
            <Text
              style={{
                ...APP_TYPE.caption,
                color: DesignTokens.colors.text.tertiary,
                marginHorizontal: 6,
              }}
            >
              ·
            </Text>
            <Text
              style={{
                ...APP_TYPE.caption,
                color: DesignTokens.colors.text.secondary,
                writingDirection: TEXT_DIR,
              }}
              numberOfLines={1}
            >
              {formatNewsDate(article.published_at)}
            </Text>
          </View>
        </View>
      </UICard>
    </Pressable>
  );
};

export default function BreakingNewsTab({
  openArticleId = null,
  onOpenArticleConsumed,
  isAdmin = false,
  onAdminEdit,
}: {
  openArticleId?: string | null;
  onOpenArticleConsumed?: () => void;
  /** אדמין: לחיצה ארוכה על כתבה → עריכה / מחיקה */
  isAdmin?: boolean;
  onAdminEdit?: (article: NewsArticle) => void;
} = {}) {
  const refreshRing = useRefreshRing();
  const DesignTokens = useDesignTokens();
  const pinkGlass = useGlassPink();
  const listBottomInset = useMainTabsHeight(16);
  // זריעה אופטימית מה-cache (נטען מהדיסק בהפעלה קרה) — רינדור מיידי ללא ספינר
  const [articles, setArticles] = useState<NewsArticle[]>(
    () => queryClient.getQueryData<NewsArticle[]>(BREAKING_NEWS_QUERY_KEY) ?? []
  );
  const [loading, setLoading] = useState(
    () => !queryClient.getQueryData<NewsArticle[]>(BREAKING_NEWS_QUERY_KEY)
  );
  const [refreshing, setRefreshing] = useState(false);
  
  // מצב האהבתי
  const [likedArticles, setLikedArticles] = useState<Set<string>>(new Set());
  const [likesCount, setLikesCount] = useState<Record<string, number>>({});
  
  // מצב המודל המפורט
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [selectedArticleIndex, setSelectedArticleIndex] = useState<number>(0);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  
  // מצב מודל שיתוף
  const [shareArticle, setShareArticle] = useState<NewsArticle | null>(null);
  const [shareModalVisible, setShareModalVisible] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const navigation = useNavigation();

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter((a) => {
      const blob = [a.title, a.label, a.summary, a.source, a.category]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return blob.includes(q);
    });
  }, [articles, searchQuery]);

  // טעינת החדשות שאהב המשתמש
  const loadLikedArticles = useCallback(async () => {
    try {
      const likedIds = await LikedArticlesService.getLikedArticleIds();
      setLikedArticles(new Set(likedIds));
    } catch (error) {
    }
  }, []);

  // פונקציית אהבתי עם שמירה במסד הנתונים
  const handleLike = useCallback(async (article: NewsArticle) => {
    try {
      const articleId = article.id;
      const isCurrentlyLiked = likedArticles.has(articleId);
      
      // עדכון מיידי ב-UI
      const newLikedArticles = new Set(likedArticles);
      
      if (isCurrentlyLiked) {
        void HapticFeedback.selection();
        // הסרת אהבתי
        newLikedArticles.delete(articleId);
        setLikedArticles(newLikedArticles);
        
        // שמירה במסד הנתונים
        const success = await LikedArticlesService.unlikeArticle(articleId);
        if (!success) {
          // אם נכשל, החזר את המצב
          newLikedArticles.add(articleId);
          setLikedArticles(newLikedArticles);
          legacyAlert(i18n.t('auto.screens__News__BreakingNewsTab.s6'), i18n.t('auto.screens__News__BreakingNewsTab.s7'));
        }
      } else {
        void HapticFeedback.impactLight();
        // הוספת אהבתי
        newLikedArticles.add(articleId);
        setLikedArticles(newLikedArticles);
        
        // שמירה במסד הנתונים
        const success = await LikedArticlesService.likeArticle(article);
        if (!success) {
          // אם נכשל, החזר את המצב
          newLikedArticles.delete(articleId);
          setLikedArticles(newLikedArticles);
          legacyAlert(i18n.t('auto.screens__News__BreakingNewsTab.s6'), i18n.t('auto.screens__News__BreakingNewsTab.s8'));
        }
      }
      
    } catch (error) {
      legacyAlert(i18n.t('auto.screens__News__BreakingNewsTab.s6'), i18n.t('auto.screens__News__BreakingNewsTab.s9'));
    }
  }, [likedArticles]);

  // טעינת חדשות מתפרצות
  const loadBreakingNews = useCallback(async () => {
    try {
      
      // נסה קודם לבדוק אם הטבלה קיימת
      const { data: testData, error: testError } = await supabase
        .from('app_news_clean')
        .select('count')
        .limit(1);
      
      // עכשיו נשלוף את הנתונים - מסודרים לפי time
      const { data, error } = await supabase
        .from('app_news_clean')
        .select('*')
        .order('time', { ascending: false });

      if (error) {
        // ננסה טבלות אחרות
        
        const alternativeTables = ['news', 'articles', 'tweets', 'posts', 'messages'];
        let foundData = null;
        
        for (const tableName of alternativeTables) {
          try {
            const { data: altData, error: altError } = await supabase
              .from(tableName)
              .select('*')
              .limit(10);
            
            if (!altError && altData && altData.length > 0) {
              foundData = altData;
              break;
            }
          } catch (altErr) {
            // Table fetch failed
          }
        }
        
        if (foundData) {
          const newsArticles: NewsArticle[] = foundData.map((row: any, index: number) => ({
            id: row.id || row.uuid || String(index),
            title: row.text_content || row.title || row.text || row.content || row.message || i18n.t('auto.screens__News__BreakingNewsTab.s10', { v0: index + 1 }),
            content: row.text_content || row.content || row.text || row.description || row.message || '',
            summary: row.summary || row.excerpt || (row.text_content || row.content || row.text || '').substring(0, 150) + '...',
            source: row.source || row.author || row.username || i18n.t('auto.screens__News__BreakingNewsTab.s11'),
            source_url: row.url || row.link || '',
            author: row.author || row.username || '',
            image_url: cleanNewsImage(row.img || row.image || row.image_url || row.photo),
            published_at: row.time || row.created_at || row.date || row.timestamp || new Date().toISOString(),
            created_at: row.time || row.created_at || row.date || new Date().toISOString(),
            updated_at: row.updated_at || null,
            category: row.category || row.type || i18n.t('auto.screens__News__BreakingNewsTab.s12'),
            tags: row.tags || [],
            is_featured: false,
            view_count: 0,
            sentiment: 'neutral',
            relevance_score: 0,
            reading_time: 1
          }));
          
          setArticles(newsArticles);
          queryClient.setQueryData(
            BREAKING_NEWS_QUERY_KEY,
            newsArticles.slice(0, BREAKING_NEWS_CACHE_LIMIT)
          );
          return;
        }
        
        // אם לא מצאנו כלום, נציג רשימה ריקה
        setArticles([]);
        return;
      }

      // בדיקה אם יש נתונים
      if (!data || data.length === 0) {
        setArticles([]);
        return;
      }

      // המרת הנתונים מהמסד לפורמט NewsArticle
      const newsArticles: NewsArticle[] = (data || []).map((row: any, index: number) => {
        // חיפוש כותרת - לפי המבנה שלך
        const title = row.text_content || row.title || row.headline || row.subject || row.name || 
                     row.tweet_text || row.text || row.content || 
                     i18n.t('auto.screens__News__BreakingNewsTab.s10', { v0: index + 1 });
        
        // חיפוש תוכן
        const content = row.text_content || row.content || row.text || row.description || 
                       row.body || row.message || row.tweet_text || 
                       title; // אם אין תוכן, נשתמש בכותרת
        
        // חיפוש סיכום
        const summary = row.summary || row.excerpt || row.description || 
                       row.snippet || row.abstract || 
                       content.substring(0, 150) + '...';
        
        // חיפוש מקור - לפי המבנה שלך
        const source = row.source || row.origin || row.publisher || 
                      row.author || row.username || row.screen_name || 
                      i18n.t('auto.screens__News__BreakingNewsTab.s11');
        
        // חיפוש תמונה - לפי המבנה שלך
        const image_url = cleanNewsImage(row.img || row.image_url || row.image || row.thumbnail || 
                         row.media_url || row.photo || row.picture || 
                         row.profile_image || null);
        
        // חיפוש קטגוריה
        const category = row.category || row.type || row.topic || 
                        row.section || row.tag || i18n.t('auto.screens__News__BreakingNewsTab.s12');
        
        // עיבוד תאריך משופר - משתמש ב-time מהמסד הנתונים
        let rawDate = row.time || row.published_at || row.created_at || row.date || row.timestamp || row.posted_at;
        
        // ניקוי של newlines ו-whitespace
        if (rawDate && typeof rawDate === 'string') {
          rawDate = rawDate.trim();
        }

        // בדיקת תקינות התאריך והמרה לפורמט ISO
        let validatedDate: string;
        if (rawDate) {
          try {
            // אם זה בפורמט "YYYY-MM-DD HH:mm:ss", נמיר אותו לפורמט ISO
            let dateToParse = rawDate;
            if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(rawDate)) {
              // המרה מ-"YYYY-MM-DD HH:mm:ss" ל-"YYYY-MM-DDTHH:mm:ss"
              dateToParse = rawDate.replace(' ', 'T');
            }
            
            const testDate = new Date(dateToParse);
            if (isNaN(testDate.getTime()) || testDate.getTime() < 0) {
              validatedDate = row.created_at || new Date().toISOString();
            } else {
              validatedDate = testDate.toISOString();
            }
          } catch (error) {
            validatedDate = row.created_at || new Date().toISOString();
          }
        } else {
          validatedDate = row.created_at || new Date().toISOString();
        }
        
        const article = {
          id: row.id || row.uuid || row.tweet_id || String(index),
          label: row.label || '',
          title: title,
          content: content,
          summary: summary,
          source: source,
          source_url: row.source_url || row.url || row.link || row.tweet_url || '',
          author: row.author || row.writer || row.username || row.screen_name || '',
          image_url: image_url,
          published_at: validatedDate,
          created_at: validatedDate,
          updated_at: row.updated_at || row.modified_at || null,
          category: category,
          tags: row.tags || row.hashtags || [],
          is_featured: row.is_featured || row.featured || false,
          view_count: row.view_count || row.views || row.retweet_count || 0,
          sentiment: row.sentiment || row.mood || 'neutral',
          relevance_score: row.relevance_score || row.score || 0,
          reading_time: row.reading_time || row.read_time || Math.ceil(content.length / 300) || 1
        };
        
        return article;
      });

      setArticles(newsArticles);
      queryClient.setQueryData(
        BREAKING_NEWS_QUERY_KEY,
        newsArticles.slice(0, BREAKING_NEWS_CACHE_LIMIT)
      );
    } catch (error) {
      legacyAlert(i18n.t('auto.screens__News__BreakingNewsTab.s6'), i18n.t('auto.screens__News__BreakingNewsTab.s13'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // טעינה ראשונית
  useEffect(() => {
    loadBreakingNews();
    loadLikedArticles();
  }, [loadBreakingNews, loadLikedArticles]);

  // הגדרת realtime subscription לעדכונים חדשים
  useEffect(() => {
    const channelName = `app_news_clean_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const subscription = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'app_news_clean'
        },
        (payload) => {
          const row = payload.new;
          // Validate required fields before processing
          if (!row || typeof row !== 'object') return;
          const title = row.text_content || row.title || row.headline || row.subject ||
                        row.tweet_text || row.text || row.content || '';
          if (!title) return; // drop malformed payloads with no content

          const newArticle: NewsArticle = {
            id: row.id || row.uuid || row.tweet_id || String(Date.now()),
            label: row.label || '',
            title,
            content: row.text_content || row.content || row.text || row.description ||
                     row.body || row.message || row.tweet_text || '',
            summary: row.summary || row.excerpt || row.description ||
                     row.snippet || row.abstract || '',
            source: row.source || row.origin || row.publisher ||
                    row.author || row.username || row.screen_name || i18n.t('auto.screens__News__BreakingNewsTab.s14'),
            source_url: row.source_url || row.url || row.link || row.tweet_url || '',
            author: row.author || row.writer || row.username || row.screen_name || '',
            image_url: row.img || row.image_url || row.image || row.thumbnail ||
                      row.media_url || row.photo || row.picture ||
                      row.profile_image || null,
            published_at: row.time || row.published_at || row.created_at || row.date || new Date().toISOString(),
            created_at: row.time || row.created_at || row.date || new Date().toISOString(),
            updated_at: row.updated_at || row.modified_at || null,
            category: row.category || row.type || row.topic || row.section || row.tag || i18n.t('auto.screens__News__BreakingNewsTab.s12'),
            tags: Array.isArray(row.tags) ? row.tags : Array.isArray(row.hashtags) ? row.hashtags : [],
            is_featured: row.is_featured || row.featured || false,
            view_count: row.view_count || row.views || 0,
            sentiment: row.sentiment || row.mood || 'neutral',
            relevance_score: row.relevance_score || row.score || 0,
            reading_time: row.reading_time || row.read_time || 1
          };

          setArticles(prev => {
            const next = [newArticle, ...prev.slice(0, 49)];
            queryClient.setQueryData(
              BREAKING_NEWS_QUERY_KEY,
              next.slice(0, BREAKING_NEWS_CACHE_LIMIT)
            );
            return next;
          });
        }
      )
      // עריכה / מחיקה של אדמין — מתעדכן אצל כל המשתמשים
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'app_news_clean' },
        (payload) => {
          const row = payload.new as Record<string, any> | null;
          if (!row?.id) return;
          setArticles((prev) => {
            const next = prev.map((a) =>
              a.id === row.id
                ? {
                    ...a,
                    label: row.label ?? a.label,
                    title: row.label || row.text || a.title,
                    content: row.text ?? a.content,
                    source: row.source || a.source,
                    image_url: cleanNewsImage(row.img || row.image_url),
                  }
                : a,
            );
            queryClient.setQueryData(BREAKING_NEWS_QUERY_KEY, next.slice(0, BREAKING_NEWS_CACHE_LIMIT));
            return next;
          });
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'app_news_clean' },
        (payload) => {
          const id = (payload.old as { id?: string } | null)?.id;
          if (!id) return;
          setArticles((prev) => {
            const next = prev.filter((a) => a.id !== id);
            queryClient.setQueryData(BREAKING_NEWS_QUERY_KEY, next.slice(0, BREAKING_NEWS_CACHE_LIMIT));
            return next;
          });
        },
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') {
          console.warn('[BreakingNews] Realtime subscription error — live updates unavailable');
        }
      });

    return () => {
      void supabase.removeChannel(subscription);
    };
  }, []);

  // רענון
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        loadBreakingNews(),
        loadLikedArticles()
      ]);
    } finally {
      setRefreshing(false);
      void HapticFeedback.impactLight();
    }
  }, [loadBreakingNews, loadLikedArticles]);

  // בחירת כתבה - פתיחת מודל מפורט
  // בלי רטט כאן — ה-BottomSheet כבר מרטיט בפתיחה
  const handleArticlePress = useCallback((article: NewsArticle) => {
    const index = filteredArticles.findIndex((a) => a.id === article.id);
    setSelectedArticle(article);
    setSelectedArticleIndex(index >= 0 ? index : 0);
    setDetailModalVisible(true);
  }, [filteredArticles]);

  const openedArticleFromPushRef = useRef<string | null>(null);

  // פתיחה מהתראת Push (articleId ב-route)
  useEffect(() => {
    if (!openArticleId) {
      openedArticleFromPushRef.current = null;
      return;
    }
    if (openedArticleFromPushRef.current === openArticleId) return;
    let cancelled = false;

    const openFromId = async () => {
      const inList = articles.find((a) => a.id === openArticleId);
      if (inList) {
        if (cancelled) return;
        openedArticleFromPushRef.current = openArticleId;
        handleArticlePress(inList);
        onOpenArticleConsumed?.();
        return;
      }

      // עדיין טוענים / לא ברשימה — שליפה ישירה
      if (loading && articles.length === 0) return;

      try {
        const { data, error } = await supabase
          .from('app_news_clean')
          .select('*')
          .eq('id', openArticleId)
          .maybeSingle();
        if (cancelled || error || !data) {
          openedArticleFromPushRef.current = openArticleId;
          onOpenArticleConsumed?.();
          return;
        }
        const row: any = data;
        const title =
          row.text_content || row.title || row.label || row.text || openArticleId;
        const content = row.text_content || row.content || row.text || title;
        const article: NewsArticle = {
          id: String(row.id),
          label: row.label || '',
          title,
          content,
          summary: row.summary || content.substring(0, 150),
          source: row.source || i18n.t('auto.screens__News__BreakingNewsTab.s11'),
          source_url: row.source_url || row.url || '',
          author: row.author || '',
          image_url: cleanNewsImage(row.img || row.image_url),
          published_at: row.time || row.published_at || row.created_at || new Date().toISOString(),
          created_at: row.time || row.created_at || new Date().toISOString(),
          category: row.category || i18n.t('auto.screens__News__BreakingNewsTab.s12'),
          tags: row.tags || [],
        };
        if (cancelled) return;
        openedArticleFromPushRef.current = openArticleId;
        // החדשה מהפוש נכנסת גם לרשימה (בראש, לפי זמן) — כשסוגרים אותה היא כבר שם
        setArticles((prev) => {
          if (prev.some((a) => a.id === article.id)) return prev;
          const next = [article, ...prev]
            .sort((x, y) => Date.parse(y.published_at || '') - Date.parse(x.published_at || ''))
            .slice(0, 50);
          queryClient.setQueryData(BREAKING_NEWS_QUERY_KEY, next.slice(0, BREAKING_NEWS_CACHE_LIMIT));
          return next;
        });
        handleArticlePress(article);
        onOpenArticleConsumed?.();
        // ייתכן שפוספסו עוד חדשות בזמן שהאפליקציה הייתה ברקע — רענון שקט של הרשימה
        void loadBreakingNews().catch(() => undefined);
      } catch {
        openedArticleFromPushRef.current = openArticleId;
        onOpenArticleConsumed?.();
      }
    };

    void openFromId();
    return () => {
      cancelled = true;
    };
  }, [
    openArticleId,
    articles,
    loading,
    handleArticlePress,
    onOpenArticleConsumed,
    loadBreakingNews,
  ]);

  // ניווט לחדשה הבאה
  const handleNextArticle = useCallback(() => {
    if (selectedArticleIndex < filteredArticles.length - 1) {
      void HapticFeedback.selection();
      const nextIndex = selectedArticleIndex + 1;
      setSelectedArticleIndex(nextIndex);
      setSelectedArticle(filteredArticles[nextIndex]);
    }
  }, [selectedArticleIndex, filteredArticles]);

  // ניווט לחדשה הקודמת
  const handlePreviousArticle = useCallback(() => {
    if (selectedArticleIndex > 0) {
      void HapticFeedback.selection();
      const prevIndex = selectedArticleIndex - 1;
      setSelectedArticleIndex(prevIndex);
      setSelectedArticle(filteredArticles[prevIndex]);
    }
  }, [selectedArticleIndex, filteredArticles]);

  // סגירת מודל מפורט — שומרים את הכתבה עד סיום אנימציית השיט
  const handleCloseDetailModal = useCallback(() => {
    setDetailModalVisible(false);
  }, []);

  useEffect(() => {
    if (!detailModalVisible && selectedArticle) {
      const timer = setTimeout(() => {
        setSelectedArticle(null);
        setSelectedArticleIndex(0);
      }, SHEET_MOTION_MS + 40);
      return () => clearTimeout(timer);
    }
  }, [detailModalVisible, selectedArticle]);

  // שיתוף מהמודל המפורט — גיבוי בלבד (המודל פותח את שיט השיתוף מעליו בעצמו)
  const handleShareFromModal = useCallback((article: NewsArticle) => {
    setShareArticle(article);
    setShareModalVisible(true);
  }, []);

  // פתיחת מודל שיתוף
  const handleSharePress = useCallback((article: NewsArticle) => {
    setShareArticle(article);
    setShareModalVisible(true);
  }, []);
  
  // סגירת מודל שיתוף
  const handleShareClose = useCallback(() => {
    setShareModalVisible(false);
    setShareArticle(null);
  }, []);

  const screenPad = APP_LAYOUT.screenPaddingHorizontal;

  /** חיפוש מימין, לב משמאל — כיוון LTR לשורה בלבד כדי שלא ייעלם הלב ב־RTL */
  const collapseCtx = useNewsCollapse();
  const renderSearchHeader = useCallback(() => {
    const searchActive = searchQuery.trim().length > 0;
    const openLiked = () => (navigation as { navigate: (n: string) => void }).navigate('NewsLiked');
    return (
      <View
        style={{
          paddingHorizontal: screenPad,
          paddingTop: 4,
          paddingBottom: 14,
          marginBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          // כפיית סדר שמאל→ימין לשורה — מונע דחיפת הלב מחוץ למסך במצב RTL גלובלי
          direction: ROOT_DIR,
        }}
      >
        {/* Saved articles — the shared round button (Liquid Glass on iOS, the blur surface elsewhere) */}
        <View style={{ flexShrink: 0, zIndex: 2 }}>
          <DayNavBlurButton
            onPress={openLiked}
            size={46}
            glass
            glassIntensity="subtle"
            accessibilityLabel={i18n.t('auto.screens__News__BreakingNewsTab.s17')}
          >
            <Ionicons name="heart-outline" size={22} color={DesignTokens.colors.text.primary} />
          </DayNavBlurButton>
        </View>

        <AppSearchField
          style={{ flex: 1, minWidth: 0 }}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={i18n.t('auto.screens__News__BreakingNewsTab.s18')}
        />
      </View>
    );
  }, [DesignTokens, navigation, searchQuery, screenPad]);
  
  // רינדור כתבה
  /** אדמין: עריכה / מחיקה מהרשימה (RLS בשרת מגביל לאדמינים; realtime מעדכן את כולם) */
  const handleAdminLongPress = useCallback(
    (article: NewsArticle) => {
      void HapticFeedback.impactLight();
      const tt = (k: string) => i18n.t(`auto.screens__News__BreakingNewsTab.${k}`);
      legacyAlert(tt('adm1'), article.title?.slice(0, 80) || '', [
        { text: tt('adm2'), onPress: () => onAdminEdit?.(article) },
        {
          text: tt('adm3'),
          style: 'destructive',
          onPress: () => {
            legacyAlert(tt('adm5'), tt('adm6'), [
              { text: tt('adm4'), style: 'cancel' },
              {
                text: tt('adm7'),
                style: 'destructive',
                onPress: async () => {
                  const before = articles;
                  // אופטימי — נעלם מיד; חוזר אם השרת דחה
                  setArticles((prev) => prev.filter((a) => a.id !== article.id));
                  try {
                    await newsService.deleteNews(article.id);
                    void HapticFeedback.success();
                  } catch (e) {
                    setArticles(before);
                    legacyAlert(tt('adm8'), e instanceof Error ? e.message : '');
                  }
                },
              },
            ]);
          },
        },
        { text: tt('adm4'), style: 'cancel' },
      ]);
    },
    [articles, onAdminEdit],
  );

  const renderArticle = ({ item }: { item: NewsArticle }) => (
    <BreakingNewsCard
      article={item}
      onPress={handleArticlePress}
      onLike={handleLike}
      onShare={handleSharePress}
      isLiked={likedArticles.has(item.id)}
      onLongPress={isAdmin ? handleAdminLongPress : undefined}
    />
  );

  // רינדור רשימה ריקה
  const renderEmptyState = () => {
    const hasSearch = searchQuery.trim().length > 0;
    return (
      <EmptyState icon={hasSearch ? 'search-outline' : 'newspaper-outline'} title={hasSearch ? i18n.t('auto.screens__News__BreakingNewsTab.s19') : i18n.t('auto.screens__News__BreakingNewsTab.s20')} subtitle={hasSearch ? i18n.t('auto.screens__News__BreakingNewsTab.s21') : i18n.t('auto.screens__News__BreakingNewsTab.s22')}>
      </EmptyState>
    );
  };

  if (loading && articles.length === 0) {
    // אותו מסך: שורת החיפוש האמיתית, ומתחתיה כרטיסי חדשות בשלד באותו מבנה ומרווחים כמו הרשימה
    return (
      <View style={{ flex: 1 }}>
        {renderSearchHeader()}
        <View style={{ flex: 1, overflow: 'hidden', paddingTop: 4 }} pointerEvents="none">
          {Array.from({ length: 5 }).map((_, i) => (
            <BreakingNewsCardSkeleton key={i} />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {/* חיפוש + כפתור כתבות שאהבתי — קבועים, מחוץ לרשימה; בכותרת מתקפלת הם נגללים עם הכותרת */}
      {collapseCtx ? null : renderSearchHeader()}
      <View style={{ flex: 1 }}>
        <FlashList
          onScroll={
            collapseCtx
              ? (e) => {
                  collapseCtx.onScroll(e);
                  refreshRing.onScroll(e);
                }
              : refreshRing.onScroll
          }
          ListHeaderComponent={
            collapseCtx ? (
              <View>
                {collapseCtx.header}
                {renderSearchHeader()}
              </View>
            ) : undefined
          }
          onLayout={refreshRing.onLayout}
          scrollEventThrottle={16}
          data={filteredArticles}
          keyExtractor={(item) => item.id}
          renderItem={renderArticle}
          refreshControl={
            <RefreshControl hideNative
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={DesignTokens.colors.primary.main}
              colors={[DesignTokens.colors.primary.main]}
            />
          }
          ListEmptyComponent={renderEmptyState}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: 4,
            paddingBottom: listBottomInset + DesignTokens.spacing.md,
            flexGrow: 1,
          }}
        />
<RefreshRing ring={refreshRing} />
      </View>
      
      {/* מודל מפורט לחדשות */}
      {selectedArticle ? (
        <NewsDetailModal
          visible={detailModalVisible}
          article={selectedArticle}
          isLiked={likedArticles.has(selectedArticle.id)}
          onClose={handleCloseDetailModal}
          onLike={handleLike}
          onShare={handleShareFromModal}
          currentIndex={selectedArticleIndex}
          totalArticles={filteredArticles.length}
          onNext={handleNextArticle}
          onPrevious={handlePreviousArticle}
        />
      ) : null}

      {/* מודל שיתוף - העברת חדשה לקבוצות צ'אט */}
      <ShareModal
        article={shareArticle}
        onClose={handleShareClose}
        visible={shareModalVisible}
      />

    </View>
  );
}
