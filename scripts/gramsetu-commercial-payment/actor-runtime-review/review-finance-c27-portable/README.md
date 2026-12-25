# Finance c27 source-only reproducible review recipe
This is a detached CI recipe for already-reviewed V3 original browser and V4 durable read-only recovery. No enablement flag, host deployment, production grants, remote writes or real funds. This folder contains **source only**; never include local logs, review ZIPs, caches, test DBs or credentials when integrating. Exact original source files remain byte-preserved under v3/, v4/ and native/ and are checked against original-source-pins.json; run.py transforms **temporary copies only** into the explicitly portable derivative. Source and dependency Git object IDs are c27ff918b2b34c17dae3c031d73fb3840ea9b86b and historical 904507184a9e7e62ed56741269e3828c036eaabf. No mutable checkout used in the test. Source-pins verify c27 original UI; dependency-pins bind existing bridge, package lock and historical fixture scripts. Every native migration is checked against original exact SHA pins in unchanged verifier. Generated V3 patch/source and V4 recovery.sql must match prior frozen bytes. Closed flag remains null. Native test compilation scope is historical exact 132+0205–0246, not newest c27 migrations.

## Run in a disposable CI worker
The repository checkout must contain both Git commit objects (use full history, read only, no network at test runtime). Use Node 24 and Python 3.12. Example shell, from the recipe directory:
```sh
npm ci --ignore-scripts
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python3 -m playwright install --with-deps chromium
python3 -u run.py --repo /path/to/local/repository
```
The preparation commands can require internet/package permissions. No credentials, test host, payment-provider or network beyond package install required. Browser route requests intercepted to synthetic TEST origin only. Existing local dependency cache is optionally supplied via --node-modules, and Chromium executable via GS_CHROMIUM_EXECUTABLE. --lane v3 or --lane v4 restricts replay. Default all runs V3 2882 and alternate 2857 then V4 durable. Use a disposable worker; runner exports exact Git trees to temp, creates strict temp PGlite DB and deletes after tests.

V3 browser: role-specific signed capabilities, server-derived net/statement, correct original route, independent Finance/Ops, UNKNOWN after generation rotation, no automatic retry, fresh native reconciliation; default-null and outsider denial, statement/refund preserved. V4 actual isolated commits and process reopen: exact one settlement, read-only successor, old actor/session/replay/revocation denied. Portable derivative adds negative assertions for unbound preprepare, second successor and expired issuance; these require manual review, no automatic retry. No new migration or feature beyond original V4.

External gates remain: genuine managed auth/current issuer, native PG17 server concurrency, socket HTTPS hosted commit/ack loss, durable predispatch unknown intent journal, production approvals; not asserted by this recipe. Existing canonical packet/batch confirmation is the narrow committed outcome journal.
