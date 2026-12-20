import {
  Newsreader_400Regular,
  Newsreader_500Medium,
  useFonts,
} from '@expo-google-fonts/newsreader';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { BibleDatabaseProvider } from '../data/BibleDatabaseProvider';
import { PacksProvider } from '../data/PacksProvider';
import { ThemeProvider } from '../theme/ThemeProvider';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Newsreader_400Regular,
    Newsreader_500Medium,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      void SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) return null;

  return (
    <BibleDatabaseProvider>
      <ThemeProvider>
        <PacksProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="bible" />
            <Stack.Screen name="moment/[id]" />
            <Stack.Screen name="context/[osis]" />
            <Stack.Screen
              name="ritual/index"
              options={{ presentation: 'fullScreenModal', gestureEnabled: false }}
            />
            <Stack.Screen name="ritual/thoughts" />
            <Stack.Screen
              name="ritual/thought/[date]"
              options={{
                presentation: 'formSheet',
                sheetAllowedDetents: [0.92],
                sheetGrabberVisible: true,
              }}
            />
            <Stack.Screen
              name="context/sources"
              options={{
                presentation: 'formSheet',
                sheetAllowedDetents: [0.6, 0.92],
                sheetGrabberVisible: true,
              }}
            />
            <Stack.Screen
              name="share/[osis]"
              options={{
                presentation: 'formSheet',
                sheetAllowedDetents: [0.92],
                sheetGrabberVisible: true,
              }}
            />
            <Stack.Screen
              name="note/[osis]"
              options={{
                presentation: 'formSheet',
                sheetAllowedDetents: 'fitToContents',
                sheetGrabberVisible: true,
              }}
            />
          </Stack>
        </PacksProvider>
      </ThemeProvider>
    </BibleDatabaseProvider>
  );
}
