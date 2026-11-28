import { UI_DIR, dirIcon } from '../../lib/i18n/direction';
import { FloatingLabelField } from '../../components/ui/FloatingLabelField';
import i18n from '../../lib/i18n';
import { TEXT_DIR } from '../../lib/i18n/language';
// ============================================
// Create News Sheet
// ============================================
// טופס יצירת חדשה ידנית — admins בלבד.
// מכניס שורה ל-`app_news_clean`, והטריגר במסד הנתונים
// שולח Push לכל מי שמנוי על התראות חדשות.
// ============================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { ActivityIndicator } from '../../components/ui/AppSpinner';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import * as ImagePicker from 'expo-image-picker';
import { getGalleryPermission, requestGalleryPermission } from '../../utils/galleryPermission';

import { useDesignTokens } from '../../components/ui/DesignTokens';
import { APP_LAYOUT, UI_CARD_RADIUS } from '../../components/ui/appLayout';
import BottomSheet, { useBottomSheetClose } from '../../components/ui/BottomSheet/BottomSheet';
import { DayNavBlurButton, DAY_NAV_BUTTON_SIZE, headerExitButtonFill } from '../../components/ui/DayNavBlurButton';
import { formFieldInputStyle, formFieldShellStyle } from '../../components/ui/formControl';
import { useAuth } from '../../context/AuthContext';
import { newsService } from '../../services/newsService';
import { mediaService } from '../../services/mediaService';
import { HapticFeedback } from '../../utils/hapticFeedback';
import { APP_TYPE, appFormFieldLabelStyle } from '../../components/ui/appType';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { silent } from '../../utils/silentError';
import StaticDesignTokens from '../../components/ui/DesignTokens';
import { blackAlpha, PURE_WHITE } from '../../components/ui/designTokensStatic';

export type EditableNews = {
  id: string;
  title: string;
  content: string;
  source?: string | null;
  image_url?: string | null;
};

interface CreateNewsSheetProps {
  visible: boolean;
  onClose: () => void;
  onCreated?: () => void;
  /** עריכת כתבה קיימת (אדמין) — ממלא את השדות ושומר עדכון במקום יצירה */
  editArticle?: EditableNews | null;
}

const DEFAULT_SOURCE = 'DarkPool';

export default function CreateNewsSheet({ visible, onClose, onCreated, editArticle }: CreateNewsSheetProps) {
  const isEdit = !!editArticle;
  const DesignTokens = useDesignTokens();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const animatedClose = useBottomSheetClose();
  const styles = useMemo(() => createStyles(DesignTokens), [DesignTokens]);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [source, setSource] = useState(DEFAULT_SOURCE);
  const [imageLocalUri, setImageLocalUri] = useState<string | null>(null);
  const [imageAspect, setImageAspect] = useState(16 / 9);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  /** שלב הפרסום — לפס השלבים (תמונה ← שמירה ← פורסם) */
  const [phase, setPhase] = useState<'idle' | 'image' | 'save' | 'done'>('idle');

  // מצב עריכה: ממלאים מהכתבה הקיימת בכל פתיחה
  useEffect(() => {
    if (!visible || !editArticle) return;
    setTitle(editArticle.title || '');
    setContent(editArticle.content || '');
    setSource(editArticle.source || DEFAULT_SOURCE);
    setImageLocalUri(editArticle.image_url || null);
    setPhase('idle');
    setErrorMessage(null);
    setStatusMessage(null);
  }, [visible, editArticle]);

  const isBusy = isSubmitting || isUploadingImage;
  const canSubmit = title.trim().length >= 2 && content.trim().length >= 2 && !isBusy;

  const reset = useCallback(() => {
    setPhase('idle');
    setTitle('');
    setContent('');
    setSource(DEFAULT_SOURCE);
    setImageLocalUri(null);
    setIsUploadingImage(false);
    setIsSubmitting(false);
    setErrorMessage(null);
    setStatusMessage(null);
  }, []);

  // כל פתיחה לכתבה חדשה מתחילה נקייה — בלי שאריות מכתבה קודמת / עריכה
  const wasVisibleRef = useRef(false);
  useEffect(() => {
    if (visible && !wasVisibleRef.current && !editArticle) reset();
    wasVisibleRef.current = visible;
  }, [visible, editArticle, reset]);

  const handleClose = useCallback(() => {
    if (isBusy) return;
    if (animatedClose) animatedClose();
    else onClose();
  }, [isBusy, animatedClose, onClose]);

  const handlePickImage = useCallback(async () => {
    try {
      const permission = await requestGalleryPermission();

      const allowed = permission.granted || permission.accessPrivileges === 'limited';

      if (!allowed) {
        if (!permission.canAskAgain) {
          setErrorMessage(i18n.t('auto.screens__News__CreateNewsSheet.s1'));
          await Linking.openSettings().catch(silent('CreateNewsSheet'));
        } else {
          setErrorMessage(i18n.t('auto.screens__News__CreateNewsSheet.s2'));
        }
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        // QA 12.1: בלי חיתוך כפוי ל-16:9 — התמונה עולה ביחס המקורי
        allowsEditing: false,
        quality: 0.85,
      });

      if (!result.canceled && result.assets[0]?.uri) {
        const a = result.assets[0];
        setImageAspect(a.width > 0 && a.height > 0 ? a.width / a.height : 16 / 9);
        setImageLocalUri(a.uri);
        setErrorMessage(null);
        void HapticFeedback.selection();
      }
    } catch (e) {
      console.error('[CreateNewsSheet] image picker failed', e);
      const msg = e instanceof Error ? e.message : i18n.t('auto.screens__News__CreateNewsSheet.s3');
      setErrorMessage(i18n.t('auto.screens__News__CreateNewsSheet.s4', { v0: msg }));
    }
  }, []);

  const handleRemoveImage = useCallback(() => {
    setImageLocalUri(null);
    void HapticFeedback.selection();
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;

    setErrorMessage(null);
    setStatusMessage(null);

    try {
      setIsSubmitting(true);

      let uploadedImageUrl: string | null = null;
      // תמונה קיימת (URL) בעריכה — לא מעלים שוב
      if (imageLocalUri && /^https?:\/\//i.test(imageLocalUri)) {
        uploadedImageUrl = imageLocalUri;
      } else if (imageLocalUri) {
        setIsUploadingImage(true);
        setPhase('image');
        setStatusMessage(i18n.t('auto.screens__News__CreateNewsSheet.s5'));
        const upload = await mediaService.uploadMedia(imageLocalUri, 'image');
        setIsUploadingImage(false);
        if (!upload.success || !upload.url) {
          setIsSubmitting(false);
          setStatusMessage(null);
          setErrorMessage(i18n.t('auto.screens__News__CreateNewsSheet.s6', { v0: upload.error || 'נסה שוב' }));
          return;
        }
        uploadedImageUrl = upload.url;
      }

      setPhase('save');
      setStatusMessage(i18n.t('auto.screens__News__CreateNewsSheet.s7'));

      const authorName =
        (user as { full_name?: string; display_name?: string } | null)?.full_name ||
        (user as { full_name?: string; display_name?: string } | null)?.display_name ||
        '';

      if (editArticle) {
        await newsService.updateNews(editArticle.id, {
          title: title.trim(),
          content: content.trim(),
          source: source.trim() || DEFAULT_SOURCE,
          image_url: uploadedImageUrl,
        });
      } else {
        await newsService.createNews({
          title: title.trim(),
          content: content.trim(),
          source: source.trim() || DEFAULT_SOURCE,
          image_url: uploadedImageUrl,
          author: authorName,
        });
      }

      void HapticFeedback.impactLight();
      setPhase('done');
      setStatusMessage(i18n.t(`auto.screens__News__CreateNewsSheet.${editArticle ? 's27' : 's8'}`));
      onCreated?.();
      setTimeout(() => {
        if (animatedClose) animatedClose();
        else onClose();
        // השיט נסגר — מנקים מיד, שהפתיחה הבאה תהיה ריקה
        reset();
      }, 700);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : i18n.t('auto.screens__News__CreateNewsSheet.s9');
      console.error('[CreateNewsSheet] submit failed', e);
      setStatusMessage(null);
      setPhase('idle');
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
      setIsUploadingImage(false);
    }
  }, [
    canSubmit,
    imageLocalUri,
    title,
    content,
    source,
    user,
    animatedClose,
    onClose,
    onCreated,
    editArticle,
    reset,
  ]);

  const placeholderColor = DesignTokens.colors.text.tertiary;
  const primary = DesignTokens.colors.primary.main;
  const snapPoints = useMemo(() => [0.9], []);

  return (
    <BottomSheet
      // מקלדת מנוהלת בתוך השיט עצמו
      avoidKeyboard={false}
      isOpen={visible}
      onClose={() => {
        reset();
        onClose();
      }}
      snapPoints={snapPoints}
      enablePanDownToClose={!isBusy}
      edgeToEdge
      showHandle
      showBrandBackground={false}
      showBrandWatermark={false}
      contentPaddingBottom={0}
      // כמו שאר השיטים: קנבס ערכת הנושא ופינות xl
      backgroundColor={DesignTokens.colors.background.primary}
      topCornerRadius={DesignTokens.borderRadius.xl}
    >
      {/* בלי KeyboardAvoidingView (לא עובד בתוך שיט) — הגלילה מביאה את השדה הפעיל מעל המקלדת */}
      <View style={styles.container}>
        {/* Header קבוע */}
        <View style={styles.header}>
          <DayNavBlurButton
            onPress={handleClose}
            size={DAY_NAV_BUTTON_SIZE}
            style={styles.headerFace}
            accessibilityLabel={i18n.t('auto.screens__News__CreateNewsSheet.s10')}
            disabled={isBusy}
          >
            <Ionicons name={dirIcon('chevron-forward')} size={22} color={DesignTokens.colors.text.primary} />
          </DayNavBlurButton>

          <Text style={[styles.headerTitle, { color: DesignTokens.colors.text.primary }]}>{i18n.t(`auto.screens__News__CreateNewsSheet.${isEdit ? 's25' : 's11'}`)}</Text>

          {/* פרסום — כפתור ירוק (כשאפשר לפרסם); אפור כשלא */}
          <TouchableOpacity
            onPress={() => {
              void handleSubmit();
            }}
            activeOpacity={0.85}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel={i18n.t('auto.screens__News__CreateNewsSheet.s12')}
            style={[
              styles.publishBtn,
              {
                width: DAY_NAV_BUTTON_SIZE,
                height: DAY_NAV_BUTTON_SIZE,
                borderRadius: DAY_NAV_BUTTON_SIZE / 2,
                backgroundColor: canSubmit || isSubmitting ? primary : DesignTokens.colors.background.cardSolid,
              },
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#0B0B0B" />
            ) : (
              <Ionicons name="checkmark" size={22} color={canSubmit ? '#0B0B0B' : DesignTokens.colors.text.tertiary} />
            )}
          </TouchableOpacity>
        </View>

        {/* גוף גלילה */}
        <KeyboardAwareScrollView
          style={styles.scroll}
          // מרווח תחתון מעל ה-safe area (באנדרואיד edge-to-edge השדה האחרון נפל מתחת לסרגל הניווט)
          contentContainerStyle={[styles.scrollContent, { paddingBottom: APP_LAYOUT.sectionGap + Math.max(insets.bottom, 16) }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          bottomOffset={24}
          extraKeyboardSpace={16}
          showsVerticalScrollIndicator={false}
        >
          {errorMessage ? (
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: (DesignTokens.colors.danger?.main || '#FF3B5C') + '1f',
                },
              ]}
            >
              <Ionicons
                name="alert-circle"
                size={18}
                color={DesignTokens.colors.danger?.main || '#FF3B5C'}
              />
              <Text selectable style={[styles.bannerText, { color: DesignTokens.colors.text.primary }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {phase !== 'idle' && !errorMessage ? (
            <PublishSteps phase={phase} hasImage={!!imageLocalUri} />
          ) : null}

          {imageLocalUri ? (
            <View style={styles.imagePreviewWrap}>
              {/* תצוגה ביחס המקורי (מוגבל בין 4:5 ל-2:1 כדי שהשיט לא יתפוצץ) */}
              <Image
                source={{ uri: imageLocalUri }}
                style={[styles.imagePreview, { aspectRatio: Math.min(2, Math.max(0.8, imageAspect)) }]}
                contentFit="contain"
              />
              {isUploadingImage ? (
                <View style={styles.imageUploadingOverlay} pointerEvents="none">
                  <ActivityIndicator size="small" color={PURE_WHITE} />
                  <Text style={styles.imageUploadingText}>{i18n.t('auto.screens__News__CreateNewsSheet.s5')}</Text>
                </View>
              ) : null}
              <View style={styles.imageToolbar}>
                <TouchableOpacity
                  onPress={() => {
                    void HapticFeedback.impactLight();
                    void handlePickImage();
                  }}
                  activeOpacity={0.85}
                  style={styles.imageToolbarBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name="image-outline" size={16} color={PURE_WHITE} />
                  <Text style={styles.imageToolbarBtnText}>{i18n.t('auto.screens__News__CreateNewsSheet.s13')}</Text>
                </TouchableOpacity>
                <View style={styles.imageToolbarDivider} />
                <TouchableOpacity
                  onPress={() => {
                    void HapticFeedback.selection();
                    handleRemoveImage();
                  }}
                  activeOpacity={0.85}
                  style={styles.imageToolbarBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name="trash-outline" size={16} color={DesignTokens.colors.text.danger} />
                  <Text style={[styles.imageToolbarBtnText, { color: DesignTokens.colors.text.danger }]}>{i18n.t('auto.screens__News__CreateNewsSheet.s14')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => {
                void HapticFeedback.impactLight();
                void handlePickImage();
              }}
              activeOpacity={0.85}
              style={styles.imageSlot}
            >
              <Ionicons name="image-outline" size={28} color={DesignTokens.colors.text.secondary} />
              <Text style={[styles.imageSlotTitle, { color: DesignTokens.colors.text.primary }]}>{i18n.t('auto.screens__News__CreateNewsSheet.s15')}</Text>
              <Text style={[styles.imageSlotHint, { color: placeholderColor }]}>{i18n.t('auto.screens__News__CreateNewsSheet.s16')}</Text>
            </TouchableOpacity>
          )}

          <NewsTextField
            label={i18n.t('auto.screens__News__CreateNewsSheet.s17')}
            required
            counter={`${title.length}/160`}
            value={title}
            onChangeText={setTitle}
            placeholder={i18n.t('auto.screens__News__CreateNewsSheet.s18')}
            maxLength={160}
            returnKeyType="next"
          />

          <NewsTextField
            label={i18n.t('auto.screens__News__CreateNewsSheet.s19')}
            required
            counter={`${content.length}/4000`}
            value={content}
            onChangeText={setContent}
            placeholder={i18n.t('auto.screens__News__CreateNewsSheet.s20')}
            multiline
            maxLength={4000}
          />

          <NewsTextField
            label={i18n.t('auto.screens__News__CreateNewsSheet.s21')}
            value={source}
            onChangeText={setSource}
            placeholder={DEFAULT_SOURCE}
            maxLength={60}
          />
        </KeyboardAwareScrollView>
      </View>
    </BottomSheet>
  );
}

/** שדה כתבה — תווית צפה בתוך השדה (FloatingLabelField); מונה התווים מתחת לשדה */
function NewsTextField({
  label,
  required,
  counter,
  value,
  onChangeText,
  placeholder,
  multiline,
  maxLength,
  returnKeyType,
}: {
  label: string;
  required?: boolean;
  counter?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  maxLength?: number;
  returnKeyType?: 'next' | 'done';
}) {
  return (
    <View style={formFieldStyles.group}>
      <FloatingLabelField
        label={required ? `${label} *` : label}
        hint={placeholder}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        minHeight={multiline ? 160 : undefined}
        maxLength={maxLength}
        returnKeyType={returnKeyType}
        helper={counter}
      />
    </View>
  );
}

const formFieldStyles = StyleSheet.create({
  group: {
    direction: UI_DIR,
  },
  labelRow: {
    direction: UI_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: APP_LAYOUT.stackGapSmall,
  },
  label: {
    flex: 1,
    marginBottom: 0,
  },
  counter: {
    ...APP_TYPE.caption,
    marginLeft: APP_LAYOUT.stackGapSmall,
  },
});

const createStyles = (tokens: ReturnType<typeof useDesignTokens>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: 'transparent',
      direction: UI_DIR,
    },
    header: {
      direction: UI_DIR,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingBottom: APP_LAYOUT.cardTitleToBodyGap,
    },
    // כמו כפתור הסגירה בשאר השיטים — בולט על קנבס השיט
    headerFace: {
      backgroundColor: headerExitButtonFill(tokens.colors.background.cardSolid),
    },
    headerTitle: {
      flex: 1,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
      fontSize: APP_TYPE.sectionTitle.fontSize,
      fontWeight: APP_TYPE.sectionTitle.fontWeight,
      lineHeight: APP_TYPE.sectionTitle.lineHeight,
      letterSpacing: APP_TYPE.sectionTitle.letterSpacing,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
      paddingTop: APP_LAYOUT.cardPadding,
      paddingBottom: APP_LAYOUT.sectionGap,
      gap: APP_LAYOUT.componentGap,
      direction: UI_DIR,
    },
    publishBtn: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    banner: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      paddingHorizontal: APP_LAYOUT.cardPadding,
      paddingVertical: 15,
      borderRadius: UI_CARD_RADIUS,
      borderWidth: 0,
    },
    bannerText: {
      flex: 1,
      ...APP_TYPE.body,
      textAlign: 'right',
      writingDirection: TEXT_DIR,
      marginLeft: APP_LAYOUT.cardTitleToBodyGap,
    },
    // רקע ורדיוס כמו השדות (FloatingLabelField) — cardSolid נבלע ברקע השיט
    imageSlot: {
      aspectRatio: 16 / 9,
      borderRadius: 26,
      borderWidth: 0,
      backgroundColor: tokens.colors.background.input,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: APP_LAYOUT.screenPaddingHorizontal,
    },
    imageSlotTitle: {
      ...APP_TYPE.cardTitle,
      textAlign: 'center',
      writingDirection: TEXT_DIR,
      marginTop: APP_LAYOUT.cardTitleToBodyGap,
    },
    imageSlotHint: {
      ...APP_TYPE.caption,
      textAlign: 'center',
      marginTop: APP_LAYOUT.cardTitleToSubtitleGap,
    },
    imagePreviewWrap: {
      borderRadius: UI_CARD_RADIUS,
      overflow: 'hidden',
      borderWidth: 0,
      backgroundColor: tokens.colors.background.cardSolid,
    },
    imagePreview: {
      width: '100%',
      aspectRatio: 16 / 9,
    },
    imageToolbar: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: StaticDesignTokens.colors.onMedia.scrimMedium,
      borderTopWidth: 1,
      borderTopColor: tokens.colors.border.divider,
    },
    imageToolbarBtn: {
      flex: 1,
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 11,
    },
    imageToolbarBtnText: {
      color: PURE_WHITE,
      ...APP_TYPE.cardSubtitle,
      marginLeft: APP_LAYOUT.stackGapSmall,
    },
    imageToolbarDivider: {
      width: 1,
      height: 20,
      backgroundColor: tokens.colors.border.divider,
    },
    imageUploadingOverlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: blackAlpha(0.45),
      alignItems: 'center',
      justifyContent: 'center',
    },
    imageUploadingText: {
      color: PURE_WHITE,
      ...APP_TYPE.cardSubtitle,
      marginTop: APP_LAYOUT.stackGapSmall,
    },
  });

/** פס שלבי הפרסום לפי הטופו: כרטיס, שלבים עם עיגול (✓ כשהושלם, נקודה מהבהבת בשלב הנוכחי) וקו מחבר */
function PublishSteps({ phase, hasImage }: { phase: 'image' | 'save' | 'done' | 'idle'; hasImage: boolean }) {
  const t = useDesignTokens();
  const steps = [
    ...(hasImage ? [{ key: 'image', label: i18n.t('auto.screens__News__CreateNewsSheet.s22') }] : []),
    { key: 'save', label: i18n.t('auto.screens__News__CreateNewsSheet.s23') },
    { key: 'done', label: i18n.t('auto.screens__News__CreateNewsSheet.s24') },
  ];
  const order = ['image', 'save', 'done'];
  const cur = order.indexOf(phase);
  return (
    <View style={[stepStyles.card, { backgroundColor: t.colors.background.cardSolid }]}>
      {steps.map((st, i) => {
        const idx = order.indexOf(st.key);
        const done = idx < cur || phase === 'done';
        const active = idx === cur && phase !== 'done';
        const color = done ? t.colors.primary.main : active ? t.colors.text.primary : t.colors.text.tertiary;
        return (
          <React.Fragment key={st.key}>
            {i > 0 ? (
              <View style={[stepStyles.line, { backgroundColor: done || active ? t.colors.primary.main : t.colors.border.divider }]} />
            ) : null}
            <View style={stepStyles.step}>
              <View
                style={[
                  stepStyles.dot,
                  {
                    borderColor: color,
                    backgroundColor: done ? t.colors.primary.main : 'transparent',
                  },
                ]}
              >
                {done ? (
                  <Ionicons name="checkmark" size={12} color="#0B0B0B" />
                ) : active ? (
                  <ActivityIndicator size="small" color={t.colors.text.primary} style={{ transform: [{ scale: 0.6 }] }} />
                ) : null}
              </View>
              <Text style={[stepStyles.label, { color }]}>{st.label}</Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const stepStyles = StyleSheet.create({
  card: {
    direction: UI_DIR,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: APP_LAYOUT.componentGap,
  },
  step: { alignItems: 'center', gap: 6 },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { flex: 1, height: 2, borderRadius: 1, marginHorizontal: 8, marginBottom: 20 },
  label: { ...APP_TYPE.caption, fontWeight: '600' },
});
