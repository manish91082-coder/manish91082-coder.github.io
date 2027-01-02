# Detached City first-read TEST composition

The reviewed route wall and Neon Auth verifier remain at their existing
canonical paths. This package binds an independently reviewed Auth key-set
digest to the same JWKS response used by the verifier and dispatches to
separate scoped PostgreSQL transactions. It exports no hosted route. Actual
workload, ingress, effective role grants and managed session still require
independent verification against the authorized TEST target.

## Replay locally

On Linux with Node 24, PostgreSQL 17 and Python with psycopg available, run
from the repository:

```sh
bash scripts/gramsetu-commercial-payment/actor-runtime-review/review-city-first-read-composed-v1/run-native.sh /path/to/pg17/bin
```

The fixture starts a disposable socket-only PostgreSQL cluster in a private
directory. The test uses ephemeral synthetic issuer keys and synthetic
sessions. It verifies PIN and collection reads, owner-only orders, denial
of a wrong SQL login, unchanged business records and rejection of a rotated
key under the same ID before any further private DB call. Guest search
still works under its own scope. The package never provisions a provider,
configures a trusted origin or issues a hosted account.
