/** Installed only by the local acceptance harness. No credentials or payloads are retained. */
export function installLiveTiming({ gateway }) {
  const target = new URL('/api/observations', gateway);
  const state = { enabled: false, samples: [], dropped: 0 };
  window.__orebridgeLiveTiming = state;
  const pending = [];
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    const input = args[0];
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== target.origin || url.pathname !== target.pathname || !response.ok) return response;
    const json = response.json.bind(response);
    response.json = async () => {
      const start = performance.now();
      const data = await json();
      const end = performance.now();
      const value = data?.records?.find(record => record.tag_id === 'FL1.feed' && record.quality === 'good')?.value;
      if (state.enabled && Number.isFinite(value)) {
        if (pending.length >= 128) { pending.shift(); state.dropped++; }
        pending.push({ expected: value.toLocaleString('en', { maximumFractionDigits: 2 }),
          jsonAwaitMs: end - start, parsedAt: end });
      }
      return data;
    };
    return response;
  };
  new MutationObserver(() => {
    if (!state.enabled || !pending.length) return;
    const card = [...document.querySelectorAll('.ob-asset-card')]
      .find(element => element.textContent?.includes('FL1 ·'));
    const value = card?.querySelector('b')?.textContent?.trim().split(/\s+/)[0];
    const index = pending.findIndex(item => item.expected === value);
    if (index < 0) return;
    const now = performance.now();
    const [item] = pending.splice(index, 1);
    // Earlier values may have been superseded before reaching the DOM.
    state.dropped += index;
    pending.splice(0, index);
    if (state.samples.length < 4096) state.samples.push({ jsonAwaitMs: item.jsonAwaitMs, commitAfterJsonMs: now - item.parsedAt });
    else state.dropped++;
  }).observe(document, { subtree: true, childList: true, characterData: true });
}
