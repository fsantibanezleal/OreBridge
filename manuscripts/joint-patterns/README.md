# Joint-pattern manuscript source

The working LaTeX source reports the frozen synthetic confirmation in
`docs/research/results/joint-confirmation-20261227.json`. It preserves the
precision and event F1 decreases alongside the recall increase. The source is
not a published or independently reviewed manuscript.

From the repository root, run `python manuscripts/joint-patterns/build_results.py`
with Matplotlib installed to regenerate the six vector figures and four result
tables. The generator checks the normalized source hash, matching case keys
and pooled numerical counts. Its output depends on the installed plotting
and font versions.

To build locally, change to this directory and run `pdflatex` twice with an
output directory outside the checkout. The working header intentionally shows
unassigned identifiers. A separate concept DOI, matching product metadata
and independent scientific review are required before publication. No DOI has
been reserved here. The content check currently reports the absent matching
`product.json` title. The combined comparison does not isolate the joint
prior from the logistic stack.


## Technical verification

Run `python scripts/verify_joint_confirmation.py docs/research/results/joint-confirmation-20261227.json`
from the repository root in the pinned verification environment. The verifier
checks frozen identities, matched coverage, pooled counts, paired intervals and
acceptance gates. The event score aggregates channel truths and alarms
separately at each time step. It does not match channels or count episodes.

The 2026-12-28 technical review corrected the interpretation of event F1 and
added an adversarial test of the scoring convention. The source builds in two
LaTeX passes. Independent scientific peer review and publication identity remain
pending. No publication was performed.
