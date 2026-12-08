import { Platform } from 'react-native';

/**
 * רכישות בתוך האפליקציה: במובייל (iOS / Android) כל מכירה של תוכן דיגיטלי עוברת דרך
 * Apple / Google (הנחיה 3.1.1 של Apple, Payments policy של Google). CardCom נשאר רק לווב.
 *
 * חייב להתאים ל-IAP_PRODUCTS ב-supabase/functions/_shared/iap.ts ולמוצרים שהוקמו בחנויות.
 */
// Subscriptions go through Apple / Google on mobile.
export const IAP_ENABLED = Platform.OS === 'ios' || Platform.OS === 'android';
// The whales course will be sold in-app (Apple / Google) at ₪5990 — product com.darkpool.app.course.whales.
// OFF until the product is live in App Store Connect / Google Play (the store answered «product not found» on
// 2026-12-09) — meanwhile the button keeps opening the course page on the website. Flip to true once approved.
export const COURSE_IAP_ENABLED = false;
/** Mobile: the course purchase button opens the course page on the website (no in-app checkout). */
export const COURSE_WEB_CHECKOUT = !COURSE_IAP_ENABLED && (Platform.OS === 'ios' || Platform.OS === 'android');
export const COURSE_WEB_URL = 'https://www.darkpool.site/whalescourse';

export const IAP_SUBSCRIPTION_SKUS: Record<string, string> = {
  monthly: 'com.darkpool.app.sub.monthly',
  quarterly: 'com.darkpool.app.sub.quarterly',
  yearly: 'com.darkpool.app.sub.yearly',
};

export const IAP_ONE_TIME_SKUS: Record<string, string> = {
  'course:whales-course-1': 'com.darkpool.app.course.whales',
};

export function skuForPlan(planId: string): { sku: string; type: 'subs' | 'in-app' } | null {
  if (IAP_SUBSCRIPTION_SKUS[planId]) return { sku: IAP_SUBSCRIPTION_SKUS[planId], type: 'subs' };
  if (IAP_ONE_TIME_SKUS[planId]) return { sku: IAP_ONE_TIME_SKUS[planId], type: 'in-app' };
  return null;
}

export function planForSku(sku: string): string | null {
  for (const [planId, s] of Object.entries({ ...IAP_SUBSCRIPTION_SKUS, ...IAP_ONE_TIME_SKUS })) {
    if (s === sku) return planId;
  }
  return null;
}
