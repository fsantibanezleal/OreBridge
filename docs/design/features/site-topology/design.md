# Operator site topology design

The site-local gateway optionally loads a bounded operator-supplied plant graph
from `OREBRIDGE_SITE_GRAPH`. The public reference remains unchanged. The
operator graph uses the site schema, metres in a common Y-up frame, explicit
asset stages, directed stream endpoints and bounded engineering tags. The
operator owns source rights, coordinate conversion and semantic verification.
The graph is served only through an authenticated read-only endpoint.

The gateway validates the complete graph before validating node bindings.
Known reference identifiers may only retain their reference kind and stage;
known tag identifiers must retain their asset and unit. This prevents an
unrelated site asset from acquiring an existing engine's meaning. Other
identifiers remain available for spatial inspection and observation. Engine
execution requires its existing exact canonical input bindings and additional
site configuration.

The browser validates the received graph and binds it to the connection
before accepting observations. Area membership follows declared stages.
Reference rates in the graph are operator-supplied nominal values and never
live measurements. Water scope uses declared positive water contributions.
Disconnect clears the site graph and all connected observations.

The plant overview groups cross-area transfers, while the process circuit
shows individual equipment and directed streams. Compact circuits separate
incoming and outgoing context and assign distinct ports to opposing streams.
The drawing is schematic and does not represent surveyed pipe geometry.
Selected streams expose declared values separately from bound observations.
Alarm coverage follows the drawing so an unavailable alarm feed cannot displace
the primary visualization. Site area summaries use declared provenance rather
than reference-plant descriptions.

Equipment hover and keyboard focus update the area inspector. In the global view a compact evidence preview appears in the rail. The site schematic provides a reserved stream preview above the drawing, with declared rate and separately admitted observations. Selecting a stream retains its detail below the drawing. Missing or stale readings never fall back to replay values.

Large site schematics page equipment in groups of 24. Selecting a stream pins its off-page endpoint as linked context so the directed route remains visible. Navigation to an unrelated page does not pin either endpoint. The all-connections control applies to the current page and its pinned context.
