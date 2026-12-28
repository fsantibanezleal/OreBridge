# Consuming CAOS engines without copying them

There are two real integration paths. Released Python engines are imported through their public APIs at exact PyPI versions. App-specific engines whose public interface is a versioned result artifact are consumed by an immutable source commit, JSON schema identity, byte count and SHA-256. The raw download cache lives outside the repository. A changed byte, missing metric path, non-finite value or unsupported schema fails the import.

Six packages are executed: `minehaulsim==0.12.1`, `bedblend==0.7.3`, `milldem==0.3.1`, `oreblocks==0.6.6`, `blastfrag==0.8.0` and `crushdem==0.12.0`. The first produces a constrained-network haulage shift; BedBlend builds a truck-dumped stockpile and exports terrain heights; MillDEM resolves a short, reduced-resolution two-dimensional charge transient; OreBlocks solves an authored porphyry ultimate-pit case. BlastFrag evaluates one clean external holdout case (En13, Enusa) with the classical Kuznetsov estimate; the reference measurement and derived per-site factor are labeled external historical evidence and do not describe OreBridge's mine. The actual elapsed time, seed or case identity, input configuration, package version and result digest accompany every output. The MillDEM run is qualitative charge context, not a validated industrial power prediction.

Ten companion applications contribute exact public output artifacts: ChancaDEM, OreFlow, PitForge, CutoffGrade, FragmentIQ, FrothSeg, TailWatch, RotorVitals, StockTwin and DispatchLab. Each retains its own case identity and provenance. A PitForge oracle, a synthetic froth frame and a stockpile campaign do not become measurements from one operating plant merely because they appear in one interface. They are asset-linked reference evidence. The connected reference plant's observation timeline is separately authored and visibly synthetic.

The lock at `data/sources/engines.lock.json` records every selected source and metric path. The package cases include synthetic or analytic references plus one identified external historical blast holdout; none are current site measurements. MineHaul is Apache-2.0; the other five packages and ten selected application sources are MIT. No measured image, real vibration waveform or private site geometry is republished. The underlying engine equations and dataset limitations remain the responsibility of each upstream product and are linked from the evidence inspector.

CrushDEM 0.12.0 executes a two-sphere contact check and reads the laboratory jaw period from the public package. The pinned MIT wheel has SHA-256 25eba2678f719a0cbf8e6900dc334a5bce9c0b93ecedc43ccdd5d4afc8e10e35. Its published Barrios jaw study misses throughput, energy-per-kilogram and product-size criteria. The contact check is synthetic and does not predict plant throughput or power. A full jaw run remains outside the bounded replay budget. GeoTypes remains unavailable because it is private/unreleased. Geological exploration tools and parked geotechnical scaffolds are not assumed relevant to every processing plant.

## Reproduction

Set the external data/cache root, run the pipeline's source-ingestion stage, and inspect the resulting engine evidence manifest. Offline reproduction works with a complete hash-verified cache. A missing cache fails with the missing engine name; it never substitutes random numbers or the previous run. Package version mismatch also fails before acceptance.

Sources: [MineHaul](https://pypi.org/project/minehaulsim/0.12.1/), [BedBlend](https://pypi.org/project/bedblend/0.7.3/), [MillDEM](https://pypi.org/project/milldem/0.3.1/), [OreBlocks](https://pypi.org/project/oreblocks/0.6.6/) and the exact GitHub source links in the lock.


## Live source fingerprint verification

The live MineHaul, MillDEM and BedBlend adapters use
[data/sources/live-engine-pins.json](../../data/sources/live-engine-pins.json).
The wheel SHA-256 values were checked against the versioned PyPI JSON metadata
and the downloaded wheel bytes. The Python tree digest was independently
computed from each wheel and matched against the installed package. Sort package
relative paths by path components, then hash each UTF-8 path, a zero byte, the
file bytes and a zero byte. BedBlend additionally reports the SHA-256 of
`blending.py` as its response fingerprint.

The gateway checks the installed version and Python source tree before execution.
The browser rejects a different reported fingerprint. These checks detect source
mismatch. They do not authenticate a compromised gateway or verify every
installed dependency, binary or data file. Use the documented trusted site
environment and certificate policy.
