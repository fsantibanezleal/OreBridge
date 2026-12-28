# Technical report working source

The LaTeX source is a working revision for the 0.02.133 reference application.
The page header links to the previous published version. The version and title
in `product.json` continue to identify the published record until a new
version is reviewed and deposited. The working PDF has no new version DOI.

The contract appendix is generated with
`python manuscripts/shared/build_contract_appendix.py`. The method sections
describe the frozen experiments and their limits; the research artifacts in
`docs/research/results` retain the case-level evidence. The joint detector
is restricted to synthetic replay. Site commissioning and external acceptance
remain separate.

Build `main.tex` twice from this directory with PDFLaTeX, directing generated
files to the configured temporary storage. Before a new publication, run the
CAOS manuscript content and voice gates, obtain the independent review, and
reconcile the title, abstract, version and DOI with the actual deposit.
The content gate also requires manuscripts for the proposed methods that
do not yet have published records. No publication is performed by this
working source.
