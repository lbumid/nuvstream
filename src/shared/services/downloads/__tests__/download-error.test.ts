import assert from 'node:assert/strict';
import { test } from 'node:test';

import { downloadErrorText } from '../download-error.ts';

test('a status code becomes a sentence, however the request reported it', () => {
  const refused = 'The source refused the download.';
  assert.equal(downloadErrorText('HTTP 403'), refused);
  assert.equal(downloadErrorText('HTTP 401'), refused);
  assert.equal(
    downloadErrorText("Call to function 'x' has been rejected.\n→ Caused by: response has status: 403"),
    refused,
  );
  assert.equal(downloadErrorText('HTTP 404'), 'The link has expired.');
  assert.equal(downloadErrorText('response has status: 410'), 'The link has expired.');
  assert.equal(downloadErrorText('response has status: 503'), "The source's server is having trouble.");
  assert.equal(downloadErrorText('HTTP 429'), 'The source is getting too many requests. Try again later.');
  assert.equal(downloadErrorText('HTTP 418'), 'The source returned an error (418).');
});

test('storage and connection failures are named', () => {
  const space = 'Not enough free storage space.';
  assert.equal(downloadErrorText('write failed: ENOSPC (No space left on device)'), space);
  assert.equal(downloadErrorText(space), space);
  for (const error of ['Network request failed', 'Unable to resolve host "cdn.example"', 'timeout', 'Connection reset']) {
    assert.equal(downloadErrorText(error), 'The connection failed. Check your internet and try again.');
  }
});

test("the app's own messages are kept, and anything else is not shown", () => {
  for (const error of [
    'DRM-protected streams cannot be downloaded.',
    'Live streams cannot be downloaded.',
    'This HLS playlist uses variables, which cannot be downloaded.',
    'The server did not return a valid HLS playlist.',
    'The HLS playlist has no video segments.',
    'The DASH manifest does not say how long the video is.',
    'Unsupported DASH template: $Time$',
  ]) {
    assert.equal(downloadErrorText(error), error);
  }
  assert.equal(downloadErrorText('java.lang.IllegalStateException at https://cdn.example/403?t=1'), 'The download failed.');
});
