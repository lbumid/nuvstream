import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  linkLabel,
  readLink,
  readShortCodeTarget,
  repositoryRedirect,
  shortenLinks,
  splitLinks,
} from '../repository-link.ts';
import { PluginManagerError } from '../types.ts';

const addresses = (text: string) => {
  const link = readLink(text);
  assert.equal(link.kind, 'addresses', text);
  return link.kind === 'addresses' ? link.urls : [];
};
const isCode = (code: string) => (err: unknown) => err instanceof PluginManagerError && err.code === code;

describe('C2.1 link forms', () => {
  it('tries a full address as it is, then the usual files', () => {
    assert.deepEqual(addresses(' HTTPS://Host.test/repo.json '), ['https://host.test/repo.json']);
    assert.deepEqual(addresses('host.test/addons/?key=1#top'), [
      'https://host.test/addons/?key=1#top',
      'https://host.test/addons/manifest.json?key=1',
      'https://host.test/addons/repo.json?key=1',
    ]);
    assert.deepEqual(addresses('http://host.test'), [
      'http://host.test/',
      'http://host.test/manifest.json',
      'http://host.test/repo.json',
    ]);
  });

  it('turns a GitHub project page into its manifest files', () => {
    const urls = [
      'https://raw.githubusercontent.com/user/repo/HEAD/manifest.json',
      'https://raw.githubusercontent.com/user/repo/HEAD/repo.json',
    ];
    assert.deepEqual(addresses('https://github.com/user/repo'), urls);
    assert.deepEqual(addresses('github.com/user/repo.git/'), urls);
    assert.deepEqual(addresses('cloudstreamrepo://github.com/user/repo'), urls);
  });

  it('unwraps CloudStream links', () => {
    for (const link of [
      'cloudstreamrepo://host.test/repo.json',
      'CloudStreamRepo://https://host.test/repo.json',
      'cloudstreamrepo://https//host.test/repo.json',
      'cloudstreamrepo://https%3A%2F%2Fhost.test%2Frepo.json',
      'https://cs.repo/?https://host.test/repo.json',
      'https://cs.repo/?https%3A%2F%2Fhost.test%2Frepo.json',
      'cs.repo/?host.test/repo.json',
      'https://cs.repo/?cloudstreamrepo://host.test/repo.json',
    ]) {
      assert.deepEqual(addresses(link), ['https://host.test/repo.json'], link);
    }
  });

  it('reads short codes and what they lead to', () => {
    assert.deepEqual(readLink('abc-1_x'), { kind: 'short-code', url: 'https://cutt.ly/abc-1_x' });
    assert.deepEqual(readLink('!abc'), { kind: 'short-code', url: 'https://py.md/abc' });
    assert.deepEqual(readShortCodeTarget('https://cutt.ly/abc', 'https://host.test/repo.json'), [
      'https://host.test/repo.json',
    ]);
    for (const target of ['https://cutt.ly/', 'https://www.cutt.ly/404']) {
      assert.throws(() => readShortCodeTarget('https://cutt.ly/abc', target), isCode('SHORT_CODE_NOT_FOUND'));
    }
  });

  it('refuses anything else without repeating it', () => {
    for (const text of ['', '!', 'two words', 'ftp://host.test/repo.json', 'cloudstreamrepo://', 'a/b?key=secret']) {
      assert.throws(
        () => readLink(text),
        (err: unknown) => isCode('INVALID_URL')(err) && !(err as Error).message.includes('secret'),
        text,
      );
    }
  });

  it('splits pasted text into links', () => {
    assert.deepEqual(splitLinks(' a.test/x,\r\nb.test/y?l=1,2 ,, a.test/x\n'), ['a.test/x', 'b.test/y?l=1,2']);
  });

  it('names a link by file and host only', () => {
    assert.equal(linkLabel('https://user:pw@host.test/token/list.json?key=1'), 'list.json (host.test)');
    assert.equal(linkLabel('https://cs.repo/?host.test'), 'host.test');
    assert.equal(
      shortenLinks('Failed to fetch https://host.test/a/repo.json?key=1: offline'),
      'Failed to fetch repo.json (host.test): offline',
    );
  });

  it('sends links that open the app to the extensions screen, and leaves other paths', () => {
    for (const path of ['cloudstreamrepo://host.test/r.json?a=%2F&b=1', 'https://cs.repo/?https://host.test/r.json']) {
      const redirected = repositoryRedirect(path, 5);
      const url = new URL(redirected, 'app://app');
      assert.equal(url.pathname, '/all-extensions');
      assert.equal(url.searchParams.get('at'), '5');
      // The router decodes once more than the query parser.
      assert.equal(decodeURIComponent(url.searchParams.get('add')!), path);
    }
    for (const path of ['/library?key=1', 'nuvstream://settings', 'https://cs.repository.test/x', '\ud800']) {
      assert.equal(repositoryRedirect(path, 5), path);
    }
    assert.equal(repositoryRedirect('cloudstreamrepo://\ud800', 5), 'cloudstreamrepo://\ud800');
  });
});
