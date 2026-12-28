"""Site-local read-only OPC UA gateway and immutable public replay API."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from .config import VERSION
from .gateway import GatewayConfig, OPCReader, token_matches
from .observation_snapshots import ObservationSnapshots
from .routers import content
from .services.content import Unreadable, _read


def create_app(config: GatewayConfig | None = None, reader=None) -> FastAPI:
    config = config or GatewayConfig.from_env()
    @asynccontextmanager
    async def lifespan(_app):
        try:
            yield
        finally:
            if isinstance(source_reader, OPCReader):
                await source_reader.close()

    app = FastAPI(title="OreBridge read-only plant gateway", version=VERSION, lifespan=lifespan)
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.origins),
        allow_methods=["GET"],
        allow_headers=["Authorization"],
    )
    app.include_router(content.router)
    lock = asyncio.Lock()
    history_lock = asyncio.Lock()
    model_lock = asyncio.Lock()
    analysis_lock = asyncio.Lock()
    bedblend_lock = asyncio.Lock()
    minehaul_lock = asyncio.Lock()
    snapshots = ObservationSnapshots(config.max_age_s)
    source_reader = reader
    configuration_error = None
    site_layout = None
    active_graph = None
    engine_bindings = []
    engine_asset_configs = {}
    try:
        config = config.snapshot_graph()
        config.validate()
        active_graph = config.plant_graph()
        if config.engine_bindings_path:
            from .site_engine_bindings import load_asset_configs, load_bindings
            from .site_graph import reference_graph
            engine_bindings = load_bindings(config.engine_bindings_path, active_graph, reference_graph())
            mapped_tags = {row["tag_id"] for row in config.bindings}
            if any(tag not in mapped_tags for binding in engine_bindings for tag in binding["tags"].values()):
                raise ValueError("engine_source_binding_missing")
            engine_asset_configs = load_asset_configs(config.engine_asset_configs_path, engine_bindings)
        if config.site_layout_path:
            site_layout = config.load_layout(active_graph)
    except (ValueError, KeyError, TypeError, OSError):
        # Configuration may contain site-specific addresses and file paths.
        configuration_error = "invalid" if config.configuration_invalid or config.endpoint or config.bindings else "absent"
    if source_reader is None and configuration_error is None:
        try:
            source_reader = OPCReader(config)
        except (ValueError, KeyError, TypeError, OSError):
            configuration_error = "invalid"

    @app.get("/health")
    @app.get("/healthz")
    def health() -> dict:
        return {
            "status": "ok",
            "source_configured": configuration_error is None,
            "source_configuration": configuration_error or "configured",
            "read_only": True,
        }

    def document(path):
        try:
            doc = _read(path)
        except Unreadable:
            doc = None
        if doc is None:
            raise HTTPException(
                503,
                detail={
                    "state": "missing",
                    "reason": {"en": "Artifact is unavailable.", "es": "Artefacto no disponible."},
                },
            )
        return doc

    @app.get("/api/index")
    def index():
        return document("manifests/index.json")

    @app.get("/api/plant")
    def plant():
        return document("plant.json")

    @app.get("/api/site-graph")
    def site_graph(authorization: str | None = Header(default=None)):
        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None:
            raise HTTPException(503, detail="site_graph_unavailable")
        if not config.site_graph_path:
            raise HTTPException(404, detail="site_graph_not_configured")
        return active_graph

    @app.get("/api/engines")
    def engines():
        return document("engine-evidence.json")

    @app.get("/api/commissioning/coverage")
    def commissioning_coverage(authorization: str | None = Header(default=None)):
        from .services.commissioning import engine_input_coverage

        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None or source_reader is None:
            raise HTTPException(503, detail="source_configuration_unavailable")
        # Configuration inspection only. No source reads or model execution.
        return {"schema": "orebridge.gateway-coverage/v1", "graph_revision": active_graph["revision"],
                "scope": "declared_configuration_only", "models": engine_input_coverage(config, config.validate())}

    @app.get("/api/site-layout")
    def layout(authorization: str | None = Header(default=None)):
        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None:
            raise HTTPException(503, detail="site_layout_unavailable")
        if site_layout is None:
            raise HTTPException(404, detail="site_layout_not_configured")
        return site_layout

    @app.get("/api/history/{tag_id}")
    async def history(tag_id: str, start: datetime, end: datetime,
                      limit: int = Query(default=500, ge=1, le=500),
                      authorization: str | None = Header(default=None)):
        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None or source_reader is None:
            raise HTTPException(503, detail="history_source_unavailable")
        bindings = config.validate()
        if not any(binding["tag_id"] == tag_id for binding in bindings):
            raise HTTPException(404, detail="unknown_history_tag")
        if (start.tzinfo is None or end.tzinfo is None or not timedelta(0) < end - start <= timedelta(hours=1)
                or end > datetime.now(UTC)):
            raise HTTPException(422, detail="invalid_history_window")
        if history_lock.locked():
            raise HTTPException(409, detail="history_busy")
        try:
            async with history_lock:
                result = await source_reader.read_history(tag_id, start.astimezone(UTC), end.astimezone(UTC), limit)
            return {**result, "graph_revision": active_graph["revision"]}
        except Exception as exc:
            raise HTTPException(503, detail="history_source_unavailable") from exc

    @app.get("/api/alarms")
    async def alarms(authorization: str | None = Header(default=None)):
        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None or source_reader is None:
            raise HTTPException(503, detail="alarm_source_unavailable")
        try:
            async with lock:
                result = await source_reader.read_alarms()
            return {**result, "graph_revision": active_graph["revision"]}
        except Exception as exc:
            raise HTTPException(503, detail="alarm_source_unavailable") from exc

    @app.get("/api/site-engine-bindings")
    def site_engine_bindings(authorization: str | None = Header(default=None)):
        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None:
            raise HTTPException(503, detail="model_source_unavailable")
        if not config.engine_bindings_path:
            raise HTTPException(404, detail="site_engine_bindings_not_configured")
        version = "v1" if len({b["model"] for b in engine_bindings}) == len(engine_bindings) else "v2"
        return {"schema": "orebridge.site-engine-bindings/" + version, "graph_revision": active_graph["revision"],
                "bindings": engine_bindings}

    @app.get("/api/models/site/{model}")
    async def site_engine(model: str, asset_id: str | None = Query(default=None, min_length=1, max_length=64),
                          sequence: int | None = Query(default=None, ge=0, lt=2**53),
                          authorization: str | None = Header(default=None)):
        from .site_engine_bindings import asset_config, project_histories, project_records, select_binding
        from .services import live_bedblend, live_milldem, live_minehaul, live_reconciliation

        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None or source_reader is None:
            raise HTTPException(503, detail="model_source_unavailable")
        try:
            binding = select_binding(engine_bindings, model, asset_id)
        except ValueError:
            raise HTTPException(409, detail="engine_asset_required") from None
        if binding is None:
            raise HTTPException(404, detail="model_not_configured")
        if sequence is not None and model == "bedblend":
            raise HTTPException(422, detail="historical_model_requires_window")
        retained = snapshots.get(sequence) if sequence is not None else None
        if sequence is not None and retained is None:
            raise HTTPException(409, detail="observation_snapshot_unavailable")
        locks = {"milldem": model_lock, "minehaul": minehaul_lock, "bedblend": bedblend_lock,
                 "flotation_rougher": analysis_lock, "flotation_cleaner": analysis_lock}
        if locks[model].locked():
            raise HTTPException(409, detail="model_busy")
        try:
            async with locks[model]:
                if model == "bedblend":
                    path = asset_config(binding, engine_bindings, engine_asset_configs, config.bedblend_config_path)
                    settings = live_bedblend.load_config(path)
                    end = datetime.now(UTC)
                    start = end - timedelta(hours=1)
                    async with history_lock:
                        evidence = [await source_reader.read_history(binding["tags"][role], start, end,
                                    live_bedblend.LIMIT, strict=True) for role in ("stack_grade", "reclaim_grade")]
                    projected = project_histories(binding, evidence)
                    result = await asyncio.to_thread(live_bedblend.compare, projected, settings, start, end)
                else:
                    records = retained
                    if records is None:
                        async with lock:
                            selected_read = getattr(source_reader, "read_selected", None)
                            records = (await selected_read(binding["tags"].values()) if selected_read
                                       else await source_reader.read())
                    projected, evidence = project_records(binding, records, active_graph, datetime.now(UTC).isoformat())
                    if model == "milldem":
                        path = asset_config(binding, engine_bindings, engine_asset_configs, config.milldem_config_path)
                        result = await live_milldem.execute(projected, live_milldem.load_geometry(path))
                    elif model == "minehaul":
                        path = asset_config(binding, engine_bindings, engine_asset_configs, config.minehaul_config_path)
                        result = await live_minehaul.execute(projected, live_minehaul.load_config(path))
                    else:
                        asset = "FL1" if model == "flotation_rougher" else "FL2"
                        result = {"analysis": await asyncio.to_thread(live_reconciliation.flotation_wls, projected, asset=asset),
                                  "huber": await asyncio.to_thread(live_reconciliation.flotation_huber, projected, asset=asset)}
                        if any(r["state"] != "available" for r in result.values()):
                            raise ValueError("invalid_observation")
            if model in ("milldem", "minehaul", "bedblend"):
                result = {**result, "graph_revision": active_graph["revision"]}
            return {"schema": "orebridge.site-engine-result/v1", "graph_revision": active_graph["revision"],
                    "binding": binding, "evidence": evidence, "result": result}
        except asyncio.TimeoutError:
            raise HTTPException(504, detail="model_timeout") from None
        except (ValueError, TypeError, KeyError, OSError):
            raise HTTPException(422, detail="model_inputs_or_configuration_invalid") from None
        except Exception:
            raise HTTPException(503, detail="model_source_unavailable") from None

    @app.get("/api/models/minehaul/trk")
    async def live_minehaul(authorization: str | None = Header(default=None)):
        from .services.live_minehaul import execute, load_config

        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None or source_reader is None:
            raise HTTPException(503, detail="model_source_unavailable")
        if not config.minehaul_config_path:
            raise HTTPException(404, detail="model_not_configured")
        try:
            settings = load_config(config.minehaul_config_path)
        except (OSError, ValueError, TypeError, KeyError, AttributeError):
            raise HTTPException(503, detail="model_configuration_invalid") from None
        if minehaul_lock.locked():
            raise HTTPException(409, detail="model_busy")
        async with minehaul_lock:
            try:
                async with lock:
                    records = await source_reader.read()
                return {**await execute(records, settings), "graph_revision": active_graph["revision"]}
            except asyncio.TimeoutError:
                raise HTTPException(504, detail="model_timeout") from None
            except ValueError as exc:
                allowed = {"missing_or_duplicate_observation", "invalid_observation", "unaligned_observations",
                           "operating_point_outside_model_domain", "payload_class_mismatch"}
                reason = str(exc) if str(exc) in allowed else "model_unavailable"
                raise HTTPException(422 if reason in allowed else 503, detail=reason) from None
            except Exception:
                raise HTTPException(503, detail="model_source_unavailable") from None

    @app.get("/api/models/bedblend/rom")
    async def live_bedblend(authorization: str | None = Header(default=None)):
        from .services.live_bedblend import TAGS, compare, load_config, read_histories

        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None or source_reader is None:
            raise HTTPException(503, detail="model_source_unavailable")
        if not config.bedblend_config_path:
            raise HTTPException(404, detail="model_not_configured")
        try:
            settings = load_config(config.bedblend_config_path)
        except (OSError, ValueError, TypeError):
            raise HTTPException(503, detail="model_configuration_invalid") from None
        bindings = {b["tag_id"]: b for b in config.bindings}
        if any(tag not in bindings or bindings[tag].get("freshness_basis") != "source" for tag in TAGS):
            raise HTTPException(422, detail="parcel_bindings_required")
        async def run_comparison():
            async with history_lock:
                histories, start, end = await read_histories(source_reader)
            return await asyncio.to_thread(compare, histories, settings, start, end)

        if history_lock.locked():
            raise HTTPException(409, detail="history_busy")
        try:
            async with bedblend_lock:
                result = await asyncio.wait_for(run_comparison(), timeout=20)
                return {**result, "graph_revision": active_graph["revision"]}
        except asyncio.TimeoutError:
            raise HTTPException(504, detail="history_timeout") from None
        except ValueError as exc:
            allowed = {"invalid_history", "incomparable_history", "zero_input_variance"}
            reason = str(exc) if str(exc) in allowed else "model_unavailable"
            raise HTTPException(422 if reason in allowed else 503, detail=reason) from None
        except Exception:
            raise HTTPException(503, detail="model_source_unavailable") from None

    @app.get("/api/models/milldem/sag")
    async def live_milldem(authorization: str | None = Header(default=None)):
        from .services.live_milldem import execute, load_geometry

        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        if configuration_error is not None or source_reader is None:
            raise HTTPException(503, detail="model_source_unavailable")
        if not config.milldem_config_path:
            raise HTTPException(404, detail="model_not_configured")
        try:
            geometry = load_geometry(config.milldem_config_path)
        except (OSError, ValueError, TypeError):
            raise HTTPException(503, detail="model_configuration_invalid") from None
        if model_lock.locked():
            raise HTTPException(409, detail="model_busy")
        async with model_lock:
            try:
                async with lock:
                    records = await source_reader.read()
                return {**await execute(records, geometry), "graph_revision": active_graph["revision"]}
            except asyncio.TimeoutError:
                raise HTTPException(504, detail="model_timeout") from None
            except ValueError as exc:
                allowed = {"missing_or_duplicate_observation", "invalid_observation", "unaligned_observations",
                           "operating_point_outside_model_domain", "particle_budget_exceeded"}
                reason = str(exc) if str(exc) in allowed else "model_unavailable"
                raise HTTPException(422 if reason in allowed else 503, detail=reason) from None
            except Exception:
                raise HTTPException(503, detail="model_source_unavailable") from None

    @app.get("/api/observations")
    async def observations(authorization: str | None = Header(default=None), analysis: Literal["flotation"] | None = None,
                           sigma: str | None = None, cleaner_sigma: str | None = None):
        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
        if not token_matches(token, config.token):
            raise HTTPException(401, detail="bearer_token_required", headers={"WWW-Authenticate": "Bearer"})
        from .services.live_reconciliation import flotation_huber, flotation_wls, parse_sigma
        try:
            if (sigma is not None or cleaner_sigma is not None) and analysis != "flotation":
                raise ValueError("invalid_uncertainty")
            uncertainties = parse_sigma(sigma)
            cleaner_uncertainties = parse_sigma(cleaner_sigma)
        except ValueError as exc:
            raise HTTPException(422, detail="invalid_uncertainty") from exc
        if configuration_error is not None:
            raise HTTPException(
                503, detail={
                    "state": "missing",
                    "reason": {
                        "en": "Site gateway configuration is unavailable or invalid.",
                        "es": "La configuraciÃ³n de la pasarela no estÃ¡ disponible o no es vÃ¡lida.",
                    },
                },
            )
        try:
            if source_reader is None:
                raise ValueError("source_not_configured")
            async with lock:
                records = await source_reader.read()
            snapshot = {
                "schema": "orebridge.observations/v1",
                "source": "site-opc-ua",
                "graph_revision": active_graph["revision"],
                "records": records,
            }
            if analysis == "flotation":
                # Bound solver concurrency independently of the source read lock.
                async with analysis_lock:
                    snapshot["analysis"] = await asyncio.to_thread(flotation_wls, records)
                    snapshot["huber"] = await asyncio.to_thread(flotation_huber, records, uncertainties)
                    snapshot["cleaner_analysis"] = await asyncio.to_thread(flotation_wls, records, asset="FL2")
                    snapshot["cleaner_huber"] = await asyncio.to_thread(flotation_huber, records, cleaner_uncertainties, asset="FL2")
            if engine_bindings:
                snapshots.remember(records)
            return snapshot
        except Exception as exc:
            # Source addresses, certificate paths and server errors stay local.
            raise HTTPException(
                503,
                detail={
                    "state": "missing",
                    "reason": {
                        "en": "Plant source is unavailable.",
                        "es": "La fuente de planta no estÃ¡ disponible.",
                    },
                },
            ) from exc

    return app


app = create_app()
