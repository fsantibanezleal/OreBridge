import { useShellLang } from '@fasl-work/caos-app-shell';
import type { ViewState } from './views';

export function AlarmPanel({ s, assetId, assetIds }: { s: ViewState; assetId?: string; assetIds?: ReadonlySet<string> }) {
  const lang = useShellLang();
  if (s.live === null) return null;
  const alarms = s.alarms;
  const events = alarms?.events.filter(event => (!assetId || event.asset_id === assetId) && (!assetIds || assetIds.has(event.asset_id))) ?? [];
  const renderEvent = (event: NonNullable<ViewState['alarms']>['events'][number]) => <article key={event.id} className="ob-inspector-signal">
    <button type="button" onClick={() => s.onSelect(event.asset_id)}>{event.asset_id}</button>
    <strong>{event.active ? (lang === 'es' ? 'Activo según evento' : 'Reported active') : (lang === 'es' ? 'Inactivo según evento' : 'Reported inactive')}</strong>
    <span>{event.message || (lang === 'es' ? 'Sin mensaje' : 'No message')}</span><small>{event.time} · {lang === 'es' ? 'Severidad' : 'Severity'} {event.severity} · {event.quality}</small>
  </article>;
  return <section aria-label={lang === 'es' ? 'Alarmas observadas' : 'Observed alarms'} className="ob-inspector-signals">
    <h3>{lang === 'es' ? 'Alarmas observadas' : 'Observed alarms'}</h3>
    <p className="ob-note">{!alarms ? (lang === 'es' ? 'Fuente de alarmas no disponible.' : 'Alarm source unavailable.') :
      alarms.state === 'unconfigured' ? (lang === 'es' ? 'Suscripción sin configurar.' : 'Alarm subscription not configured.') :
      alarms.state === 'degraded' ? (lang === 'es' ? 'Cobertura degradada. Estado inicial desconocido.' : 'Coverage degraded. Initial state unknown.') :
      alarms.refresh === 'complete' && !alarms.incomplete ? (lang === 'es' ? 'Condiciones retenidas sincronizadas por OPC UA.' : 'Retained conditions synchronized by OPC UA.') :
      alarms.refresh === 'pending' ? (lang === 'es' ? 'Sincronización pendiente. Estado inicial desconocido.' : 'Synchronization pending. Initial state unknown.') :
      (lang === 'es' ? 'Sincronización no disponible. Solo eventos observados.' : 'Synchronization unavailable. Observed events only.')}</p>
    {events.length === 0 && <p>{lang === 'es' ? 'Sin eventos observados en este alcance.' : 'No events observed in this scope.'}</p>}
    {events.slice(0,5).map(renderEvent)}
    {events.length > 5 && <details><summary>{lang === 'es' ? 'Más eventos' : 'More events'} ({events.length - 5})</summary>{events.slice(5).map(renderEvent)}</details>}
  </section>;
}
