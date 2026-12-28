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
