import { MomentId } from '@lamp/shared';
import { useLocalSearchParams } from 'expo-router';
import { Text } from '../../components/Text';
import { MomentFeedScreen } from '../../features/feed/MomentFeedScreen';

export default function MomentRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const parsed = MomentId.safeParse(id);

  if (!parsed.success) {
    return <Text>That moment isn't available.</Text>;
  }

  return <MomentFeedScreen momentId={parsed.data} />;
}
