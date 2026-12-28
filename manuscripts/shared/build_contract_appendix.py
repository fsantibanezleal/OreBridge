#!/usr/bin/env python3
"""Generate the technical report's contract catalog appendix from schemas and catalog rows."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCHEMAS = ROOT / "docs/contracts/schemas"
CATALOG = ROOT / "docs/contracts/catalog.md"
OUT = ROOT / "manuscripts/technical-report/contracts.tex"

DESCRIPTIONS = {
    "site-plant-graph": "The operator graph binds equipment, directed streams and tag identities to a single revision. Positions and sizes are expressed in metres in a shared coordinate frame. The bilingual names are display labels and cannot establish identity. The gateway validates references, unique identifiers and geometry before exposing the graph to the workbench. Operator-supplied coordinates remain unverified until a survey establishes their relationship to the site. An invalid configured graph refuses connection. When no graph is configured the public authored reference remains available with its separate provenance. The schema describes record shape while semantic checks establish endpoint and identity consistency. A graph revision change invalidates results bound to the previous topology.",
    "site-engine-bindings": "The first binding format associates at most five model selections with operator asset identifiers and explicit role to tag mappings. Each model name identifies a supported process interpretation, including rougher and cleaner flotation as distinct roles. The graph revision prevents a mapping from silently crossing topology revisions. The schema bounds the collection and the mapping size, while the gateway checks equipment kind, stage, tag ownership and unit against the model role. Labels alone never establish a binding. The second format extends the collection for multiple assets using one engine. Legacy model-only selection is admissible only when it identifies one asset. Ambiguous requests and missing tags are refused before any sensor value is projected.",
    "site-engine-bindings-v2": "The second binding format permits up to 1024 explicit equipment bindings against one graph revision. Each row names the model, the operator asset and the role to tag map. For example, two mills can use the same model while retaining different speed and fill tags. Semantic validation forbids repeated assets and tag reuse across bindings. Each tag must belong to its declared asset and have the unit required by its role. Private model configuration is selected per asset, and a legacy default cannot implicitly configure multiple assets. An omitted asset identifier is accepted only for a unique matching binding. These restrictions prevent evidence from one machine being attributed to another machine in the displayed plant.",
    "site-engine-result": "The site result joins one selected binding to its graph revision, original observation or history records, and a versioned engine response. The original asset and tag identities remain in the evidence even when the numerical adapter projects them onto canonical engine roles. Two or three evidence records are permitted, depending on the model. A history has between eight and 120 good percent samples with source times, and a truncated history is refused. The result union distinguishes flotation reconciliation, mill simulation, truck scenario and stockpile comparison. The response does not turn a simulated outcome into an instrument reading. A missing input, invalid configuration or changed mapping prevents use of an incompatible result in the workbench.",
    "live-minehaul": "This response binds a single-truck open-pit comparison to admitted TRK payload and cycle observations and an operator-confirmed scenario. Payload is expressed in tonnes and the complete cycle duration in seconds. Their ratio gives a cycle-equivalent hourly rate, while the simulated one-hour tonnes remain a separate scenario outcome. The input digest identifies the configured scenario without exposing its geometry. The engine version and source digest identify the pinned MineHaul implementation. Evaluation and completion times distinguish the observation snapshot from the finished calculation. Missing or incompatible observations and invalid scenario configuration prevent execution. A catalog payload comparison and structural scenario checks constrain interpretation, while the engine throughput sanity check is reported separately. The result does not calibrate a fleet or predict site production.",
    "params-record": "This input boundary is the stable hand-off between a scenario request and the offline plant-data pipeline. Its owner validates the requested case parameters before any stage runs, so an absent file refuses execution instead of silently selecting a default scenario. The catalog pins schema 2.0.0 and identifies the checked example and producer/consumer swap test. Numeric parameter ranges matter because a syntactically valid value can still make a physical model undefined; domain checks therefore complement JSON Schema. The example is authored reference input, not an operating instruction or a measured sample. A downstream trace keeps the case identity so later visual selection cannot detach a model result from its originating parameter set. The contract deliberately describes one request record rather than a mutable UI state, which keeps replay links reproducible.",
    "case-index": "The index is the site-build inventory of selectable cases. The pipeline produces it only after the corresponding manifests and traces have been baked and verified. The browser consumes the index before opening a case; if the index is absent, malformed, or references an unavailable object, the build or route fails closed and does not generate a sample case. Version 3.0.0 separates this catalog-level promise from the selected-case details. Its ordered identifiers, labels, family information and artifact references are checked against the files on disk by the producer test and against browser parsing by the consumer test. This is important for direct URLs: a case name in the address bar is not evidence that its manifest exists. Index validation is therefore both discovery and reachability validation, while detailed trace dimensions and source provenance remain the manifest and trace contracts' responsibility.",
    "case-manifest": "A manifest is the case-level provenance record connecting a user-visible scenario to its generated numerical artifacts. The pipeline writes version 5.0.0 manifests alongside the indexed trace; the browser refuses a selected case when the manifest is absent rather than displaying partial numeric state. Its case identifier, family, title, provenance, artifact digests and declared method/source references establish the boundary for the route. The schema is intentionally distinct from a trace: summaries can be indexed without loading every time row, while the trace carries aligned channels and measurements. Consumer tests parse the same checked fixture as the producer tests, preventing a permissive browser interpretation from widening the producer's contract. A manifest does not certify that a synthetic event occurred in a mine; its explicit authored-synthetic provenance limits interpretation to the replay case.",
    "trace": "The trace is the time-indexed numerical record consumed by trends, replay controls and method comparisons. Version 3.0.0 binds one case identity and provenance to ordered time, channel definitions, observations, valid masks, known synthetic truth, fault masks, quality reasons, method scores, evidence lags, estimates, metrics and thresholds. Every row remains a fixed-width vector over the declared channel order. Null values represent unavailable numeric evidence; they are not converted into zero. The pipeline validates row count and shape before export, while the browser independently checks the schema at its public boundary. Evidence-lag vectors preserve the source reading used by each method at the snapshot's availability time. This lets a trend show observed values separately from a score that uses an earlier aligned sample. The truth and fault arrays are reference labels for synthetic evaluation only; the public UI does not relabel them as live sensor states.",
    "plant-graph": "The graph is the shared semantic source for equipment identity, process direction, authored reference coordinates and instrument bindings. Version 2.0.0 declares the graph revision and synthetic provenance, then enumerates typed assets, directed streams and tags. Three dimensions use metres; stream rates retain their explicit unit, and water-volume fields remain separate from mass throughput. The diagram, site plan, 3D scene, selected-asset inspector, trends and engine adapters join on stable IDs instead of text labels or incidental mesh names. A dangling endpoint, duplicate identity or invalid geometry cannot produce a meaningful selection and is rejected by the graph producer and browser consumer tests. The `minimum` tag field is a configured domain boundary, not a replacement for a calibrated alarm policy. The graph is authored reference layout and does not claim as-built survey accuracy.",
    "engine-evidence": "This evidence document binds a displayed external result to its source product, version, license, asset, lane, provenance and extracted metrics. It is produced by the locked adapters and checked against immutable public artifacts; the browser renders the records but does not execute foreign packages. Version 1.0.0 requires at least fourteen records, while individual unavailable integrations carry a reason instead of a fabricated metric. Each numeric metric names a label, value and unit, and source extraction paths are retained where applicable. The adapter test verifies hashes, source identity and finite values before publishing evidence. The UI distinguishes an upstream replay artifact from a locally executed model, because those evidence classes have different computational provenance. A source record is not a plant observation, calibration, or evidence that another site's equipment shares its operating conditions.",
    "state-model": "The state-model manifest describes the trained normal-state predictor and its calibration boundary. Version 1.0.0 is produced by the training stage and identifies the estimator family, channel order, causal input history, calibration threshold, training split and immutable checkpoint digest. The browser receives the derived score through trace artifacts; it does not load or execute the serialized estimator. The model contract tests require the checkpoint to match its declared digest and refuse prediction when the model is missing or its feature/channel mapping differs. A missing model therefore leaves the exact raw observation and engineering threshold available but removes only the learned estimate. The four past multichannel samples are inputs; no same-step or future target may leak into the feature matrix. The manifest states a reference synthetic domain, not a promise of transfer to a new plant.",
    "observation": "The observation boundary is used by the optional authenticated read-only gateway and is not embedded as live telemetry in the public static replay. Version 2.0.0 carries stable tag and asset identity, nullable numeric value, canonical unit, source-change time, server-confirmation time, an explicit freshness basis, observation-arrival timestamp, nonnegative sequence and quality. It refuses unknown units and timezone-free timestamps before a reading can update the accepted browser snapshot. The producer is the gateway's allow-listed OPC UA mapping; the consumer is the observation store and display layer. Missing values remain null with quality context, whereas a missing live provider means that the public replay remains labelled as replay. A current server confirmation can support a constant value under server-based freshness, but it cannot by itself diagnose a frozen sensing element. These semantics prevent old-but-unchanged source time from being confused with browser arrival time.",
    "readiness": "Readiness is a typed availability statement for the application and its optional providers. Version 2.0.0 is generated from actual build and runtime capabilities; the frontend consumes it to distinguish available, partial, stale, provider, training and missing states. A provider that is not configured is not reported as healthy, and a model missing its checkpoint is not treated as a zero-error estimate. The contract test checks both the serialized shape and the browser's presentation of unknown states. Static readiness cannot claim that a remote CAOS service or an industrial endpoint is currently reachable unless that condition was measured at runtime. This separation is especially important for the public GitHub Pages build, which has no secret gateway credential or configured plant endpoint. A missing readiness record stops the static copy gate rather than inviting a reassuring default.",
    "api": "The API contract is the versioned boundary between the local read-only gateway and a browser client. Version 3.2.0 defines request and response shapes, authorization, unit and observation semantics, plus typed unavailable responses. An unconfigured provider returns HTTP 503; an unauthorized reader receives HTTP 401; it never returns a fabricated healthy observation to make a panel look populated. Gateway and browser contract tests independently exercise these cases. This local adapter is optional and separate from the static public site: no live endpoint, site credential or production certificate is shipped in the published replay. The contract currently polls a bounded snapshot at its declared cadence; it does not imply a push subscription, write path or control capability. Client code must preserve explicit null and quality states from the response all the way through the inspector and trend layer.",
    "benchmark": "The benchmark record is the complete machine-readable result of the fixed synthetic comparison. Version 2.0.0 carries the controlled-case identity, protocol provenance, method aggregates, scored and unscorable counts, and the comparisons required to reproduce the displayed performance summary. Pipeline stages produce it from case traces, labels, masks and fixed model checkpoints; the browser reads only validated values and preserves unavailable ratios as null. The unit test checks aggregate cardinality and arithmetic rather than trusting a preformatted manuscript table. Its denominator is critical: pointwise ratios count only finite eligible score points, while refusal support is reported separately. A benchmark average is descriptive of the seeded authored protocol and does not estimate field reliability. Missing benchmark evidence removes the associated comparison instead of implying that an unmeasured method performed perfectly.",
    "downstream": "The downstream record contains separately parameterized reference calculations such as thickener settling and hydrometallurgical balances. Version 1.0.0 keeps their geometry, input basis, time horizon, numerical settings and outputs alongside explicit conservation or residual checks. The data pipeline produces this artifact independently of the plant graph's nominal equipment rates, and the browser consumes it as model evidence for the matching area or asset. Missing calculation output makes that model panel unavailable; it does not synthesize a continuous process history. Distinct basis fields prevent dry solids, slurry volume, solution flow, copper mass and electrical power from being silently combined. The current settling calculation is a one-dimensional reference, not a calibrated compression model of the displayed tailings thickener. Likewise ideal SX/EW examples describe their stated assumptions and do not establish plant recovery.",
    "benchmark-analysis": "The benchmark-analysis artifact stores derived comparisons that are not safely reconstructed from a headline percentage alone. Version 1.0.0 includes seed-block paired differences, their interval endpoints and the method/reference pairing used to compute them. The pipeline creates it from the complete per-seed result matrix, retaining repeated case-family and severity slots within each sampled seed. The browser and manuscript can therefore present uncertainty without treating correlated rows as independent experiments. Producer checks recompute summary values from the raw benchmark result; the browser validates fields and units before rendering. If an interval is unavailable, it stays unavailable. The artifact summarizes the authored random-seed design and cannot be read as a confidence interval for an operating population. Pairing is meaningful only for methods applied to the same protocol slots and the same outcome definition.",
    "learned-comparison": "The learned-comparison contract extends the original HGB result with the independently trained Ridge family and its paired summary. Version 1.0.1 fixes exactly two declared families and records their separate checkpoint, calibration and evaluation counts. The learned-compare pipeline joins HGB and Ridge over the same known test slots, explicitly marking that Ridge is an extension evaluated after those test slots were already used in earlier work. A missing Ridge checkpoint cannot cause the HGB metrics to be copied into its row. Tests verify family cardinality, counts, input leakage rules and unit-consistent predictions. The route displays both models as learned comparisons rather than implying that the second model is a prospective untouched replication. This distinction makes reuse visible and prevents the numeric artifact from implying independent confirmation.",
    "model-registry": "The registry is the release-level inventory that ties each supported model family to its checkpoint digest, metadata contract and evaluation coverage. Version 1.0.0 requires two-family completeness for the current release extension. The Ridge pipeline and release gate produce and validate it; it is not a browser-executable package index. The registry links model identifiers to input schema, feature history, output units and held-out coverage so that a checkpoint cannot be substituted while retaining an old evaluation label. If a registry entry or its checkpoint is missing, the release validator reports model coverage as unknown and refuses release; the frontend cannot create an estimate from a registry placeholder. This artifact binds the exact learned evidence in the repository release and is distinct from live engine integration or site telemetry.",
    "cctf-research-result": "This record preserves the frozen Causal Channel Temporal Factorizer experiment, including its rejected outcome. The implementation commit, temporal model file and FACD comparator file are bound by SHA-256 fields. The rows identify scenario outcomes and the aggregate and comparator objects preserve the paired evaluation. The acceptance object records the preregistered decision, rather than granting permission to deploy the candidate. A consumer must check the checkpoint identities and the scenario denominators before interpreting a difference in recall. The independent verifier reconstructs counts and the decision from the stored rows. An absent artifact leaves the candidate unavailable; it cannot turn a missing control into a passed test. These records describe authored synthetic faults and cannot establish how a classifier behaves on operating-site measurements.",
    "joint-runtime-model": "This document contains the portable parameters for the frozen joint fault-pattern detector. The channel centers, scales and nominal basis define the numerical feature transformation; the forest and state parameters encode the supported channel predictors and temporal evidence. Mixture parameters, coefficients, intercept and threshold determine the final synthetic replay score. The warmup field marks the prefix for which no score is available. Digests bind the exported representation to the frozen experiment, confirmation and FACD artifacts. The Python scorer and browser implementation consume the same representation and compare against independently exported reference scores. Unsupported channels and invalid observations abstain. The document has no authority to configure a live gateway or infer a site alarm. Missing or incompatible model data must refuse inference rather than substituting a constant probability.",
    "joint-runtime-replay": "This replay contract carries synthetic cases and reference scores for checking the portable joint detector. The provenance binds each case to the frozen model and its independent calculation; case identity and observation validity determine which channel-time cells can be compared. The reference arrays are not sensor observations from an operating plant. Python and browser consumers must preserve the shape and ordering of the channels and time rows before comparing outputs. A null score means that the method abstained, including warmup or unsupported evidence, and must never be interpreted as a healthy zero. The replay is distinct from the parameter document: loading reference values alone does not execute the model. If either file is unavailable, a parity comparison cannot be reported as successful.",
    "live-bedblend": "This response binds a ROM parcel comparison to two admitted OPC UA histories for stacking and reclaim grade. Both histories retain their source times, percent units and good quality; each contains between eight and 120 samples. Parcel mass is expressed in tonnes and must be positive and at most one million. The statistics retain sample counts, mean grade and variance in squared percent units, while the variance ratio and mixing effect describe the observed windows. A zero denominator can make the mixing effect unavailable. The engine identity, version and source digest identify the pinned BedBlend calculation. The gateway refuses an incomparable or incomplete history instead of filling gaps with reference values. The result describes the selected windows and does not establish causal mixing improvement or site performance.",
    "live-milldem": "This response binds a reduced two-dimensional SAG simulation to an admitted set of site observations and explicitly configured model inputs. The evaluated and completed timestamps distinguish the input snapshot from the finished calculation. Graph revision, input digest and engine source digest identify the calculation and allow a consumer to reject a result for another asset or configuration. The input object contains geometry and operating parameters with bounded numeric domains; the observations retain their individual provenance. Metrics summarize the simulated contact and motion state, not measured mill performance. The engine version is fixed to MillDEM 0.3.1. Missing observations, invalid geometry or a failed worker leave the result unavailable. The interpretation is an uncalibrated reduced simulation, so an accepted response cannot certify liner wear or predict production.",
    "site-layout": "This overlay supplies operator geometry for canonical assets in a particular graph revision. The site label is descriptive and does not replace graph identity. Every asset has a stable identifier, a three-component position and a positive three-component size; schema bounds prevent nonfinite or unbounded coordinates from entering the renderer. The gateway additionally checks the supplied identifiers and revision against the canonical plant graph before accepting the overlay. Geometry changes the spatial placement of assets, not the directed stream identities or the instrument binding. The provenance remains operator supplied and unverified until a site survey and acceptance process establish otherwise. An unconfigured installation may show explicitly authored reference geometry; a rejected supplied layout must not be silently presented as a surveyed site.",
}


def latex(value: object) -> str:
    s = str(value)
    return (s.replace("\\", r"\textbackslash{}").replace("&", r"\&").replace("%", r"\%")
            .replace("_", r"\_").replace("#", r"\#").replace("$", r"\$")
            .replace("{", r"\{").replace("}", r"\}").replace("~", r"\textasciitilde{}"))


def latex_inline_code(value: str) -> str:
    marker = chr(96)
    pattern = marker + r"([^" + marker + r"]+)" + marker
    return re.sub(pattern, lambda match: r"\url{" + match.group(1).replace("%", r"\%") + "}", value)


def latex_breakable(value: object) -> str:
    rendered = latex(value)
    return (rendered.replace(r"\_", r"\_\allowbreak{}")
            .replace("/", r"\allowbreak/" )
            .replace("-", r"-\allowbreak{}")
            .replace(".", r".\allowbreak{}"))


def catalog_rows() -> list[list[str]]:
    rows = []
    for line in CATALOG.read_text(encoding="utf-8").splitlines():
        if line.startswith("|") and not set(line.replace("|", "").replace("-", "").replace(":", "").strip()):
            continue
        if line.startswith("|"):
            cells = [part.strip() for part in line.strip("|").split("|")]
            if len(cells) >= 13 and cells[0] != "id":
                rows.append(cells[:13])
    return rows


def type_of(spec: dict) -> str:
    if "type" in spec:
        return str(spec["type"])
    if "const" in spec:
        return "constant " + str(spec["const"])
    if "enum" in spec:
        return "enumerated string"
    if "anyOf" in spec:
        return " or ".join(type_of(x) for x in spec["anyOf"])
    return "structured value"


def constraints(spec: dict) -> str:
    parts = []
    for key, name in (("minimum", "min"), ("exclusiveMinimum", "exclusive min"),
                      ("maximum", "max"), ("minLength", "min length"), ("maxLength", "max length"),
                      ("minItems", "min items"), ("maxItems", "max items")):
        if key in spec:
            parts.append(f"{name} {spec[key]}")
    if "enum" in spec:
        parts.append("one of " + ", ".join(str(x) for x in spec["enum"]))
    if "const" in spec:
        parts.append("fixed to " + str(spec["const"]))
    if "format" in spec:
        parts.append("format " + str(spec["format"]))
    if "pattern" in spec:
        parts.append("pattern constraint")
    return "; ".join(parts) if parts else "not bounded by this schema"


def properties(schema: dict) -> list[tuple[str, dict, bool]]:
    out: list[tuple[str, dict, bool]] = []

    def walk(spec: dict, prefix: str, required: set[str]) -> None:
        for name, child in spec.get("properties", {}).items():
            path = f"{prefix}.{name}" if prefix else name
            out.append((path, child, name in required))
            item = child.get("items", {})
            if isinstance(item, dict) and item.get("properties"):
                walk(item, path + "[]", set(item.get("required", [])))
            if child.get("properties"):
                walk(child, path, set(child.get("required", [])))
            for branch in child.get("anyOf", []):
                if branch.get("properties"):
                    walk(branch, path, set(branch.get("required", [])))

    walk(schema, "", set(schema.get("required", [])))
    return out


def stage_phrase(stage: str) -> str:
    return stage.replace("_", " ")


def main() -> None:
    rows = catalog_rows()
    blocks = []
    for row in rows:
        ident, version, owner, schema_path, example, documents, producer, consumer, missing, provider, model_io, swap, status = row
        schema_file = SCHEMAS / schema_path.split("/")[-1]
        if not schema_file.is_file():
            schema_file = ROOT / schema_path
        schema = json.loads(schema_file.read_text(encoding="utf-8"))
        label = "sec:contract-" + re.sub(r"[^a-z0-9]+", "-", ident.lower()).strip("-")
        table = "tab:contract-" + re.sub(r"[^a-z0-9]+", "-", ident.lower()).strip("-")
        description = DESCRIPTIONS[ident]
        producer_stage = owner.split("/")[0]
        rows_tex = []
        required = set(schema.get("required", []))
        for path, spec, is_required in properties(schema):
            unit = "declared in this field" if path.endswith("unit") else (
                "sibling unit" if path.endswith("value") else "not applicable")
            rule = unit + "; " + constraints(spec)
            row_tex = " & ".join((r"\url{" + path + "}", "required" if is_required else "optional",
                                  latex_breakable(type_of(spec)), latex_breakable(rule))) + r" \\"
            if path.endswith("receipt_time"):
                row_tex += " % voice-ok: exact schema field identifier"
            rows_tex.append(row_tex)
        table_tex = [
            r"{\small\setlength{\tabcolsep}{3pt}",
            r"\begin{longtable}{@{}p{.29\textwidth}p{.11\textwidth}p{.17\textwidth}p{.37\textwidth}@{}}",
            r"\caption{" + latex(f"Schema fields and constraints for the {ident} schema release {version}, used by the OreBridge pipeline and browser.") + r"}\label{" + table + r"}\\",
            r"\toprule Field path & Presence & JSON type & Unit; range or values\\\midrule\endfirsthead",
            r"\toprule Field path & Presence & JSON type & Unit; range or values\\\midrule\endhead",
            *rows_tex,
            r"\bottomrule\end{longtable}}",
        ]
        description = re.sub(r"\bversion\s+(\d+(?:\.\d+)+)\b", r"schema release \1", description, flags=re.I)
        description = re.sub(r"\bversion\s+(\d+)\b", r"schema release \1", description, flags=re.I)
        paragraph = (description + " "
                     + f"The contract owner is `{owner}` and the producer stage is `{stage_phrase(producer_stage)}`; "
                     + f"the documented example is `{example}` and the provider is `{provider}`. "
                     + f"The producer check is `{producer}`, while the consumer check is `{consumer}`; `{swap}` verifies that a compatible implementation can be substituted without changing this boundary. "
                     + f"When data is absent, the required behavior is: {missing}. "
                     + f"These properties make schema release `{version}` a typed interoperability boundary rather than a display hint. "
                     + f"Table~\\ref{{{table}}} lists the schema fields, presence requirement, JSON type, unit basis and machine-enforced bounds; semantic limits that are not expressible in JSON Schema remain enforced by the named producer/consumer tests. "
                     + "The contract's provenance is carried with every consumer-facing interpretation so that replay, model output and an unavailable provider remain distinguishable.")
        paragraph = latex_inline_code(paragraph)
        blocks.extend([
            r"\subsection{" + latex(ident) + r"}\label{" + label + "}",
            paragraph,
            *table_tex,
            "",
        ])
    OUT.write_text("\n".join(blocks), encoding="utf-8", newline="\n")
    print(f"Generated {len(rows)} contract sections from the catalog and JSON Schemas: {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
