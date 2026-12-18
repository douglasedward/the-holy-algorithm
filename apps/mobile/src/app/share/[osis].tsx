import type { Translation } from '@lamp/shared/schemas';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { useBiblePassage } from '../../data/bible';
import { colors } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

type ShareStyleName = 'Paper' | 'Night' | 'Amber';

const shareStyles = {
  Paper: {
    backgroundColor: colors.light.canvas,
    textColor: colors.light.primary,
    referenceColor: colors.light.secondary,
  },
  Night: {
    backgroundColor: colors.dark.canvas,
    textColor: colors.dark.primary,
    referenceColor: colors.dark.secondary,
  },
  Amber: {
    backgroundColor: colors.light.accentSoft,
    textColor: colors.light.primary,
    referenceColor: colors.light.secondary,
  },
} as const;

export default function ShareVerseScreen() {
  const { colors: themeColors, radius, sizes, space } = useTheme();
  const params = useLocalSearchParams<{
    osis: string;
    translation?: Translation;
  }>();
  const firstParam = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const osis = firstParam(params.osis) ?? '';
  const translationParam = firstParam(params.translation);
  const translation: Translation =
    translationParam === 'KJV' || translationParam === 'WEB' ? translationParam : 'BSB';
  const passage = useBiblePassage(translation, osis);
  const text =
    passage?.verses
      .filter((verse) => !verse.omitted && verse.text)
      .map((verse) => verse.text)
      .join(' ') ?? '';
  const reference = passage?.reference ?? '';
  const [styleName, setStyleName] = useState<ShareStyleName>('Paper');
  const [sharing, setSharing] = useState(false);
  const previewRef = useRef<ComponentRef<typeof View>>(null);
  const previewStyle = shareStyles[styleName];

  const handleShare = async () => {
    if (!previewRef.current || sharing) return;

    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) return;
      const uri = await captureRef(previewRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: `${reference} · ${translation}`,
      });
    } finally {
      setSharing(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.safeArea, { backgroundColor: themeColors.canvas }]}
    >
      <View
        style={[
          styles.header,
          {
            borderBottomColor: themeColors.border,
            paddingHorizontal: space[20],
            minHeight: space[56],
          },
        ]}
      >
        <Pressable
          accessibilityLabel="Close share sheet"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.closeButton, { height: sizes.button.m, width: sizes.button.m }]}
        >
          <Text variant="bodyStrong">Done</Text>
        </Pressable>
        <Text accessibilityRole="header" variant="title">
          Share
        </Text>
        <View style={{ width: sizes.button.m }} />
      </View>

      <View style={[styles.content, { gap: space[24], paddingHorizontal: space[20] }]}>
        <View
          collapsable={false}
          ref={previewRef}
          style={[
            styles.preview,
            {
              backgroundColor: previewStyle.backgroundColor,
              aspectRatio: 4 / 3,
              borderRadius: radius.lg,
              paddingHorizontal: space[32],
              paddingVertical: space[40],
            },
          ]}
          testID="share-preview"
        >
          <Text
            variant={text.length <= 120 ? 'verse.xl' : 'verse.lg'}
            style={[styles.previewText, { color: previewStyle.textColor }]}
          >
            {text}
          </Text>
          <Text
            variant="verse.ref"
            style={[
              styles.previewReference,
              { color: previewStyle.referenceColor, marginTop: space[24] },
            ]}
          >
            {reference} · {translation}
          </Text>
          <Text
            variant="caption"
            style={[styles.brand, { color: previewStyle.referenceColor, marginTop: space[16] }]}
          >
            Lamp
          </Text>
        </View>

        <View style={[styles.styles, { gap: space[8] }]}>
          {(['Paper', 'Night', 'Amber'] as const).map((option) => {
            const selected = styleName === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setStyleName(option)}
                style={[
                  styles.styleButton,
                  {
                    borderColor: selected ? themeColors.accentStrong : themeColors.border,
                    borderRadius: radius.pill,
                    minHeight: sizes.button.m,
                    paddingHorizontal: space[16],
                  },
                ]}
                testID={`share-style-${option}`}
              >
                <Text variant="calloutStrong">{option}</Text>
              </Pressable>
            );
          })}
        </View>

        <Button
          disabled={sharing}
          label={sharing ? 'Sharing…' : 'Share verse'}
          onPress={() => void handleShare()}
          size="l"
          variant="primary"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  closeButton: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  preview: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewText: {
    textAlign: 'center',
  },
  previewReference: {
    textAlign: 'center',
  },
  brand: {},
  styles: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  styleButton: {
    alignItems: 'center',
    borderWidth: 1,
    justifyContent: 'center',
  },
});
