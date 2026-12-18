import { MOMENTS, type MomentId } from '@lamp/shared';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  type FlatListProps,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { VerseActions } from '../../components/VerseActions';
import { useBiblePassages } from '../../data/bible';
import { usePacks } from '../../data/PacksProvider';
import { useTheme } from '../../theme/useTheme';

type FeedItem = {
  osis: string;
  reference: string;
  text: string;
  note: string | null;
};

type MomentFeedScreenProps = {
  momentId: MomentId;
};

export function MomentFeedScreen({ momentId }: MomentFeedScreenProps) {
  const { colors, sizes, space } = useTheme();
  const { height } = useWindowDimensions();
  const { packs, loading, syncStatus, refresh } = usePacks();
  const moment = MOMENTS.find((entry) => entry.id === momentId);
  const packMoment = packs.moments?.moments.find((entry) => entry.id === momentId);
  const passages = useBiblePassages('BSB', packMoment?.verses ?? []);
  const [pageHeight, setPageHeight] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [hasSwiped, setHasSwiped] = useState(false);
  const [contentHeights, setContentHeights] = useState<Record<string, number>>({});
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 1 }).current;
  const onViewableItemsChanged = useRef<
    NonNullable<FlatListProps<FeedItem>['onViewableItemsChanged']>
  >(({ viewableItems }) => {
    const index = viewableItems.find((item) => item.isViewable)?.index;
    if (index !== null && index !== undefined) setCurrentIndex(index);
  }).current;

  const items = useMemo<FeedItem[]>(() => {
    if (!packMoment) return [];

    return packMoment.verses.flatMap((osis, index) => {
      const passage = passages[index];
      if (!passage) return [];
      const text = passage.verses
        .filter((verse) => !verse.omitted && verse.text)
        .map((verse) => verse.text)
        .join(' ');

      if (!text) return [];

      return [
        {
          osis,
          reference: passage.reference,
          text,
          note: packs.notes?.notes.find((entry) => entry.osis === osis)?.note ?? null,
        },
      ];
    });
  }, [packMoment, packs.notes, passages]);

  const hasOverflow = items.some(
    (item) => pageHeight > 0 && (contentHeights[item.osis] ?? 0) > pageHeight,
  );

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.canvas }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <View style={styles.container}>
        <View style={[styles.topBar, { height: space[56], paddingHorizontal: space[16] }]}>
          <Pressable
            accessibilityLabel="Back to Today"
            accessibilityRole="button"
            onPress={goBack}
            style={[styles.backButton, { height: sizes.button.m, width: sizes.button.m }]}
          >
            <Icon name="chevron.left" color={colors.primary} />
          </Pressable>
          <Text accessibilityRole="header" variant="bodyStrong" style={styles.title}>
            {moment?.label ?? 'Moment'}
          </Text>
          <Text variant="caption" style={{ color: colors.secondary }}>
            {items.length > 0 ? `${currentIndex + 1} of ${items.length}` : '—'}
          </Text>
        </View>

        {!packMoment || items.length === 0 ? (
          <View style={[styles.emptyState, { gap: space[16], paddingHorizontal: space[24] }]}>
            <Text variant="title">
              {loading
                ? 'Loading verses…'
                : syncStatus.status === 'failed'
                  ? "Couldn't load these verses."
                  : 'These verses are not available on this device yet.'}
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
        ) : (
          <FlatList
            data={items}
            decelerationRate="fast"
            getItemLayout={
              hasOverflow
                ? undefined
                : (_, index) => ({
                    index,
                    length: pageHeight,
                    offset: pageHeight * index,
                  })
            }
            keyExtractor={(item) => item.osis}
            onLayout={(event) => setPageHeight(event.nativeEvent.layout.height)}
            onScrollBeginDrag={() => setHasSwiped(true)}
            onViewableItemsChanged={onViewableItemsChanged}
            pagingEnabled={!hasOverflow}
            renderItem={({ item }) => (
              <View
                style={[
                  styles.page,
                  {
                    height:
                      (contentHeights[item.osis] ?? 0) > pageHeight
                        ? undefined
                        : pageHeight || height,
                    minHeight: pageHeight || height,
                  },
                ]}
                testID={`verse-page-${item.osis}`}
              >
                <View
                  style={[styles.verseContent, { gap: space[24], paddingHorizontal: space[32] }]}
                  onLayout={(event) => {
                    const measuredHeight = event.nativeEvent.layout.height;
                    setContentHeights((current) =>
                      current[item.osis] === measuredHeight
                        ? current
                        : { ...current, [item.osis]: measuredHeight },
                    );
                  }}
                  testID={`verse-content-${item.osis}`}
                >
                  {item.note && (
                    <View
                      style={[
                        styles.readerNote,
                        {
                          borderLeftColor: colors.accent,
                          borderLeftWidth: space[4] / 2,
                          gap: space[4],
                          paddingLeft: space[16],
                        },
                      ]}
                    >
                      <Text variant="caption" style={{ color: colors.secondary }}>
                        For new readers
                      </Text>
                      <Text variant="callout">{item.note}</Text>
                    </View>
                  )}
                  <Text
                    variant={item.text.length <= 120 ? 'verse.xl' : 'verse.lg'}
                    style={styles.verseText}
                  >
                    {item.text}
                  </Text>
                  <Text variant="verse.ref" style={{ color: colors.secondary }}>
                    {item.reference} · BSB
                  </Text>
                  <VerseActions osis={item.osis} translation="BSB" momentId={momentId} />
                </View>
              </View>
            )}
            showsVerticalScrollIndicator={false}
            style={styles.list}
            testID="moment-feed-list"
            viewabilityConfig={viewabilityConfig}
          />
        )}

        {items.length > 0 && !hasSwiped && (
          <View style={[styles.swipeHint, { gap: space[8], paddingBottom: space[8] }]}>
            <Icon name="chevron.up" size={space[16]} color={colors.secondary} />
            <Text variant="caption" style={{ color: colors.secondary }}>
              Swipe up for more
            </Text>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  backButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    textAlign: 'center',
  },
  list: {
    flex: 1,
  },
  page: {
    justifyContent: 'center',
  },
  verseContent: {
    alignItems: 'center',
  },
  verseText: {
    textAlign: 'center',
  },
  readerNote: {
    alignSelf: 'stretch',
  },
  emptyState: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  swipeHint: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
});
