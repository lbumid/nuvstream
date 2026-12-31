import { useLocalSearchParams } from 'expo-router';

import { PersonScreen } from '@/features/person/person.screen';

export default function PersonRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PersonScreen personId={Number(id)} />;
}
