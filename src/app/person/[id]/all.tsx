import { useLocalSearchParams } from 'expo-router';

import { PersonAllScreen } from '@/features/person/person-all.screen';

export default function PersonAllRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PersonAllScreen personId={Number(id)} />;
}
