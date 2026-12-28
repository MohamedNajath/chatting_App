import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

export const PUSH_TOKEN_STORAGE_KEY = '@pulsechat/expo_push_token';
export const INCOMING_CALL_CHANNEL_ID = 'incoming-calls';

Notifications.setNotificationHandler({
  handleNotification: async () => {
    const showNotification = AppState.currentState !== 'active';
    return {
      shouldShowBanner: showNotification,
      shouldShowList: showNotification,
      shouldPlaySound: showNotification,
      shouldSetBadge: false,
    };
  },
});

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(INCOMING_CALL_CHANNEL_ID, {
      name: 'Incoming calls',
      description: 'Alerts for incoming PulseChat audio calls',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    permission = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    });
  }
  if (!permission.granted) {
    console.warn('[push] Notification permission is required for background incoming calls');
    return null;
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) {
    throw new Error('EAS projectId is required to register for push notifications');
  }

  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  return token.data;
}
