# OPC UA session reuse screen

The gateway serializes allow-listed reads on one client. A transport failure closes the client; the next read establishes a new session. Shutdown closes the client. No write operation is exposed.

The [measurement script](../../scripts/measure_opc_session_reuse.py) alternates one-shot and reused reads against a real loopback asyncua server, using all 16 authored tags. One-shot timing includes client construction and disconnect; reused timing excludes the initial connection, reported separately. Both paths assert equal tag identities, values and quality. Run with `python scripts/measure_opc_session_reuse.py --output <path>`. The [raw report](results/orebridge-opc-session-reuse-20261216.json) retains all 30 paired measurements and stage summaries.

On this workstation median and p95 were 5.58 and 8.78 ms one-shot, and 1.72 and 2.03 ms reused. This screen uses synthetic values and an unencrypted loopback server. It excludes secure handshake costs, site transport, HTTP and browser rendering. It establishes no operating-site capacity or availability guarantee.
