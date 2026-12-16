# Independent-emission fault-state confirmation

## Preregistration

The conditional-state experiment in report 23 passed its numerical gates,
but its independent-emission ablation had better recall and FPR. The new
candidate uses that ablation as a causal state filter. This is a supervised
two-state Markov model combined with the frozen FACD score. It makes no
claim of a new general HMM algorithm or field validity.

Retain fit seeds 161000–161015, score bins, Laplace smoothing and all model
parameters from experiment 23. Calibrate a pooled threshold on fresh healthy
seeds 172000–172031 at FPR 0.0159102. Test once on fresh seeds 173000–173015
across all 12 families and four severities. No earlier test block may be used
to tune this candidate. The conditional filter, FACD and HGB remain matched
comparators on identical supported observations.

Require recall above FACD, HGB and 0.8399375, FPR at most 0.0159102 and
positive 95% paired seed-block recall-gain bounds against FACD and HGB using
5000 resamples. Require recall at least as high as the conditional filter and
FPR no higher. Require end-to-end p95 at most 10 ms, peak memory at most
2 GiB and runtime at most 300 s. Use the validated native numeric FACD reader
and record its binary hash. Preserve failures and report the matched ablation.

Production adoption requires separate reproducibility, integration and
operating-site validation. Synthetic labels cannot establish field efficacy.
