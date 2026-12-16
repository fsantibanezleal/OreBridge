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
