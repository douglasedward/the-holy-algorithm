import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { useBiblePassage } from '../../data/bible';
import { setRitualThought, useRitualDay } from '../../data/ritual';
import { getUserDatabase } from '../../data/user';
import { formatDay } from '../../lib/dates';
import { useTheme } from '../../theme/useTheme';
import { ThoughtInput } from './ThoughtInput';

function leave() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/(tabs)/saved');
  }
}

/** One finished day's verse and thought, as a sheet over "Your thoughts". */
export function ThoughtScreen({ date }: { date: string }) {
  const { colors, space } = useTheme();
  const day = useRitualDay(date);
  const [draft, setDraft] = useState(day?.thought ?? '');
  const passage = useBiblePassage(day?.translation ?? 'BSB', day?.osis ?? null);
  const text = passage?.verses
    .filter((verse) => !verse.omitted && verse.text)
    .map((verse) => verse.text)
    .join(' ');

  const save = (thought: string) => {
    setRitualThought(getUserDatabase(), date, thought);
    leave();
  };

  const confirmDelete = () => {
    Alert.alert('Delete this thought?', "You can't undo this.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => save('') },
    ]);
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.fill, { backgroundColor: colors.surface }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.fill}
      >
        <ScrollView
          contentContainerStyle={{ gap: space[16], padding: space[20] }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
        >
          {day && passage ? (
            <>
              <Text accessibilityRole="header" variant="title">
                {formatDay(day.date)}
              </Text>
              <Text variant="verse.md">{text}</Text>
              <Text variant="verse.ref" style={{ color: colors.secondary }}>
                {passage.reference} · {day.translation}
              </Text>
              <ThoughtInput onChangeText={setDraft} value={draft} />
              <View style={[styles.buttons, { gap: space[12] }]}>
                <View style={styles.fill}>
                  <Button label="Cancel" onPress={leave} size="m" variant="secondary" />
                </View>
                <View style={styles.fill}>
                  <Button label="Save" onPress={() => save(draft)} size="m" />
                </View>
              </View>
              {day.thought ? (
                <Button
                  label="Delete thought"
                  onPress={confirmDelete}
                  size="m"
                  variant="tertiary"
                />
              ) : null}
            </>
          ) : (
            <Text variant="title">That thought isn't available.</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  buttons: {
    flexDirection: 'row',
  },
});
