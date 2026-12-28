import type { Observation, Plant, Stream } from '../lib/contract.types';
import { liveValue } from './model';

// A site mapping must bind these canonical tags to the equivalent physical
// measurements. Check the graph endpoints and units before admitting a tag.
const bindings: Record<string, [string, string, string, string]> = {
  S06:['CR1','SC1','CR1.product','t/h'], S08:['CR2','SC1','CR2.product','t/h'],
  S14:['CY1','BAL','CY1.recycle','t/h'], S15:['CY1','FL1','FL1.feed','t/h'],
  S16:['FL1','FL2','FL1.concentrate','t/h'],
  S19:['FL2','CTH','FL2.concentrate','t/h'], S20:['CTH','FIL','CTH.underflow','t/h'],
  S22:['FL1','TTH','FL1.tailings','t/h'], S23:['FL2','TTH','FL2.tailings','t/h'],
  S24:['TTH','TSF','TTH.underflow','t/h'], S28:['PU2','PWT','PU2.flow','m3/h'],
  S29:['MWT','PWT','MWT.flow','m3/h'], S40:['EW1','CAT','CAT.production','t/h'],
};

export function streamTag(stream: Stream, plant: Plant): string | null {
  if (plant.provenance === 'operator_supplied_unverified') {
    const tags = plant.tags.filter(tag => tag.tag_id === stream.observation_tag);
    return tags.length === 1 && tags[0].unit === stream.unit
      && [stream.source, stream.target].includes(tags[0].asset_id) ? tags[0].tag_id : null;
  }
  const binding = bindings[stream.id];
  if (!binding || binding[0] !== stream.source || binding[1] !== stream.target || binding[3] !== stream.unit) return null;
  const tags = plant.tags.filter(tag => tag.tag_id === binding[2]);
  return tags.length === 1 && tags[0].unit === binding[3] &&
    (tags[0].asset_id === stream.source || tags[0].asset_id === stream.target) ? tags[0].tag_id : null;
}

export function streamObservation(stream: Stream, plant: Plant, live: Observation[], now: number):
  { value: number; tag: string; time: string; basis: 'source' | 'server' } | null {
  const tag = streamTag(stream, plant);
  const rows = tag ? live.filter(row => row.tag_id === tag) : [];
  if (rows.length !== 1) return null;
  const row = rows[0], value = liveValue(row, now, plant);
  const time = row.freshness_basis === 'server' ? row.server_time : row.source_time;
  return value === null || !time ? null : { value, tag: row.tag_id, time, basis: row.freshness_basis };
}
