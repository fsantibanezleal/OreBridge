# Operator engine bindings

The existing canonical endpoints remain unchanged. An operator can explicitly
associate a site asset and its measurement roles with one supported engine.
Bindings are loaded and validated at gateway startup against the frozen graph.
The operator is responsible for confirming the physical measurement meaning.
Kind, stage and unit agreement alone cannot establish that meaning.

The gateway exposes semantic bindings without OPC node identifiers. A separate
read-only execution route projects validated site observations into the existing
engine input contract. The response identifies the site asset and carries the
binding and original observations or histories alongside the canonical result.
The browser checks the binding against its connected graph and validates the
projected result with the existing engine validator. The inspector displays the
actual site identities. No mapping is inferred from labels or positions.

The supported bindings cover rougher and cleaner reconciliation, MillDEM,
MineHaul and BedBlend. Each engine instance has one explicit site asset and
requires its existing model configuration and domain checks. A missing binding
does not authorize execution. Legacy canonical endpoints continue to work.

The engine workspace groups explicit bindings by the active site area. Successful
results are retained in memory for the connected session and identify their input
timestamps, model version and source digest. Current snapshot status requires
exact agreement with fresh observations. BedBlend remains a historical window
comparison. The spatial engine layer marks mapped site equipment with matching
evidence-state colours and an accessible equipment selector. Disconnect clears
all mappings and results. Operator IDs never implicitly select reference engines.

Multiple site assets may use the same model. The gateway returns the v2 binding
list when model identities repeat, retaining the v1 response for unique models.
The execution route accepts an explicit asset_id query parameter. A model-only
request is refused when ambiguous. Equipment-specific settings are resolved
from the private asset configuration map. Legacy settings apply only when the
model has exactly one binding. Resource locks remain shared per model.
