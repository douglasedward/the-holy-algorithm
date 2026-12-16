import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '../../components/Text';
import { useTheme } from '../../theme/useTheme';

export default function SavedScreen() {
  const { colors, space } = useTheme();

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.canvas }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.content, { paddingHorizontal: space[20] }]}>
        <Text variant="title">Saved</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
});
