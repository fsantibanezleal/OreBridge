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
