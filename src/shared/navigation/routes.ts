import type { Href } from 'expo-router';

import type { MediaType } from '@/shared/services/metadata/catalog.types';

/** Every route the app navigates to. Do not write route strings anywhere else. */
export const routes = {
  home: () => '/' as Href,
  details: (type: MediaType, id: number) => `/details/${type}/${id}` as Href,
  /** `provider` names one of several providers of the extension. */
  extensionDetails: (pluginId: string, url: string, title: string, provider?: string | null): Href => ({
    pathname: '/details/[type]/[id]',
    params: { type: 'extension', id: pluginId, url, title, ...(provider ? { provider } : {}) },
  }),
  /** A title from an add-on's catalog. Only the add-on's id goes in, never its address. */
  addonTitle: (addonId: string, itemType: string, itemId: string, title: string): Href => ({
    pathname: '/details/[type]/[id]',
    params: { type: 'addon', id: addonId, itemType, itemId, title },
  }),
  addonCatalog: (addonId: string, catalogType: string, catalogId: string, title: string): Href => ({
    pathname: '/catalog/[type]/[id]',
    params: { type: 'addon', id: addonId, catalogType, catalogId, title },
  }),
  catalog: (type: MediaType, section: string, title: string): Href => ({
    pathname: '/catalog/[type]/[id]',
    params: { type, id: section, title },
  }),
  genre: (id: string, title: string): Href => ({
    pathname: '/catalog/[type]/[id]',
    params: { type: 'genre', id, title },
  }),
  /** One repository with its providers, installed and not installed. */
  repository: (url: string): Href => ({ pathname: '/repository', params: { url } }),
  lists: () => '/lists' as Href,
  list: (id: string, title: string): Href => ({
    pathname: '/catalog/[type]/[id]',
    params: { type: 'list', id, title },
  }),
  person: (id: number) => `/person/${id}` as Href,
  personAll: (id: number) => `/person/${id}/all` as Href,
  company: (id: number) => `/company/${id}` as Href,
  player: () => '/player' as Href,
  downloads: (key: string): Href => ({ pathname: '/library', params: { key } }),
};
