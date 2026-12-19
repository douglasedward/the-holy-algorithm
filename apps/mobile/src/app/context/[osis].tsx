import { useLocalSearchParams } from 'expo-router';

import { ContextScreen } from '../../features/context/ContextScreen';

export default function ContextRoute() {
  const params = useLocalSearchParams<{ osis: string; translation?: string }>();
  const osis = Array.isArray(params.osis) ? params.osis[0] : params.osis;
  const translation = Array.isArray(params.translation)
    ? params.translation[0]
    : params.translation;

  return (
    <ContextScreen
      osis={osis ?? ''}
      translation={translation === 'KJV' || translation === 'WEB' ? translation : 'BSB'}
    />
  );
}
