import { MOMENTS } from '@lamp/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { LampMark } from '../../components/LampMark';
import { MomentChip } from '../../components/MomentChip';
import { Text } from '../../components/Text';
import { useBiblePassage } from '../../data/bible';
import { usePacks } from '../../data/PacksProvider';
import { useRitualDay } from '../../data/ritual';
import { getVotdOsis, localDateKey } from '../../data/today';
import { textStyles } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export function TodayScreen() {
  const { colors, radius, sizes, space } = useTheme();
  const { packs, loading, syncStatus, refresh } = usePacks();
  const [today, setToday] = useState(() => new Date());
  // A finished day keeps the verse that was read, even if a later pack changes the day's verse.
  const ritualDay = useRitualDay(localDateKey(today));
  const votdOsis = ritualDay?.osis ?? getVotdOsis(packs.votd, today);
  const translation = ritualDay?.translation ?? 'BSB';
  const votd = useBiblePassage(translation, votdOsis);
  const votdText = votd?.verses
    .filter((verse) => !verse.omitted && verse.text)
    .map((verse) => verse.text)
    .join(' ');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const updateDateAndSchedule = () => {
      if (timer) clearTimeout(timer);
      const now = new Date();
      setToday(now);
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(updateDateAndSchedule, nextMidnight.getTime() - now.getTime());
    };

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') updateDateAndSchedule();
    });
    updateDateAndSchedule();

    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.canvas }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{
          gap: space[24],
          paddingBottom: space[24],
          paddingHorizontal: space[20],
          paddingTop: space[8],
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.topBar, { minHeight: space[56], paddingVertical: space[8] }]}>
          <Pressable
            accessibilityLabel="Kids space"
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            disabled
            style={[
              styles.kidsPill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.pill,
                minHeight: sizes.button.m,
                paddingHorizontal: space[16],
                paddingVertical: space[8],
              },
            ]}
          >
            <Text variant="calloutStrong">Kids</Text>
          </Pressable>

          <View accessible accessibilityLabel="Lamp" style={[styles.wordmark, { gap: space[4] }]}>
            <LampMark />
            <Text variant="title" style={styles.wordmarkText}>
              Lamp
            </Text>
          </View>

          <Pressable
            accessibilityLabel="Settings"
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            disabled
            style={[styles.headerAction, { height: sizes.button.m, width: sizes.button.m }]}
          >
            <Icon name="gearshape" color={colors.secondary} />
          </Pressable>
        </View>

        <View
          style={[
            styles.votdCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.lg,
              gap: space[16],
              padding: space[20],
            },
          ]}
        >
          {votd && votdText ? (
            <View style={{ gap: space[8] }}>
              <Text variant="calloutStrong">Verse of the day</Text>
              <Text variant="verse.ref">
                {votd.reference} · {translation}
              </Text>
              <Text variant="verse.md">{votdText}</Text>
            </View>
          ) : (
            <View style={{ gap: space[8] }}>
              <Text variant="title">Verse of the day</Text>
              <Text variant="callout" style={{ color: colors.secondary }}>
                {loading
                  ? "Loading today's verse…"
                  : syncStatus.status === 'failed'
                    ? "Today's verse couldn't be loaded."
                    : "Today's verse isn't available on this device yet."}
              </Text>
              {!loading && (
                <Button
                  label="Try again"
                  onPress={() => void refresh()}
                  size="m"
                  variant="tertiary"
                />
              )}
            </View>
          )}

          <View style={[styles.votdFooter, { gap: space[8] }]}>
            {ritualDay ? (
              <View style={[styles.doneToday, { gap: space[8] }]}>
                <Icon name="checkmark" size={space[16]} color={colors.accentStrong} />
                <Text variant="callout" style={{ color: colors.secondary }}>
                  Done today
                </Text>
              </View>
            ) : (
              <Text variant="callout" style={{ color: colors.secondary }}>
                Read · Reflect · Pray
              </Text>
            )}
            <Button
              disabled={!votdText}
              label={ritualDay ? 'Read again' : 'Begin ›'}
              onPress={() => router.push('/ritual')}
              size="m"
              variant={ritualDay ? 'secondary' : 'primary'}
            />
          </View>
        </View>

        <View style={{ gap: space[16] }}>
          <Text accessibilityRole="header" variant="display">
            How are you today?
          </Text>
          <View style={[styles.chips, { gap: space[8] }]}>
            {MOMENTS.map((moment) => (
              <MomentChip
                key={moment.id}
                label={moment.label}
                onPress={() => router.push({ pathname: '/moment/[id]', params: { id: moment.id } })}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: space[8] }}>
          <View
            style={[
              styles.input,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.lg,
                minHeight: sizes.button.l,
                paddingLeft: space[16],
                paddingRight: space[8],
              },
            ]}
          >
            <TextInput
              accessibilityHint="Free-text matching will be added in a later release."
              accessibilityLabel="Tell me in your own words"
              accessibilityState={{ disabled: true }}
              editable={false}
              placeholder="Or tell me in your own words…"
              placeholderTextColor={colors.secondary}
              style={[textStyles.callout, styles.inputText, { color: colors.primary }]}
            />
            <Pressable
              accessibilityLabel="Send"
              accessibilityRole="button"
              accessibilityState={{ disabled: true }}
              disabled
              style={[
                styles.sendButton,
                {
                  backgroundColor: colors.accent,
                  borderRadius: radius.pill,
                  opacity: 0.4,
                  height: sizes.button.m,
                  width: sizes.button.m,
                },
              ]}
            >
              <Icon name="arrow.up" color={colors.accentOn} />
            </Pressable>
          </View>
          <View style={[styles.privacyNote, { gap: space[8] }]}>
            <Icon name="info.circle" size={space[16]} color={colors.secondary} />
            <Text variant="caption" style={{ color: colors.secondary }}>
              What you type is sent to find verses and isn't stored.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  kidsPill: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  wordmark: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  wordmarkText: {
    fontFamily: 'Newsreader_500Medium',
    fontWeight: '500',
  },
  headerAction: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  votdCard: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  votdFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  doneToday: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  chips: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  input: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
  },
  inputText: {
    flex: 1,
  },
  sendButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyNote: {
    alignItems: 'center',
    flexDirection: 'row',
  },
});
