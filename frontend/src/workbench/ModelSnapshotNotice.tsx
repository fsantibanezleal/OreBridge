import { useShellLang } from '@fasl-work/caos-app-shell';
import type { Observation } from '../lib/contract.types';
import { modelSnapshotState } from '../engine/model-snapshot';
import type { ViewState } from './views';

export function ModelSnapshotNotice({ inputs, s }: { inputs: Observation[]; s: ViewState }) {
  const lang = useShellLang();
  const state = modelSnapshotState(inputs, s.live, s.plant, s.now);
  const messages = {
    current: { en: 'Inputs match the currently admitted snapshot.', es: 'Las entradas coinciden con la muestra admitida actual.' },
    earlier: { en: 'Earlier model run. Current observations have changed. Run the comparison again to update it.', es: 'Ejecución anterior. Las observaciones actuales cambiaron. Ejecute de nuevo para actualizar la comparación.' },
    unavailable: { en: 'Current inputs are unavailable or invalid. This result is historical.', es: 'Las entradas actuales no están disponibles o no son válidas. Este resultado es histórico.' },
  };
  return <p className="ob-inspector-note" role="status" data-model-snapshot-state={state}>{messages[state][lang]}</p>;
}
