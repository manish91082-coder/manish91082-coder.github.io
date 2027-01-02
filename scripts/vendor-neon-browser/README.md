# Pinned City operational browser SDK

This vendored bundle is used by the **isolated City operational QA and public-candidate package only**. Ordinary source-tree/legacy pilot clients retain their existing configuration. It has no credentials, application endpoint strings, or private fixtures. The source lock is checked by the packager but not deployed.

- Official npm package: `@neon/neon-js@0.10.3` (Apache-2.0), npm dist integrity `sha512-1AvmTCqwwwsSZg5ETq1FcYs6+k5ZDeGQ60To+UDM0IdBO2aJSEQcadH80IgKiwTmxeId2hH+IBfsn1hm9LOGCA==`.
- Build tooling: `esbuild@0.25.12`, pinned exact transitive lock. No install scripts are required; the platform-specific binary comes from the lockfile.
- Bundle exports `createClient` only; native app APIs unchanged. Browser ESM, target ES2022, 272 inputs, no external module imports, legal comments preserved.
- All 15 contributing packages' license notices shipped alongside the bundle. The Supabase PostgREST package's MIT license absent from npm distribution was recovered from the upstream exact npm gitHead 53949f32338b02982ee32a9822547222f65b092a, root LICENSE.
- Isolated clean rebuild from lock passed byte equivalence. Public npm production dependency audit reported 0 known vulnerabilities at that check, not a guarantee of future security.

Rebuild in a clean isolated temporary checkout (do not modify the release source bytes):

```sh
npm ci --ignore-scripts --no-audit --no-fund
./node_modules/.bin/esbuild entry.mjs --bundle --platform=browser --format=esm --target=es2022 --minify --legal-comments=eof --metafile=bundle-meta.json --outfile=neon-browser-sdk-0.10.3.mjs
sha256sum package-lock.json neon-browser-sdk-0.10.3.mjs neon-browser-sdk-NOTICES.txt
```

Expected hashes:
- lock: b673f34d424df0f0ca6c0a38ead71b51d68defb4b4f21d2d1e83a72e64e90224
- bundle: ad1e4fcf83c310b981c0125292b0dd15b0fa2b5014fcf20ceec3df06f5141034
- notices: 668f474ae661d6474a4b127b72f255e7aba43fa5d19984c1e373bccd4a17da3c

Any future version change needs a new reviewed lock, rebuilt audited notices, package integrity constants, fresh exact SHA and independent hosted acceptance.
