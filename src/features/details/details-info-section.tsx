import { Text, View } from 'react-native';

export type DetailsInfoRow = { label: string; value: string };

/** Key-value Movie/Show Details table matching the reference screenshot. */
export function DetailsInfoSection({ heading, rows }: { heading: string; rows: DetailsInfoRow[] }) {
  if (rows.length === 0) return null;
  return (
    <View className="mt-7 px-4">
      <View className="mb-2 flex-row items-center">
        <View className="mr-2.5 h-5 w-1 rounded-full bg-primary" />
        <Text className="font-t3-bold text-lg text-foreground">{heading}</Text>
      </View>
      <View className="rounded-2xl border border-border bg-card px-4">
        {rows.map((row, index) => (
          <View
            key={row.label}
            className={`flex-row items-center justify-between py-3.5 ${index > 0 ? 'border-t border-border' : ''}`}
          >
            <Text className="font-t3-regular text-sm text-foreground-muted">{row.label}</Text>
            <Text className="ml-4 flex-1 text-right font-t3-medium text-sm text-foreground" numberOfLines={2}>
              {row.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
