# Tree-coupled causal fault evidence

## Frozen protocol

The independent conditional HMM ignores simultaneous channel dependencies.
Test whether a sparse joint fault prior can improve its marginal decisions.
Chow and Liu's [dependence tree](https://research.ibm.com/publications/approximating-discrete-probability-distributions-with-dependence-trees)
approximates a discrete distribution by pairwise conditionals. The
[sum-product algorithm](https://web-static-aws.seas.harvard.edu/courses/cs281/papers/frey2001factor.pdf)
computes exact marginals on a tree. Both are established methods. The
application hypothesis is that a joint fault prior helps this synthetic
plant. No novelty or field validity is assumed.

Fit the conditional HMM and a Chow-Liu tree on 911000–911015. Estimate
pairwise binary fault counts on jointly valid supported channels with one
pseudocount per cell. Select the maximum mutual-information spanning tree,
rooted at the lowest supported channel. At each frame divide the independent
HMM marginal likelihood by its training prior to form a unary likelihood
ratio. Treat missing channels as uninformative and return no score for them.
Run two-pass sum-product on the tree. This is a per-frame approximation:
correlated HMM evidence may be counted twice, and a tree cannot represent
all higher-order dependencies. No future samples or test labels enter scoring.

Calibrate channel thresholds on healthy points from 912000–912023.
Evaluate once on 913000–913015 against conditional HMM, FACD and HGB.
Require recall above 0.8399375 and each comparator, positive paired
16-seed bootstrap 95% recall bounds against all three, FPR at most
0.0159102 and paired FPR upper increase at most 0.002 versus conditional
HMM. Use 5,000 seed-block resamples. Require p95 at most 10 ms per
scenario, peak at most 2 GiB and elapsed at most 300 seconds. Preserve all
counts and failures. Exact enumeration is a small-test oracle, not a
production backend. No tuning on the held-out block.

## Held-out result

Rejected. Tree recall was 0.9694375 with FPR 0.01389486, compared with
conditional HMM recall 0.96934375 and FPR 0.01283549. The paired recall
interval against conditional HMM was [0, 0.0001875], so its lower bound
did not exceed zero. The FPR upper increase was 0.00147488, within the
declared 0.002 bound. The candidate passed the paired FACD and HGB recall
comparisons. Its p95 was 7.23 ms, peak working set 317,030,400 bytes and
elapsed time 26.97 seconds. Resource limits passed.

The [raw report](results/tree-coupled-faults-20261227.json) retains
768 paired cases per arm. The independent verifier recomputed counts and
intervals. Its SHA-256 is
`ce65e00803863167c649d854e7ff5444783589b951f98171d351e689f843fa7d`.
The test block is exposed. The candidate remains research-only.
