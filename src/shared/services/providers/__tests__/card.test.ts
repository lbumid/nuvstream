import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Addon } from '../../addons/store.ts';
import type { CatalogPlugin, InstalledPlugin, ProviderInfo } from '../../plugins/types.ts';
import { addonCard, iconAddress, installableCard, installedCard } from '../card.ts';

const info = (name: string, lang: string, types: string[]): ProviderInfo => ({ name, lang, types, hasMainPage: true });

const plugin = (changes: Partial<InstalledPlugin> = {}) =>
  ({ id: 'p', name: 'Plugin', origin: 'cloudstream', version: '2', enabled: true, status: 'ready', lastError: null, ...changes }) as InstalledPlugin;

const entry = (changes: Partial<CatalogPlugin> = {}) =>
  ({ id: 'p', name: 'Plugin', origin: 'nuvio', version: '2', language: 'en', types: ['movie', 'tv'], tvTypes: [], iconUrl: null, ...changes }) as CatalogPlugin;

const addon = (changes: Partial<Addon> = {}) =>
  ({
    name: 'Extra',
    manifestUrl: 'https://addon.test/SECRET-KEY/manifest.json?token=SECRET',
    logo: 'https://addon.test/logo.png',
    lastError: null,
    manifest: {
      types: ['movie', 'series', 'tv'],
      resources: [{ name: 'stream' }, { name: 'subtitles' }],
      catalogs: [{}],
    },
    ...changes,
  }) as Addon;

test('an installed Nuvio plugin', () => {
  const card = installedCard(plugin({ origin: 'nuvio' }), entry({ iconUrl: 'https://cdn.test/i.png' }), 'Repo', 96);
  assert.deepEqual(card, {
    name: 'Plugin',
    icon: 'https://cdn.test/i.png',
    meta: 'Nuvio · Repo · en · v2',
    offers: 'Movies, Series',
    error: null,
  });
});

test('what is unknown is left out', () => {
  const card = installedCard(plugin({ lastError: 'Broke' }), null, null, 96);
  assert.equal(card.meta, 'CloudStream · v2');
  assert.equal(card.offers, '');
  assert.equal(card.icon, null);
  assert.equal(card.error, 'Broke');
});

test('a newer version in the repository is an update', () => {
  assert.match(installedCard(plugin(), entry({ version: '3' }), null, 96).meta, /update available$/);
  assert.match(installedCard(plugin({ status: 'update' }), null, null, 96).meta, /update available$/);
});

test('several providers join their languages and types and are counted', () => {
  const providers = [info('One', 'en', ['Movie', 'TvSeries']), info('Two', 'fr', ['Movie', 'AsianDrama'])];
  const card = installedCard(plugin({ providers, disabledProviders: ['Two'] }), null, null, 96);
  assert.equal(card.meta, 'CloudStream · en, fr · v2');
  assert.equal(card.offers, 'Movies, Series, Asian drama · 1 of 2 providers on');
  assert.match(installedCard(plugin({ providers, enabled: false }), null, null, 96).offers, /· 2 providers$/);
});

test('one provider is not counted', () => {
  const card = installedCard(plugin({ providers: [info('One', 'en', ['Live'])] }), null, null, 96);
  assert.equal(card.offers, 'Live TV');
});

test('an installable entry prefers CloudStream types', () => {
  const card = installableCard(entry({ origin: 'cloudstream', tvTypes: ['AnimeMovie', 'Anime', 'Custom'] }), 'Repo', 96);
  assert.equal(card.meta, 'CloudStream · Repo · en · v2');
  assert.equal(card.offers, 'Anime movies, Anime, Custom');
});

test('an add-on shows its host only', () => {
  const card = addonCard(addon(), 96);
  assert.equal(card.meta, 'Add-on · addon.test');
  assert.equal(card.offers, 'Movies, Series, Live TV · Streams, Subtitles, Catalogs');
  assert.ok(!JSON.stringify(card).includes('SECRET'));
});

test('an add-on without a manifest is for subtitles', () => {
  assert.equal(addonCard(addon({ manifest: null, logo: null }), 96).offers, 'Subtitles');
});

test('icon size marks are filled in as CloudStream does', () => {
  assert.equal(iconAddress('https://cdn.test/i?s=%size%&e=%exact_size%', 116), 'https://cdn.test/i?s=128&e=116');
  assert.equal(iconAddress('https://cdn.test/%size%', 8), 'https://cdn.test/16');
  assert.equal(iconAddress('https://cdn.test/%size%', 2000), 'https://cdn.test/512');
});

test('only http and https icons are shown', () => {
  assert.equal(iconAddress('http://cdn.test/i.png', 96), 'http://cdn.test/i.png');
  for (const address of [null, '', 'file:///data/i.png', 'data:image/png;base64,AA', '/i.png', 'https:///']) {
    assert.equal(iconAddress(address, 96), null);
  }
});
