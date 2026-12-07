import React, { useMemo } from 'react';
import { View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import UserProfileScreen from '../screens/Profile/UserProfileScreen';
import EditProfileScreen from '../screens/Profile/EditProfileScreen';
import NotificationsScreen from '../screens/Profile/NotificationsScreen';
import SettingsScreen from '../screens/Profile/SettingsScreen';
import SubscriptionPlansScreen from '../screens/Profile/SubscriptionPlansScreen';
import ChangePasswordScreen from '../screens/Profile/ChangePasswordScreen';
import BillingScreen from '../screens/Profile/BillingScreen';
import ContactSupportScreen from '../screens/Profile/ContactSupportScreen';
import LegalWebViewScreen from '../screens/Profile/LegalWebViewScreen';
import InvoiceDocumentPreviewScreen from '../screens/Profile/InvoiceDocumentPreviewScreen';
import DeleteAccountScreen from '../screens/Profile/DeleteAccountScreen';
import CreditCardCheckoutScreen from '../screens/Payment/CreditCardCheckoutScreen';
import SubscriptionWelcomeScreen from '../screens/Profile/SubscriptionWelcomeScreen';
import PremiumIntroScreen from '../screens/Profile/PremiumIntroScreen';
import { useTheme } from '../context/ThemeContext';
import { ChatSessionBackdrop } from '../components/chat/ChatSessionBackdrop';
import { chatStackScreenListeners, createChatStackScreenOptions } from './chatStackTransition';
import CompleteProfileScreen from '../screens/Profile/CompleteProfileScreen';

/** אותו רקע כמו מערכת הצ'אט — שחור + שור ודוב */
function withProfileChatShell<P extends object>(ScreenComponent: React.ComponentType<P>): React.FC<P> {
  return function WrappedScreen(props: P) {
    return (
      <View style={{ flex: 1, backgroundColor: 'transparent' }}>
        <ChatSessionBackdrop />
        <ScreenComponent {...props} />
      </View>
    );
  };
}

const ProfileMainScreen = withProfileChatShell(UserProfileScreen);
const EditProfileWithShell = withProfileChatShell(EditProfileScreen);
const NotificationsWithShell = withProfileChatShell(NotificationsScreen);
const SettingsWithShell = withProfileChatShell(SettingsScreen);
const SubscriptionPlansWithShell = withProfileChatShell(SubscriptionPlansScreen);
const ChangePasswordWithShell = withProfileChatShell(ChangePasswordScreen);
const BillingWithShell = withProfileChatShell(BillingScreen);
const ContactSupportWithShell = withProfileChatShell(ContactSupportScreen);
const CompleteProfileWithShell = withProfileChatShell(CompleteProfileScreen);
const LegalWebViewWithShell = withProfileChatShell(LegalWebViewScreen);
const InvoiceDocumentPreviewWithShell = withProfileChatShell(InvoiceDocumentPreviewScreen);
const DeleteAccountWithShell = withProfileChatShell(DeleteAccountScreen);
const CreditCardCheckoutWithShell = withProfileChatShell(CreditCardCheckoutScreen as any);

const Stack = createNativeStackNavigator();

export default function ProfileStack() {
  const { isDarkMode } = useTheme();
  const screenOptions = useMemo(
    () => createChatStackScreenOptions(isDarkMode),
    [isDarkMode],
  );
  return (
    <Stack.Navigator
      screenOptions={screenOptions}
      screenListeners={chatStackScreenListeners}
    >
      <Stack.Screen name="ProfileMain" component={ProfileMainScreen} />
      <Stack.Screen name="EditProfile" component={EditProfileWithShell} />
      <Stack.Screen name="CompleteProfile" component={CompleteProfileWithShell} />
      <Stack.Screen name="Notifications" component={NotificationsWithShell} />
      <Stack.Screen name="Settings" component={SettingsWithShell} />
      <Stack.Screen name="ChangePassword" component={ChangePasswordWithShell} />
      <Stack.Screen name="Billing" component={BillingWithShell} />
      <Stack.Screen name="ContactSupport" component={ContactSupportWithShell} />
      <Stack.Screen name="LegalWebView" component={LegalWebViewWithShell} />
      <Stack.Screen name="InvoiceDocumentPreview" component={InvoiceDocumentPreviewWithShell} />
      <Stack.Screen name="DeleteAccount" component={DeleteAccountWithShell} />
      {/* The cinematic Premium beat before the plans — always dark, fades in */}
      <Stack.Screen
        name="PremiumIntro"
        component={PremiumIntroScreen}
        options={{ animation: 'fade', contentStyle: { backgroundColor: '#050706' } }}
      />
      <Stack.Screen name="SubscriptionPlans" component={SubscriptionPlansWithShell} />
      <Stack.Screen name="CreditCardCheckout" component={CreditCardCheckoutWithShell} />
      {/* בלי ChatSessionBackdrop — OnboardingLayout מספק רקע משלו (כמו "הכל מוכן!") */}
      <Stack.Screen
        name="SubscriptionWelcome"
        component={SubscriptionWelcomeScreen}
        options={{ gestureEnabled: false }}
      />
    </Stack.Navigator>
  );
}
