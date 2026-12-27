# Aprender a inferir el estado de una planta conectada

Recorre este tema único en orden. Cada notebook ejecuta los métodos implementados con entradas sintéticas efectivas de
OreBridge. La secuencia pasa de una ecuación de conservación a los límites de un experimento completo de inferencia.
El [árbol en inglés](../en/README.md) conserva las mismas rutas y cálculos; este árbol tiene prosa, comentarios y figuras en español.

| Tema | Nivel | Notebook | Qué enseña la lección desarrollada |
|---|---|---|---|
| 01 Estado de planta | 1 · Fundamentos | [Conciliar una parcela de flotación](01-plant-state/01-reconcile-a-flotation-parcel.ipynb) | Distribuir una corrección observada de cierre con WLS y examinar su sensibilidad a la confianza del medidor de alimentación. |
| 01 Estado de planta | 2 · El método en la práctica | [Tiempo, almacenamiento y robustez](01-plant-state/02-time-storage-and-robustness.ipynb) | Separar una transición sana de transporte y acumulación modelada de un sesgo inyectado, y comparar WLS con Huber. |
| 01 Estado de planta | 3 · Comparación con métodos publicados | [Predicción causal y estimación robusta](01-plant-state/03-causal-prediction-and-robust-estimation.ipynb) | Ajustar árboles potenciados por histogramas, inspeccionar retardos y calibración separada, y comparar Huber y TranAD con las mismas observaciones. |
| 01 Estado de planta | 3 · Comparación con métodos publicados | [Puntuación conformal adaptativa](01-plant-state/04-adaptive-conformal-scoring.ipynb) | Ejecuta W1-ACAS por canal con residuos sintéticos calibrados en estado sano e inspecciona su comparación pareada completa frente a HGB congelado. |
| 01 Estado de planta | 4 · Métodos propuestos | [Evidencia y rechazo de TASC](01-plant-state/05-tasc-evidence-and-refusal.ipynb) | Ejecutar fusión y fronteras de calidad, exponer localización ambigua, evaluar ablaciones de tiempo/motor/topología y recalcular incertidumbre pareada conservando resultados negativos. |
| 01 Estado de planta | 4 · Métodos propuestos | [Refutación de residuos con grafo](01-plant-state/06-graph-residual-refutation.ipynb) | Recalcular evidencia del grafo de factores y sus controles, verificar los conteos comprometidos y revisar el resultado reservado negativo. |
| 01 Estado de planta | 4 · Métodos propuestos | [Refutación de evidencia secuencial](01-plant-state/07-sequential-residual-refutation.ipynb) | Recalcular variantes CUSUM con reinicio ante datos inválidos, revisar detección por punto y evento y conservar sus fallas de falsas alarmas. |
| 01 Estado de planta | 4 · Métodos propuestos | [Refutación de residuos de precisión densa](01-plant-state/08-dense-shrinkage-precision-refutation.ipynb) | Reproduce las variantes de covarianza y conserva el fallo por falsas alarmas. |
| 01 Estado de planta | 4 · Métodos propuestos | [Límites residuales condicionados por modo](01-plant-state/09-mode-conditioned-residual-envelope.ipynb) | Reajusta regímenes causales y límites sanos, y reproduce la comparación negativa reservada completa. |
| 01 Estado de planta | 4 · Métodos propuestos | [Diagnóstico supervisado y modelado temporal causal](01-plant-state/10-fault-assisted-channel-diagnosis.ipynb) | Compara FACD medido con el candidato temporal CCTF preregistrado sin medir; inspecciona causalidad estructural y el límite de rechazo. |
| 01 Estado de planta | 4 · Métodos propuestos | [Patrones conjuntos de falla](01-plant-state/11-joint-fault-patterns.ipynb) | Examina inferencia causal conjunta, confirmación pareada y efectos del umbral. |
| 02 Contacto de chancado | 1 · Fundamentos | [Rebote de contacto](02-crusher-contact/01-contact-rebound.ipynb) | Ejecuta una colisión de masas iguales y compara la restitución solicitada con la calculada. |
| 02 Contacto de chancado | 2 · Sensibilidad | [Sensibilidad al paso temporal](02-crusher-contact/02-time-step-sensitivity.ipynb) | Compara velocidad y energía según el paso. Sin nivel 3: no hay comparador publicado equivalente para este contacto. |

El ajuste usa el estimador mantenido efectivo de scikit-learn. GDN se cita como antecedente de relaciones entre sensores;
no se presenta como comparador implementado. La matriz completa es un benchmark sintético registrado: la lección 04 ejecuta
casos seleccionados nuevos y recalcula el análisis de todos sus conteos. Ningún notebook afirma exactitud de campo o beneficio operativo.

La [entrada bilingüe](../README.md) explica preparación y ejecución. Las definiciones y alcance están en
`docs/design/SDD.md` y `docs/problem-types/02_state-coherence-experiment.md`.
