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
