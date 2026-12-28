# Optional site-local read-only OPC UA gateway

OreBridge's public app is static GitHub Pages with authored synthetic reference replay. It does not connect to an operating plant by default. The FastAPI service in this directory is an optional gateway to be run inside an authorized site environment; it is not hosted by the public Pages deployment.

## What the service exposes

| Route | Access | Result |
|---|---|---|
| `GET /health`, `GET /healthz` | Public | Service health and source configuration state (`absent`, `invalid`, `configured`). Configuration validation does not prove that a plant source is reachable. |
| `GET /api/index`, `GET /api/plant`, `GET /api/engines` | Public | The committed compact replay index, reference plant and engine evidence. |
| `GET /api/cases` | Public | The immutable replay case index. |
| `GET /api/cases/{case_id}/manifest` | Public | The manifest for a known replay case. |
| `GET /api/artifacts/{path}` | Public | Only an artifact named by an indexed case manifest under `data/derived`; traversal and unknown paths are refused. |
| `GET /api/readiness` | Public | The committed product readiness record. |
| `GET /api/observations` | Bearer token required | One snapshot from configured allow-listed OPC UA nodes, with asset identity, units, quality and source/server/receipt times. |
| `GET /api/site-layout` | Bearer token required | Validated operator-supplied geometry, or 404 when unconfigured. |

All routes are read-only. There are no write, method, setpoint, dispatch or control endpoints. `/api/observations` returns unavailable when no valid site source is configured; it never substitutes replay values for live observations.

## Local setup

From the repository root, install the separately pinned API requirements and start the service on loopback:

```powershell
python -m pip install -r requirements-api.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Set `OREBRIDGE_OPC_ENDPOINT`, `OREBRIDGE_GATEWAY_TOKEN`, `OREBRIDGE_TAG_MAP` and `OREBRIDGE_ORIGINS` in the site environment. For a remote OPC UA source, also configure `OREBRIDGE_OPC_SECURITY` with a supported signing-and-encryption policy, trusted server certificate and client certificate/private key. The tag map must bind only canonical tags from the committed plant graph. Never commit endpoint credentials, private certificates or site tag maps.

Keep the service on loopback unless the site operator has configured an authenticated HTTPS reverse proxy, certificate trust and an explicit browser origin policy. Do not expose OPC UA credentials to the browser. The workbench keeps its gateway bearer token in memory and sends it only to the configured HTTPS gateway.

For the binding schema, timestamp and quality rules, CORS requirements, and connection steps, follow [Configure the read-only source gateway](../docs/guides/04_run-the-api.md). The public app remains synthetic until a real source has been separately commissioned; local simulator tests do not establish a connection to an operating mine.

The gateway reuses a serialized OPC UA session for current observations and alarms. History uses a second session with the same certificate policy, opened on demand. Both close on shutdown. A failed or cancelled history read discards only the history session. A competing history request receives HTTP 409 with `history_busy`.

Optionally set `OREBRIDGE_SITE_LAYOUT` to a local JSON file matching
`docs/contracts/schemas/site-layout.schema.json`. Supply every canonical asset
exactly once with its position and size in metres, using Y as vertical.
The graph ID and revision must match `data/derived/plant.json`. The workbench
applies the geometry after authentication and restores the reference layout on
disconnect. The file is loaded at startup and is never published to Pages.
The operator remains responsible for surveying, coordinate transformation and
mapping verification. This overlay supports the canonical asset identities only;
process topology, nominal rates and replay remain synthetic.

## Certificate pinning and restart ordering

The remote security string has exactly five nonempty fields:
`Basic256Sha256,SignAndEncrypt,client-cert.der,client-key.pem,server-cert.der`.
Use the site's actual trusted certificate paths. A missing server certificate
is refused before connection. The encrypted loopback test verifies a successful
pinned session and rejection of a different server certificate.

The gateway issues monotonically increasing, browser-safe UTC microsecond
sequence numbers. A normal restart continues above the previous sequence when
the host clock has advanced. A clock rollback across a restart remains a
fail-closed ordering error until time catches up or the operator reconnects.
Source and server timestamp checks still apply independently. Synchronize the
gateway clock with the site's time service.
