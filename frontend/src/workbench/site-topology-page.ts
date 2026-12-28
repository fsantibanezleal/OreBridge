/** Keep the selected stream visible without loading every off-page connection. */
export function siteTopologyPage(ids: readonly string[], page: number, size: number,
  stream: { source: string; target: string } | undefined): { ids: string[]; pinned: Set<string> } {
  const visible = ids.slice(page * size, (page + 1) * size);
  const pinned = new Set<string>();
  if (stream && (visible.includes(stream.source) || visible.includes(stream.target))) {
    for (const id of [stream.source, stream.target]) {
      if (!visible.includes(id) && ids.includes(id)) { visible.push(id); pinned.add(id); }
    }
  }
  return { ids:visible, pinned };
}
