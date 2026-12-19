import type { Translation } from '@lamp/shared/schemas';
import { router } from 'expo-router';
import { useMemo, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { findContextEntry } from '../data/context';
import { createNoteIntent } from '../data/noteIntent';
import { usePacks } from '../data/PacksProvider';
import { useSavedVerse, useVerseNote } from '../data/user';
import { useTheme } from '../theme/useTheme';
import { Icon } from './Icon';
import { Text } from './Text';

type VerseActionsProps = {
  osis: string;
  translation: Translation;
  momentId?: string;
};

export function VerseActions({ osis, translation, momentId }: VerseActionsProps) {
  const { colors, sizes, space } = useTheme();
  const { saved, toggleSaved } = useSavedVerse(osis, translation, momentId);
  const { note } = useVerseNote(osis);
  const { context } = usePacks().packs;
  const hasContext = useMemo(() => findContextEntry(context, osis) !== null, [context, osis]);
  const glow = useRef(new Animated.Value(0)).current;

  const handleSave = () => {
    const nowSaved = toggleSaved();
    if (nowSaved) {
      glow.setValue(0);
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 120,
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 120,
          useNativeDriver: true,
        }),
      ]).start();
    }
  };

  return (
    <View accessibilityRole="toolbar" style={[styles.actions, { gap: space[16] }]}>
      <Pressable
        accessibilityLabel={saved ? 'Unsave verse' : 'Save verse'}
        accessibilityRole="button"
        accessibilityState={{ selected: saved }}
        onPress={handleSave}
        style={[styles.action, { minHeight: sizes.button.m, minWidth: sizes.button.m }]}
      >
        <Animated.View
          style={[
            styles.iconGlow,
            {
              opacity: glow,
              backgroundColor: colors.accentSoft,
              borderRadius: sizes.icon,
              height: sizes.icon * 2,
              width: sizes.icon * 2,
            },
          ]}
        />
        <Icon
          name={saved ? 'bookmark.fill' : 'bookmark'}
          size={sizes.icon}
          color={saved ? colors.accentStrong : colors.primary}
        />
        <Text variant="caption" style={{ color: saved ? colors.accentStrong : colors.secondary }}>
          {saved ? 'Saved' : 'Save'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityLabel={note ? 'Edit verse note' : 'Add verse note'}
        accessibilityRole="button"
        onPress={() => {
          const intent = createNoteIntent(osis, translation);
          router.push(
            `/note/${encodeURIComponent(osis)}?translation=${encodeURIComponent(translation)}&intent=${intent}` as never,
          );
        }}
        style={[styles.action, { minHeight: sizes.button.m, minWidth: sizes.button.m }]}
      >
        <View style={[styles.noteIcon, { height: sizes.icon, width: sizes.icon }]}>
          <Icon name="square.and.pencil" size={sizes.icon} color={colors.primary} />
          {note ? (
            <View
              style={[
                styles.noteDot,
                {
                  backgroundColor: colors.accentStrong,
                  borderColor: colors.canvas,
                  borderRadius: space[4],
                  borderWidth: space[4] / 4,
                  height: space[8],
                  right: -(space[4] / 2),
                  top: -(space[4] / 2),
                  width: space[8],
                },
              ]}
            />
          ) : null}
        </View>
        <Text variant="caption" style={{ color: colors.secondary }}>
          Note
        </Text>
      </Pressable>

      <Pressable
        accessibilityLabel="Share verse"
        accessibilityRole="button"
        onPress={() => {
          router.push(
            `/share/${encodeURIComponent(osis)}?translation=${encodeURIComponent(translation)}` as never,
          );
        }}
        style={[styles.action, { minHeight: sizes.button.m, minWidth: sizes.button.m }]}
      >
        <Icon name="square.and.arrow.up" size={sizes.icon} color={colors.primary} />
        <Text variant="caption" style={{ color: colors.secondary }}>
          Share
        </Text>
      </Pressable>

      {hasContext ? (
        <Pressable
          accessibilityLabel="Open context"
          accessibilityRole="button"
          onPress={() => {
            router.push(
              `/context/${encodeURIComponent(osis)}?translation=${encodeURIComponent(translation)}` as never,
            );
          }}
          style={[styles.action, { minHeight: sizes.button.m, minWidth: sizes.button.m }]}
        >
          <Icon name="text.book.closed" size={sizes.icon} color={colors.primary} />
          <Text variant="caption" style={{ color: colors.secondary }}>
            Context
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlow: {
    position: 'absolute',
  },
  noteIcon: {},
  noteDot: {
    position: 'absolute',
  },
});
