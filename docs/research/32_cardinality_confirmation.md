# Prospective cardinality confirmation

The first cardinality trial failed its additional no-increase FPR rule.
It improved paired recall while increasing FPR by approximately 0.00052,
within the original absolute 0.0159102 limit. This is a hypothesis for
confirmation and does not change the first trial's rejection.

Freeze the algorithm, smoothing, weight bounds, training seeds 161000–161015
and original conditional HMM. Calibrate both arms on fresh healthy seeds
272000–272031. Evaluate once on 273000–273015 across all families and
severities. No parameters are selected using the exposed 263000 block.

Apply the original absolute FPR limit 0.0159102 and require recall above
0.8399375, FACD, HGB and conditional HMM with positive paired 95% recall
lower bounds. As a prospective safety check, require the paired 95% upper
bound on the FPR increase versus conditional HMM to be at most 0.002.
This margin permits at most two additional false alarms per thousand
negative points at the confidence bound while retaining the absolute cap.
Report both FPRs, event scores, coverage and 5000 seed-block resamples.
Require p95 at most 10 ms, peak at most 2 GiB and elapsed at most 300 s.
Independently verify counts and intervals. Failure of any gate rejects
confirmation. Synthetic evidence does not establish site validity.
