# Mixed issuer SQLite startup review, version 1

Use Node.js 24 and a local clone of the GramSetu canonical repository (with the
exact input commit present). The test package has no remote requests, provider,
managed identities, real data or actual payment.

```sh
bash /path/to/review-v1/run.sh /path/to/repo candidate
bash /path/to/review-v1/run.sh /path/to/repo negative
bash /path/to/review-v1/run.sh /path/to/repo reproduce
```

The candidate command checks the original three tests and the non-WAL negative
fixture. Reproduce isolates the original two-process test in private temporary
storage. A match requires SQLite's lock error at privateDb. An inconclusive
run exits 2. The fixture creates separate local stores and removes them on exit.

The frozen input is e2b8ef82401b6324eb2222f6885a935dcc8b450e.
The original fence SHA-256 is
ba83d8311c367873737f45735a54560aefb1e2c5c00e6a8eef3360a80f0597f5.
The expected candidate fence SHA-256 is
186c4a010724c0c07c0057a90cef881167edf7aeb7026b3f64fb4857c72a3b99.

Review scope is the existing 3,000 ms bounded wait installed before SQLite
journal handling, WAL initialized only for a fresh store, WAL verified on
reopen, and connection cleanup on setup failure. No change to dispatch,
rollbacks, identity, or claim authorization.

## Proposed CI binding

After independent approval, add a separate job named
`mixed-sqlite-startup-v1-review` to the existing closed actor-runtime review.
Pin the reviewed runner and revision, check out the exact PR head with the
baseline Git object available, use Node 24 and run `run.sh . candidate` with
read-only repository permissions. The runner verifies both the frozen input
manifest and patched output. Keep the original job and its checksums in place.
Use `negative` for a focused regression check. The intermittent `reproduce`
command is for review and diagnostics. No extra attempts to obtain a pass.

This package is a source-only candidate. It has no CI or hosted admission
authority. Preserve the production and provider gates.
