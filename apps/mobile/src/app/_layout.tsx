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
import { syncPacks } from '../data/packs';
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
      void syncPacks();
    }
  }, [loaded]);

  if (!loaded) return null;

  return (
    <BibleDatabaseProvider>
      <ThemeProvider>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="bible" />
        </Stack>
      </ThemeProvider>
    </BibleDatabaseProvider>
  );
}
