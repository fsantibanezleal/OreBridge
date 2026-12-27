import { DocSection, Equation, useFormat } from '@fasl-work/caos-app-shell';
import { P, useT } from '../content/bi';
import { bi } from '../content/plant-doc';
import evidence from '../content/state-filter-evidence.json';
import confirmation from '../content/conditional-confirmation.json';
import stacked from '../content/stacked-fault-evidence.json';
import temporal from '../content/temporal-detector-evidence.json';
import transition from '../content/discriminative-transition.json';
import peer from '../content/aligned-peer-change.json';
import structured from '../content/structured-innovation.json';
import runlength from '../content/runlength-evidence.json';
import tree from '../content/tree-coupled-faults.json';

export function StateFilterEvidence() {
  const t = useT();
  const format = useFormat();
  const labels: Record<string, string> = {
    candidate: t('Candidate', 'Candidato'), conditional: t('Conditional state filter', 'Filtro de estado condicional'),
    independent: t('Independent-emission filter', 'Filtro de emisión independiente'),
    facd: 'FACD', hgb: 'HGB', stack: t('Causal stack', 'Ensamble causal'),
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
    <h3>{t('Prospective conditional confirmation', 'Confirmación prospectiva del filtro condicional')}</h3>
    <P en="The fresh holdout rejected confirmation. The paired recall interval crossed the -0.005 noninferiority margin and the false-positive difference interval crossed zero. The observed improvement in false alarms is not established at the required confidence level."
      es="La prueba nueva rechazó la confirmación. El intervalo pareado de sensibilidad cruzó el margen de no inferioridad de -0,005 y el intervalo de falsas alarmas cruzó cero. La mejora observada no se establece al nivel de confianza requerido." />
    <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th><th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
      <tbody>{confirmation.rows.map(row => <tr key={row.id}><td>{labels[row.id]}</td><td>{percent(row.recall)}</td>
        <td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td></tr>)}</tbody></table>
    <p>{t('Paired 95% recall difference', 'Diferencia pareada de sensibilidad al 95 %')} · [{confirmation.recallCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
    <p>{t('Paired 95% FPR difference', 'Diferencia pareada de FPR al 95 %')} · [{confirmation.fprCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
    <p><a href={confirmation.report}>{t('Prospective per-case report', 'Informe prospectivo por escenario')}</a> · SHA-256 <code>{confirmation.sha256}</code></p>
    <h3>{t('Causal stack experiment', 'Experimento de ensamblado causal')}</h3>
    <P en="The discriminative stack reduced false alarms relative to the conditional filter. It failed the preregistered recall comparison against the independent filter and the latency limit. It is not an accepted production detector."
      es="El ensamblado discriminativo redujo las falsas alarmas frente al filtro condicional. Incumplió la comparación de sensibilidad con el filtro independiente y el límite de latencia. No es un detector aceptado para producción." />
    <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th><th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
      <tbody>{stacked.rows.map(row => <tr key={row.id}><td>{labels[row.id]}</td><td>{percent(row.recall)}</td>
        <td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td></tr>)}</tbody></table>
    <p>p95 · {format(stacked.p95, { decimals: 2 })} ms · {t('Paired recall difference', 'Diferencia pareada de sensibilidad')} · [{stacked.independentCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
    <p><a href={stacked.report}>{t('Stack per-case report', 'Informe del ensamblado por escenario')}</a> · SHA-256 <code>{stacked.sha256}</code></p>
    <section>
      <h3>{t('Run-length evidence experiment', 'Experimento de duración de segmento')}</h3>
      <P en="A bounded Bayesian run-length model tracked changes in score distributions. The candidate failed paired recall, false-positive and latency limits. It remains research-only."
        es="Un modelo bayesiano acotado de duración siguió cambios en la distribución de puntajes. El candidato falló los límites de sensibilidad pareada, falsos positivos y latencia. Sigue siendo solo investigación." />
      <p>{t(`${runlength.cases} paired scenarios per arm`, `${runlength.cases} escenarios pareados por método`)}</p>
      <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th>
        <th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
        <tbody>{runlength.rows.map(row => <tr key={row.id}>
          <td>{row.id === 'runlength' ? t('Run-length evidence', 'Evidencia de duración') : labels[row.id]}</td>
          <td>{percent(row.recall)}</td><td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td>
        </tr>)}</tbody></table>
      <p>p95 · {format(runlength.p95, { decimals: 2 })} ms · {t('Paired 95% recall difference vs conditional HMM', 'Diferencia pareada de sensibilidad al 95 % frente al HMM condicional')}
        {' '}· [{runlength.recallCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
      <p><a href={runlength.report}>{t('Per-case report', 'Informe por escenario')}</a> · SHA-256 <code>{runlength.sha256}</code></p>
    </section>
    <section>
      <h3>{t('Structured innovation experiment', 'Experimento de innovación estructurada')}</h3>
      <P en="A healthy-trained transition model projects causal sensor-offset signatures. The candidate failed the paired recall comparison against conditional HMM despite meeting the resource limit. It remains research-only."
        es="Un modelo de transición entrenado con datos saludables proyecta firmas causales de sesgo. El candidato falló la comparación pareada de sensibilidad frente al HMM condicional aunque cumplió el límite de recursos. Sigue siendo solo investigación." />
      <p>{t(`${structured.cases} paired scenarios per arm`, `${structured.cases} escenarios pareados por método`)}</p>
      <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th>
        <th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
        <tbody>{structured.rows.map(row => <tr key={row.id}>
          <td>{row.id === 'structured' ? t('Structured innovation', 'Innovación estructurada') : labels[row.id]}</td>
          <td>{percent(row.recall)}</td><td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td>
        </tr>)}</tbody></table>
      <p>p95 · {format(structured.p95, { decimals: 2 })} ms · {t('Paired 95% recall difference vs conditional HMM', 'Diferencia pareada de sensibilidad al 95 % frente al HMM condicional')}
        {' '}· [{structured.recallCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
      <p><a href={structured.report}>{t('Per-case report', 'Informe por escenario')}</a> · SHA-256 <code>{structured.sha256}</code></p>
    </section>
    <section>
      <h3>{t('Aligned peer change experiment', 'Experimento de cambios entre pares alineados')}</h3>
      <P en="Causal peer-load estimates and step/ramp scores were combined with the conditional filter. The candidate failed paired recall against that filter and exceeded the 10 ms latency limit. It remains research-only."
        es="Las estimaciones causales de carga entre pares y los puntajes de escalón y rampa se combinaron con el filtro condicional. El candidato falló la sensibilidad pareada frente a ese filtro y superó el límite de 10 ms. Sigue siendo solo investigación." />
      <p>{t(`${peer.cases} paired scenarios per arm`, `${peer.cases} escenarios pareados por método`)}</p>
      <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th>
        <th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
        <tbody>{peer.rows.map(row => <tr key={row.id}><td>{row.id === 'peer' ? t('Aligned peer filter', 'Filtro de pares alineados') : labels[row.id]}</td>
          <td>{percent(row.recall)}</td><td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td>
        </tr>)}</tbody></table>
      <p>p95 · {format(peer.p95, { decimals: 2 })} ms · {t('Paired 95% recall difference vs conditional HMM', 'Diferencia pareada de sensibilidad al 95 % frente al HMM condicional')}
        {' '}· [{peer.recallCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
      <p><a href={peer.report}>{t('Per-case report', 'Informe por escenario')}</a> · SHA-256 <code>{peer.sha256}</code></p>
    </section>
    <section>
      <h3>{t('Tree-coupled fault experiment', 'Experimento de fallas acopladas en árbol')}</h3>
      <P en="A joint fault prior couples the conditional HMM channels through exact tree inference. The paired recall interval against conditional HMM reached zero, so the candidate failed its acceptance gate despite passing the resource limits."
        es="Una distribución conjunta acopla los canales del HMM condicional mediante inferencia exacta en árbol. El intervalo pareado de sensibilidad frente al HMM incluyó cero, por lo que el candidato no cumplió la aceptación aunque pasó los límites de recursos." />
      <p>{t(`${tree.cases} paired scenarios per arm`, `${tree.cases} escenarios pareados por método`)}</p>
      <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th>
        <th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
        <tbody>{tree.rows.map(row => <tr key={row.id}>
          <td>{row.id === 'tree' ? t('Tree-coupled filter', 'Filtro acoplado en árbol') : labels[row.id]}</td>
          <td>{percent(row.recall)}</td><td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td>
        </tr>)}</tbody></table>
      <p>p95 · {format(tree.p95, { decimals: 2 })} ms ·
        {' '}{t('Paired 95% recall difference vs conditional HMM', 'Diferencia pareada de sensibilidad al 95 % frente al HMM condicional')}
        {' '}· [{tree.recallCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
      <p><a href={tree.report}>{t('Per-case report', 'Informe por escenario')}</a> · SHA-256 <code>{tree.sha256}</code></p>
    </section>
    <section>
      <h3>{t('Discriminative transition experiment', 'Experimento de transición discriminativa')}</h3>
      <P en="Continuous classifier scores drive a causal state transition. The candidate reduced false alerts against conditional HMM but failed the paired recall gate against both conditional HMM and FACD. It remains research-only."
        es="Los puntajes continuos del clasificador guían una transición causal. El candidato redujo falsas alarmas frente al HMM condicional, pero falló la sensibilidad pareada frente al HMM y FACD. Sigue siendo solo investigación." />
      <p>{t(`${transition.cases} paired scenarios per arm`, `${transition.cases} escenarios pareados por método`)}</p>
      <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th>
        <th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
        <tbody>{transition.rows.map(row => <tr key={row.id}>
          <td>{row.id === 'transition' ? t('Transition filter', 'Filtro de transición') : labels[row.id]}</td>
          <td>{percent(row.recall)}</td><td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td>
        </tr>)}</tbody></table>
      <p>p95 · {format(transition.p95, { decimals: 2 })} ms ·
        {' '}{t('Paired 95% recall difference vs conditional HMM', 'Diferencia pareada de sensibilidad al 95 % frente al HMM condicional')}
        {' '}· [{transition.recallCI.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
      <p><a href={transition.report}>{t('Per-case report', 'Informe por escenario')}</a> · SHA-256 <code>{transition.sha256}</code></p>
    </section>
    {temporal.map(experiment => <section key={experiment.id}>
      <h3>{experiment.id === 'convolution' ? t('Causal convolution experiment', 'Experimento de convolución causal') :
        experiment.id === 'joint' ? t('Joint temporal trees experiment', 'Experimento de árboles temporales conjuntos') :
          t('Healthy subsequence experiment', 'Experimento de subsecuencias saludables')}</h3>
      {experiment.id === 'convolution' ? <P en="Trailing random projections failed the recall comparison with FACD and the 10 ms latency gate."
        es="Las proyecciones aleatorias causales fallaron la comparación de sensibilidad con FACD y el límite de 10 ms." /> :
        experiment.id === 'joint' ? <P en="Shared tree partitions did not establish a recall gain over FACD. False alerts and latency exceeded the declared limits. Complete histories were required, reducing coverage."
          es="Las particiones compartidas no establecieron una mejora de sensibilidad frente a FACD. Las falsas alarmas y la latencia superaron los límites. La exigencia de historias completas redujo la cobertura." /> :
        <P en="Healthy-reference distances reduced false alerts and event errors. The candidate failed the pointwise recall comparison with FACD and the 10 ms latency gate."
          es="Las distancias a referencias saludables redujeron falsas alarmas y errores de evento. El candidato falló la comparación de sensibilidad puntual con FACD y el límite de 10 ms." />}
      <table className="caos-table"><thead><tr><th>{t('Method', 'Método')}</th><th>{t('Recall', 'Sensibilidad')}</th><th>FPR</th><th>F1 {t('event', 'evento')}</th></tr></thead>
        <tbody>{experiment.rows.map(row => <tr key={row.id}><td>{labels[row.id]}</td><td>{percent(row.recall)}</td>
          <td>{percent(row.fpr)}</td><td>{format(row.eventF1, { decimals: 3 })}</td></tr>)}</tbody></table>
      <p>p95 · {format(experiment.p95, { decimals: 2 })} ms · {t('Paired 95% recall difference vs FACD', 'Diferencia pareada de sensibilidad al 95 % frente a FACD')} · [{experiment.ci.map(v => format(v, { decimals: 5 })).join(' / ')}]</p>
      <p><a href={experiment.report}>{t('Per-case report', 'Informe por escenario')}</a> · SHA-256 <code>{experiment.sha256}</code></p>
    </section>)}
  </DocSection>;
}
