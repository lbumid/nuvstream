import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogProductionCompany } from '@/shared/services/metadata/catalog.types';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { Pressable } from '@/shared/ui/pressable';

/** Deduplicates production companies by id and normalized name. */
export function dedupeCompanies(companies: CatalogProductionCompany[]): CatalogProductionCompany[] {
  const seenIds = new Set<number>();
  const seenNames = new Set<string>();
  return companies.filter((company) => {
    const key = company.name.trim().toLowerCase();
    if (seenIds.has(company.id) || (key && seenNames.has(key))) return false;
    seenIds.add(company.id);
    if (key) seenNames.add(key);
    return true;
  });
}

/** Horizontal row of production studio logo pills; tapping opens the studio's details and catalog page. */
export function DetailsProductionSection({ companies }: { companies: CatalogProductionCompany[] }) {
  const list = dedupeCompanies(companies);
  if (list.length === 0) return null;

  return (
    <View className="mt-7">
      <View className="mb-3 flex-row items-center px-4">
        <View className="mr-2.5 h-5 w-1 rounded-full bg-primary" />
        <Text className="font-t3-bold text-lg text-foreground">Production</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
      >
        {list.map((company) => {
          const logo = tmdbImageUrl(company.logo_path, 'w185');
          return (
            <Pressable
              key={company.id}
              onPress={() => router.push(routes.company(company.id))}
              accessibilityRole="button"
              accessibilityLabel={`View ${company.name}`}
              className="h-[58px] min-w-[104px] items-center justify-center rounded-[14px] border border-border bg-white/95 px-3 py-2 active:opacity-80"
            >
              {logo ? (
                <Image
                  source={logo}
                  contentFit="contain"
                  style={{ width: 84, height: 38 }}
                  accessibilityLabel={company.name}
                />
              ) : (
                <Text numberOfLines={2} className="max-w-[96px] text-center font-t3-bold text-xs text-zinc-900">
                  {company.name}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
