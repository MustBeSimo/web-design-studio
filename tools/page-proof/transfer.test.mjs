// Unit tests for first-load byte accounting, fed synthetic Chrome DevTools Protocol events.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransferLog } from './transfer.mjs';

const request = (log, requestId, url) => log.requestWillBeSent({ requestId, request: { url } });
const response = (log, requestId, url, headers = {}, extra = {}) =>
  log.responseReceived({ requestId, response: { url, headers, encodedDataLength: 300, ...extra } });

test('an uncompressed response still downloading counts its received bytes when Chrome sends no encoded sizes', () => {
  // The Linux CI failure: data chunks arrived with encodedDataLength 0, and the size update had not.
  const log = createTransferLog();
  request(log, '1', 'https://example.com/film.mp4');
  response(log, '1', 'https://example.com/film.mp4', { 'Content-Type': 'video/mp4' });
  log.dataReceived({ requestId: '1', dataLength: 40000, encodedDataLength: 0 });
  const record = log.record();
  assert.equal(record.bytes, 40300, 'headers plus the 40 KB body received so far');
  assert.equal(record.inFlight, 1);
  assert.equal(record.unmeasured, 0);
});

test('encoded size updates are preferred over decoded lengths when Chrome sends them', () => {
  const log = createTransferLog();
  request(log, '1', 'https://example.com/a.bin');
  response(log, '1', 'https://example.com/a.bin');
  log.dataReceived({ requestId: '1', dataLength: 40000, encodedDataLength: 0 });
  log.dataReceived({ requestId: '1', dataLength: 0, encodedDataLength: 40100 });
  assert.equal(log.record().bytes, 40400);
});

test('a compressed response in flight without encoded sizes is unmeasured, not counted at its decoded size', () => {
  const log = createTransferLog();
  request(log, '1', 'https://example.com/data.json');
  response(log, '1', 'https://example.com/data.json', { 'Content-Encoding': 'gzip' });
  log.dataReceived({ requestId: '1', dataLength: 200000, encodedDataLength: 0 });
  const record = log.record();
  assert.equal(record.bytes, 300, 'only the headers are known');
  assert.equal(record.unmeasured, 1, 'the compressed body is reported as unmeasured');
});

test('a response served from cache adds no transfer even when its data events carry decoded lengths', () => {
  const log = createTransferLog();
  request(log, '1', 'https://example.com/logo.png');
  log.requestServedFromCache({ requestId: '1' });
  response(log, '1', 'https://example.com/logo.png', {}, { encodedDataLength: 0 });
  log.dataReceived({ requestId: '1', dataLength: 12000, encodedDataLength: 0 });
  log.loadingFinished({ requestId: '1', encodedDataLength: 0 });
  const record = log.record();
  assert.equal(record.bytes, 0);
  assert.equal(record.requests, 1, 'the cache hit is still a request');
});

test('a finished response uses its final encoded length; redirects keep their own entry; data URLs are ignored', () => {
  const log = createTransferLog();
  request(log, '1', 'https://example.com/old.css');
  log.requestWillBeSent({ requestId: '1', request: { url: 'https://example.com/new.css' },
    redirectResponse: { url: 'https://example.com/old.css', encodedDataLength: 148 } });
  response(log, '1', 'https://example.com/new.css');
  log.dataReceived({ requestId: '1', dataLength: 5000, encodedDataLength: 0 });
  log.loadingFinished({ requestId: '1', encodedDataLength: 2100 });
  request(log, '2', 'data:image/gif;base64,R0lGOD');
  const record = log.record();
  assert.equal(record.bytes, 2248);
  assert.equal(record.requests, 2);
  assert.deepEqual(record.largest.map(entry => entry.url), ['https://example.com/new.css', 'https://example.com/old.css']);
  assert.equal(record.inFlight, 0);
});

test('network activity and requests awaiting a response are visible to the quiet-window wait', () => {
  let now = 1000;
  const log = createTransferLog({ clock: () => now });
  request(log, '1', 'https://example.com/late.mp4');
  assert.equal(log.awaitingResponse(), 1);
  assert.equal(log.lastActivityAt(), 1000);
  now = 2500;
  response(log, '1', 'https://example.com/late.mp4');
  assert.equal(log.awaitingResponse(), 0);
  assert.equal(log.lastActivityAt(), 2500);
});

test('an uncompressed total never goes backwards when a smaller encoded update arrives late', () => {
  const log = createTransferLog();
  request(log, '1', 'https://example.com/film.mp4');
  response(log, '1', 'https://example.com/film.mp4');
  log.dataReceived({ requestId: '1', dataLength: 40000, encodedDataLength: 0 });
  log.dataReceived({ requestId: '1', dataLength: 0, encodedDataLength: 4096 });
  assert.equal(log.record().bytes, 40300);
});

test('a compressed stream that fails keeps its unmeasured body flagged', () => {
  const log = createTransferLog();
  request(log, '1', 'https://example.com/data.json');
  response(log, '1', 'https://example.com/data.json', { 'content-encoding': 'br' });
  log.dataReceived({ requestId: '1', dataLength: 200000, encodedDataLength: 0 });
  log.loadingFailed({ requestId: '1' });
  const record = log.record();
  assert.equal(record.inFlight, 0);
  assert.equal(record.unmeasured, 1);
});

test('data: and blob: requests are not network activity for the quiet window', () => {
  let now = 1000;
  const log = createTransferLog({ clock: () => now });
  now = 5000;
  request(log, 'local', 'data:image/gif;base64,R0lGOD');
  log.responseReceived({ requestId: 'local', response: { url: 'data:image/gif;base64,R0lGOD', headers: {} } });
  log.dataReceived({ requestId: 'local', dataLength: 40, encodedDataLength: 0 });
  log.loadingFinished({ requestId: 'local', encodedDataLength: 0 });
  assert.equal(log.lastActivityAt(), 1000);
  assert.equal(log.awaitingResponse(), 0);
});
