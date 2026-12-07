// First-load byte accounting from Chrome DevTools Protocol Network events.
//
// Chrome reports a chunk's data and its encoded (wire) size in separate dataReceived events,
// and the size updates can arrive late or batched, so a response still downloading may show
// decoded bytes without encoded ones. This log counts, per HTTP(S) request:
//   - a finished response: its final encodedDataLength;
//   - a cache hit: nothing;
//   - in flight: header bytes plus encoded body bytes when Chrome has reported them;
//     otherwise, for an uncompressed body, the bytes received (equal to wire bytes); a
//     compressed body without encoded sizes is counted as unmeasured, not at decoded size.
// A redirect reuses its request ID, so its response keeps a separate, finished entry.

const isHttp = (url) => /^https?:/i.test(url ?? '');
const compressed = (headers = {}) => Object.entries(headers)
  .some(([name, value]) => name.toLowerCase() === 'content-encoding' && !/^\s*identity\s*$/i.test(String(value)));

export function createTransferLog({ clock = Date.now } = {}) {
  const entries = new Map();
  const awaiting = new Set();
  let redirects = 0;
  let activity = clock();
  const touch = () => { activity = clock(); };

  const bytesOf = (entry) => {
    if (entry.final != null) return entry.final;
    if (entry.cached) return 0;
    const body = entry.encoded > 0 ? entry.encoded : entry.compressed ? 0 : entry.decoded;
    return entry.headers + body;
  };

  return {
    requestWillBeSent(e) {
      touch();
      if (e.redirectResponse && isHttp(e.redirectResponse.url)) {
        entries.set(`${e.requestId}#redirect${++redirects}`, { url: e.redirectResponse.url, final: e.redirectResponse.encodedDataLength ?? 0 });
      }
      if (isHttp(e.request?.url)) {
        entries.set(e.requestId, { url: e.request.url, final: null, cached: false, compressed: false, headers: 0, encoded: 0, decoded: 0 });
        awaiting.add(e.requestId);
      }
    },
    requestServedFromCache(e) {
      const entry = entries.get(e.requestId);
      if (entry) entry.cached = true;
    },
    responseReceived(e) {
      touch();
      awaiting.delete(e.requestId);
      const entry = entries.get(e.requestId);
      if (!entry) return;
      entry.headers = e.response?.encodedDataLength ?? 0;
      entry.compressed = compressed(e.response?.headers);
      if (e.response?.fromDiskCache || e.response?.fromPrefetchCache) entry.cached = true;
    },
    dataReceived(e) {
      touch();
      const entry = entries.get(e.requestId);
      if (!entry || entry.final != null) return;
      entry.encoded += e.encodedDataLength ?? 0;
      entry.decoded += e.dataLength ?? 0;
    },
    loadingFinished(e) {
      touch();
      awaiting.delete(e.requestId);
      const entry = entries.get(e.requestId);
      if (entry) entry.final = entry.cached ? 0 : e.encodedDataLength ?? bytesOf(entry);
    },
    loadingFailed(e) {
      touch();
      awaiting.delete(e.requestId);
      const entry = entries.get(e.requestId);
      if (entry && entry.final == null) entry.final = bytesOf(entry);
    },
    lastActivityAt: () => activity,
    awaitingResponse: () => awaiting.size,
    record() {
      const list = [...entries.values()].map((entry) => ({ entry, bytes: bytesOf(entry) }));
      return {
        bytes: list.reduce((sum, item) => sum + item.bytes, 0),
        requests: list.length,
        inFlight: list.filter(({ entry }) => entry.final == null).length,
        unmeasured: list.filter(({ entry }) => entry.final == null && !entry.cached && entry.compressed && entry.encoded === 0 && entry.decoded > 0).length,
        largest: list.filter((item) => item.bytes > 0).sort((a, b) => b.bytes - a.bytes).slice(0, 5)
          .map(({ entry, bytes }) => ({ url: entry.url, bytes })),
      };
    },
  };
}
