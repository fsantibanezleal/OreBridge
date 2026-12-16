# Prospective confirmation of conditional fault-state filtering

## Protocol

The conditional filter passed the original numerical gates in report 23.
Report 24 tested an independent-emission alternative and found a recall versus
false-alarm tradeoff. The conditional result in that report was secondary.
This experiment prospectively tests the frozen conditional filter on new seeds.
It does not establish a new general HMM method or operating-site efficacy.

Keep the original fit seeds 161000–161015, fixed FACD checkpoint, score bins,
transition smoothing and conditional emissions. Calibrate both variants on
healthy seeds 182000–182031 at the existing point FPR target 0.0159102. Test
once on seeds 183000–183015, all 12 families and four severities. Compare
conditional, independent, FACD and HGB on identical valid supported points.
Do not tune on the test block.

Require the original recall, FPR, paired FACD/HGB recall and resource gates.
Against the independent variant require a paired 95% lower recall difference
of at least -0.005 and a paired 95% upper FPR difference at most zero. The
recall margin permits at most one additional missed positive per 200 points
at the confidence bound, in exchange for evidence of no increased false alarms.
Use 5000 paired seed-block resamples. Failure of any gate rejects confirmation.
Use the native FACD reader and record its hash. Preserve all case counts,
thresholds and failures. The working assumptions and limitations in report 23
still apply. No field validity or production adoption follows automatically.

## Result

**Rejected.** On 768 cases per arm the conditional filter reached recall
0.9695625 and FPR 0.00794893. The independent filter reached recall 0.97175
and FPR 0.00853391. The paired recall difference was -0.0021875 with 95%
interval [-0.00565625, 0.002375]. The FPR difference was -0.00058498 with
interval [-0.00257772, 0.00170745]. Both preregistered comparison bounds
failed. The candidate passed the original FACD/HGB recall and resource gates,
including 8.09 ms p95 and 190.3 MB peak working set. No acceptance follows.

The [raw report](results/conditional-confirmation-20261216.json) has SHA-256
`18dc5d7da7e5ac9fc60bf74cdd169e08056b48fc3a813c794554d508b305368b`.
`scripts/check_conditional_confirmation.py` independently recomputes all case
counts and paired intervals. The native reader was compiled from the checked-in
source and its binary digest is recorded in the report. The fresh test block
is now exposed and must not be used to tune a successor.
