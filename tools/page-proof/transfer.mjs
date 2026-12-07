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

  // An uncompressed body's received bytes equal its wire bytes, and encoded updates can arrive
  // late and partial, so take the larger. A compressed body counts only its encoded bytes.
  const bytesOf = (entry) => {
    if (entry.final != null) return entry.final;
    if (entry.cached) return 0;
    const body = entry.compressed ? entry.encoded : Math.max(entry.encoded, entry.decoded);
    return entry.headers + body;
  };
  const bodyUnmeasured = (entry) => !entry.cached && entry.compressed && entry.encoded === 0 && entry.decoded > 0;

  return {
    requestWillBeSent(e) {
      // data: and blob: requests are not network activity and must not hold the quiet window open.
      if (e.redirectResponse && isHttp(e.redirectResponse.url)) {
        touch();
        entries.set(`${e.requestId}#redirect${++redirects}`, { url: e.redirectResponse.url, final: e.redirectResponse.encodedDataLength ?? 0 });
      }
      if (isHttp(e.request?.url)) {
        touch();
        entries.set(e.requestId, { url: e.request.url, final: null, cached: false, compressed: false, headers: 0, encoded: 0, decoded: 0, unmeasured: false });
        awaiting.add(e.requestId);
      } else {
        entries.delete(e.requestId);
        awaiting.delete(e.requestId);
      }
    },
    requestServedFromCache(e) {
      const entry = entries.get(e.requestId);
      if (entry) entry.cached = true;
    },
    responseReceived(e) {
      const entry = entries.get(e.requestId);
      if (!entry) return;
      touch();
      awaiting.delete(e.requestId);
      entry.headers = e.response?.encodedDataLength ?? 0;
      entry.compressed = compressed(e.response?.headers);
      if (e.response?.fromDiskCache || e.response?.fromPrefetchCache) entry.cached = true;
    },
    dataReceived(e) {
      const entry = entries.get(e.requestId);
      if (!entry || entry.final != null) return;
      touch();
      entry.encoded += e.encodedDataLength ?? 0;
      entry.decoded += e.dataLength ?? 0;
    },
    loadingFinished(e) {
      const entry = entries.get(e.requestId);
      if (!entry) return;
      touch();
      awaiting.delete(e.requestId);
      entry.final = entry.cached ? 0 : e.encodedDataLength ?? bytesOf(entry);
    },
    loadingFailed(e) {
      const entry = entries.get(e.requestId);
      if (!entry) return;
      touch();
      awaiting.delete(e.requestId);
      if (entry.final == null) {
        entry.unmeasured = bodyUnmeasured(entry);
        entry.final = bytesOf(entry);
      }
    },
    lastActivityAt: () => activity,
    awaitingResponse: () => awaiting.size,
    record() {
      const list = [...entries.values()].map((entry) => ({ entry, bytes: bytesOf(entry) }));
      return {
        bytes: list.reduce((sum, item) => sum + item.bytes, 0),
        requests: list.length,
        inFlight: list.filter(({ entry }) => entry.final == null).length,
        unmeasured: list.filter(({ entry }) => entry.unmeasured || (entry.final == null && bodyUnmeasured(entry))).length,
        largest: list.filter((item) => item.bytes > 0).sort((a, b) => b.bytes - a.bytes).slice(0, 5)
          .map(({ entry, bytes }) => ({ url: entry.url, bytes })),
      };
    },
  };
}
