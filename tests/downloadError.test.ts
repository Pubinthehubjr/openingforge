/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BookError } from '../src/book/appBook';
import { ServerError, downloadError } from '../src/book/downloadError';
import { feedbackText } from '../src/lib/feedback';

test('technical download errors become plain words', () => {
  const offline = 'No connection. Check your internet, then try again.';
  for (const text of [
    'java.net.UnknownHostException: Unable to resolve host "github.com": No address associated with hostname',
    'Network request failed',
    'fetch failed: The Internet connection appears to be offline.',
    'A server with the specified hostname could not be found.',
    'The network connection was lost.',
    'java.net.SocketException: Software caused connection abort',
    'java.net.ConnectException: Failed to connect to github.com/140.82.121.3:443',
    'unexpected end of stream on https://github.com/...',
  ]) assert.equal(downloadError(new Error(text)), offline, text);
  for (const text of ['The request timed out.', 'java.net.SocketTimeoutException: timeout', 'Connection timed out']) {
    assert.match(downloadError(new Error(text)), /too slow/, text);
  }
  assert.match(downloadError(new Error('write failed: ENOSPC (No space left on device)')), /out of space/);
  assert.match(downloadError(new ServerError(503)), /not available right now/);
  assert.match(downloadError(new Error('Unable to download a file. Response status code: 404')), /not available right now/);
  assert.equal(downloadError(new BookError('Not enough free space. The book needs about 290 MB free.')), 'Not enough free space. The book needs about 290 MB free.');
});

test('anything unknown gives no technical detail', () => {
  for (const e of [new Error('java.lang.IllegalStateException: x'), 'odd', undefined]) {
    assert.equal(downloadError(e), 'Something went wrong with the download. Try again.');
  }
});

test('feedback carries the version and phone', () => {
  assert.equal(feedbackText('  Hi \n', '0.1.2 · Test version 1', 'Pixel 8, Android 15'), 'OpeningForge feedback\n\nHi\n\nVersion 0.1.2 · Test version 1\nPixel 8, Android 15');
});
