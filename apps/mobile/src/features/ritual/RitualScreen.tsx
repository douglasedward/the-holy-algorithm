import type { Translation } from '@lamp/shared/schemas';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { ProgressDots } from '../../components/ProgressDots';
import { Text } from '../../components/Text';
import { useBiblePassage } from '../../data/bible';
import { usePacks } from '../../data/PacksProvider';
import { completeRitual, countRitualDays, useRitualDay } from '../../data/ritual';
import { getVotdOsis, localDateKey } from '../../data/today';
import { getUserDatabase } from '../../data/user';
import { useTheme } from '../../theme/useTheme';
import { ThoughtInput } from './ThoughtInput';

const STEPS = ['Read', 'Reflect', 'Pray'] as const;

// A crossfade is the Reduce Motion replacement for movement, so it always runs.
const crossfade = FadeIn.duration(200).reduceMotion(ReduceMotion.Never);

type RitualVerse = { osis: string; translation: Translation };

function leave() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/(tabs)');
  }
}

export function RitualScreen() {
  const { colors, sizes, space } = useTheme();
  const { packs, loading } = usePacks();
  // The ritual keeps the day and the verse it opened with, past midnight or a pack sync.
  const [openedAt] = useState(() => new Date());
  const date = localDateKey(openedAt);
  const recorded = useRitualDay(date);
  const [pinned, setPinned] = useState<RitualVerse | null>(recorded);
  const votdOsis = getVotdOsis(packs.votd, openedAt);
  if (!pinned && votdOsis) setPinned({ osis: votdOsis, translation: 'BSB' });

  const [step, setStep] = useState(0);
  const [thought, setThought] = useState(recorded?.thought ?? '');
  const [daysThisMonth, setDaysThisMonth] = useState(0);

  const passage = useBiblePassage(pinned?.translation ?? 'BSB', pinned?.osis ?? null);
  const text = passage?.verses
    .filter((verse) => !verse.omitted && verse.text)
    .map((verse) => verse.text)
    .join(' ');
  const stepName = STEPS[step];

  const close = () => {
    if (thought.trim() === (recorded?.thought ?? '')) {
      leave();
      return;
    }
    Alert.alert('Leave without finishing?', "What you wrote won't be kept.", [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: leave },
    ]);
  };

  const advance = () => {
    if (!pinned) return;
    if (stepName === 'Pray') {
      const db = getUserDatabase();
      completeRitual(db, { date, ...pinned, thought });
      setDaysThisMonth(countRitualDays(db, date));
    }
    AccessibilityInfo.announceForAccessibility(STEPS[step + 1] ?? 'You showed up today.');
    setStep(step + 1);
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.fill}
      >
        <View style={[styles.topBar, { minHeight: space[56], paddingHorizontal: space[20] }]}>
          {stepName ? (
            <>
              <Pressable
                accessibilityLabel="Close ritual"
                accessibilityRole="button"
                onPress={close}
                style={[styles.center, { height: sizes.button.m, width: sizes.button.m }]}
              >
                <Icon name="xmark" color={colors.primary} />
              </Pressable>
              {text ? <ProgressDots count={STEPS.length} current={step + 1} /> : null}
              <View style={{ width: sizes.button.m }} />
            </>
          ) : null}
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingHorizontal: space[32], paddingVertical: space[24] },
          ]}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
        >
          {passage && pinned && text ? (
            <Animated.View key={step} entering={crossfade} style={{ gap: space[20] }}>
              {stepName ? (
                <Text
                  accessibilityRole="header"
                  variant="verse.ref"
                  style={[styles.centerText, { color: colors.secondary }]}
                >
                  {stepName}
                </Text>
              ) : null}

              {stepName === 'Read' ? (
                <>
                  <Text variant="verse.md" style={styles.centerText}>
                    {text}
                  </Text>
                  <Text
                    variant="verse.ref"
                    style={[styles.centerText, { color: colors.secondary }]}
                  >
                    {passage.reference} · {pinned.translation}
                  </Text>
                </>
              ) : null}

              {stepName === 'Reflect' ? (
                <>
                  <Text variant="title" style={styles.centerText}>
                    What stays with you from this verse?
                  </Text>
                  <ThoughtInput onChangeText={setThought} value={thought} />
                </>
              ) : null}

              {stepName === 'Pray' ? (
                <>
                  <Text variant="title" style={styles.centerText}>
                    Take a quiet moment to pray.
                  </Text>
                  <Text style={[styles.centerText, { color: colors.secondary }]}>
                    Bring God whatever this verse stirred in you. Your own words are enough.
                  </Text>
                </>
              ) : null}

              {stepName ? null : (
                <>
                  <Text accessibilityRole="header" variant="display" style={styles.centerText}>
                    You showed up today.
                  </Text>
                  <Text style={[styles.centerText, { color: colors.secondary }]}>
                    {daysThisMonth} {daysThisMonth === 1 ? 'day' : 'days'} this month
                  </Text>
                </>
              )}
            </Animated.View>
          ) : (
            <Text style={[styles.centerText, { color: colors.secondary }]}>
              {loading
                ? "Loading today's verse…"
                : "Today's verse isn't available on this device yet."}
            </Text>
          )}
        </ScrollView>

        {text ? (
          <View style={{ paddingBottom: space[16], paddingHorizontal: space[20] }}>
            {stepName ? (
              <Button label={stepName === 'Pray' ? 'Amen' : 'Continue'} onPress={advance} />
            ) : (
              <Button label="Back to Today" onPress={leave} />
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  centerText: {
    textAlign: 'center',
  },
});
