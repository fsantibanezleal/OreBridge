import type { Observation, Plant, Stream } from '../lib/contract.types';
import { formatValue } from './model';
import { streamObservation, streamTag } from './stream-evidence';

/** Live evidence is always separate from the authored graph rate. */
export function StreamObservation({ stream, plant, live, now, lang }: {
  stream: Stream; plant: Plant; live: Observation[]; now: number; lang: string;
}) {
  const reading = streamObservation(stream, plant, live, now);
  const tag = streamTag(stream, plant);
  return <span className="ob-stream-observation" data-stream-observation={stream.id}
    data-state={reading ? 'available' : 'unavailable'}>
    {reading ? <>
      <strong>{formatValue(reading.value, lang)} {stream.unit}</strong>
      <small>{reading.tag} · {reading.basis === 'server' ? (lang === 'es' ? 'hora del servidor' : 'server time') : (lang === 'es' ? 'hora de origen' : 'source time')}</small>
      <time dateTime={reading.time}>{new Date(reading.time).toLocaleString(lang)}</time>
    </> : <>
      <strong>{lang === 'es' ? 'Sin medición válida' : 'No valid measurement'}</strong>
      <small>{tag ?? (lang === 'es' ? 'Sin vínculo de corriente' : 'No stream binding')}</small>
    </>}
  </span>;
}
