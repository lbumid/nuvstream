import { useLocalSearchParams } from 'expo-router';

import { PersonScreen } from './_components/person.screen';

export default function PersonRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PersonScreen personId={Number(id)} />;
}
