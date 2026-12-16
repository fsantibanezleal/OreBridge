export function requirePreviewIdentity(build, expected) {
  if (typeof expected !== 'string' || !/^[0-9a-f]{40}$/.test(expected)) {
    throw new Error('Expected build must be a full lowercase Git SHA');
  }
  if (build?.sha !== expected) {
    throw new Error(`Preview build mismatch: expected ${expected}, received ${String(build?.sha)}`);
  }
  return expected;
}

export async function readPreviewIdentity(base, expected, fetcher = fetch) {
  const response = await fetcher(`${base.replace(/\/$/, '')}/build.json`, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Preview metadata HTTP ${response.status}`);
  return requirePreviewIdentity(await response.json(), expected);
}
