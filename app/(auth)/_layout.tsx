import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { BackSwipeBoundary } from '@/components/navigation/back-swipe-boundary';

export default function AuthLayout() {
  return (
    <BackSwipeBoundary>
      <Stack screenOptions={{ headerShown: false, animation: Platform.OS === 'web' ? 'none' : 'slide_from_right', gestureEnabled: true, fullScreenGestureEnabled: false }} />
    </BackSwipeBoundary>
  );
}
