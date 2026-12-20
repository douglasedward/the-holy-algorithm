import { useLocalSearchParams } from 'expo-router';

import { ThoughtScreen } from '../../../features/ritual/ThoughtScreen';

export default function ThoughtRoute() {
  const { date } = useLocalSearchParams<{ date: string }>();

  return <ThoughtScreen date={(Array.isArray(date) ? date[0] : date) ?? ''} />;
}
