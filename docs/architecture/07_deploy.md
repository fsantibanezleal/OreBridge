# Public delivery and site commissioning

The single public target is GitHub Pages at orebridge.fasl-work.com. The client build identifies version and exact commit in build.json. Static replay artifacts carry their own content hashes. A release requires CI for that commit, completed Pages deployment and direct inspection of served version, routes and artifact hashes.

The optional FastAPI/OPC gateway is a site-local tool configured outside the public bundle. It is not a second public hosted copy. Node identifiers, credentials and private certificates stay local. Public HTTP success or a rendered synthetic scene does not prove a site source connection. Site commissioning needs the actual graph mapping, source/time policy, authorized read access and owner acceptance.

## Release artifact promotion

CI builds the site once. On main, after all checks pass, it retains the
generated site for two days as an artifact named with the exact commit SHA.
The Pages workflow downloads only the artifact from the successful main CI
run, verifies build identity and the configured CNAME, and uploads it to
Pages. Deployment and live verification share one runner. The workflow does
not reinstall npm dependencies or rebuild the site.

A missing, expired or mismatched artifact fails the release. Rerun CI on the
same main commit to regenerate it. The live check still verifies the deployed
SHA and routes. Training, browser matrices and capacity experiments run locally.
