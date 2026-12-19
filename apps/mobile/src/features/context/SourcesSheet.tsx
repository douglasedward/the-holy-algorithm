import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text';
import { usePacks } from '../../data/PacksProvider';
import { useTheme } from '../../theme/useTheme';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[4] }}>
      <Text accessibilityRole="header" variant="bodyStrong">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function SourcesSheet() {
  const { colors, sizes, space } = useTheme();
  const { sources } = usePacks().packs;

  return (
    <ScrollView
      contentContainerStyle={{ gap: space[24], padding: space[20], paddingBottom: space[40] }}
      style={{ backgroundColor: colors.surface }}
    >
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Close sources"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.close, { minHeight: sizes.button.m, minWidth: sizes.button.m }]}
        >
          <Text variant="bodyStrong">Done</Text>
        </Pressable>
        <Text accessibilityRole="header" variant="title">
          Sources
        </Text>
        <View style={{ width: sizes.button.m }} />
      </View>

      <Section title="About these notes">
        <Text variant="callout">
          Drafted with AI and reviewed by a person before publishing. They don't cite outside
          sources.
        </Text>
      </Section>

      {sources ? (
        <>
          <Section title="Bible text">
            {sources.translations.map((translation) => (
              <Text key={translation.id} variant="callout">
                {`${translation.name} (${translation.id})`}
              </Text>
            ))}
            <Text variant="callout">All public domain.</Text>
          </Section>
          <Section title="Topic data">
            {sources.datasets.map((dataset) => (
              <Text key={dataset.id} variant="callout">
                {dataset.credit}
              </Text>
            ))}
          </Section>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  close: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
});
