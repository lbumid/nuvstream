import { useLocalSearchParams } from 'expo-router';

import { PersonAllScreen } from './_components/person-all.screen';

export default function PersonAllRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PersonAllScreen personId={Number(id)} />;
}
