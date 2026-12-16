import { DocSection, Equation, useFormat } from '@fasl-work/caos-app-shell';
import { P, useT } from '../content/bi';
import { bi } from '../content/plant-doc';
import evidence from '../content/state-filter-evidence.json';

export function StateFilterEvidence() {
  const t = useT();
  const format = useFormat();
  const labels: Record<string, string> = {
    conditional: t('Conditional state filter', 'Filtro de estado condicional'),
    independent: t('Independent-emission filter', 'Filtro de emisión independiente'),
    facd: 'FACD', hgb: 'HGB',
  };
  const percent = (v: number) => format(v, { percent: true, decimals: 2 });
  return <DocSection area="state-filter" title={bi('Fault-state confirmation', 'Confirmación del estado de falla')} refs={['hgb']}>
    <P en="The fresh synthetic holdout compares causal state filters with frozen FACD and HGB on identical supported points. Each filter updates a two-state fault probability from past evidence. The conditional variant also conditions emissions on the previous score bin. The independent variant omits that dependence."
      es="La prueba sintética nueva compara filtros causales con FACD y HGB congelados sobre los mismos puntos admitidos. Cada filtro actualiza una probabilidad de falla con evidencia pasada. La variante condicional incorpora el intervalo del puntaje anterior. La independiente omite esa dependencia." />
    <Equation tex="\\alpha_t(z) \\propto p(s_t\\mid z,s_{t-1})\\sum_{z'}p(z\\mid z')\\alpha_{t-1}(z')"
      caption={t('Forward update for the conditional variant. Missing observations reset the state.', 'Actualización de la variante condicional. Las observaciones ausentes reinician el estado.')} />
    <p>{t(`${evidence.cases} paired scenarios · ${evidence.points.toLocaleString('en-US')} supported points`,
      `${evidence.cases} escenarios pareados · ${evidence.points.toLocaleString('es-CL')} puntos admitidos`)}</p>
    <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th>
      <th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
      <tbody>{evidence.rows.map(row => <tr key={row.id}><td>{labels[row.id]}</td><td>{percent(row.recall)}</td>
        <td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td></tr>)}</tbody></table>
    <P en="The independent filter gained recall and raised false positives relative to the conditional filter. Its preregistered confirmation failed the false-positive comparison. The conditional comparator gained recall over FACD with a paired 95% interval of 0.00503–0.01650 in a secondary analysis. These results do not establish site validity or novelty."
      es="El filtro independiente aumentó sensibilidad y falsas alarmas respecto del condicional. Su confirmación preregistrada falló la comparación de falsas alarmas. El comparador condicional mejoró sensibilidad frente a FACD con intervalo pareado del 95 % de 0,00503–0,01650 en un análisis secundario. Estos resultados no establecen validez en terreno ni novedad." />
    <p><a href={evidence.report}>{t('Per-case report', 'Informe por escenario')}</a> · SHA-256 <code>{evidence.sha256}</code></p>
  </DocSection>;
}
