# Local Core contract test

This opt-in test calls the real Core API using the built SDK and CLI. It accepts
only an HTTP API on a literal loopback address and forwards through a local
gateway to verify URL-prefix handling. It does not replace Core route handlers
or HTTP responses with mocks.

Start a local Core API with local internal-api and PostgreSQL dependencies and
synthetic project credentials. Prepare a private JSON fixture file containing:

- `apiUrl`: the local API origin, such as `http://127.0.0.1:3001`.
- `apiKey`: a key for the synthetic project.
- `otherApiKey`: a valid key for a different synthetic project.
- `functionId`, `cliFunctionId`: two active Functions whose names start with
  `sdk-contract-`. These are deleted and recovered by the test.
- `expiredFunctionId`: a Function soft-deleted more than seven days ago.
- `conflictFunctionId`: a recoverable deleted Function with an active same-name
  Function in the same project, representing a legacy name collision.

Keep fixture keys out of source control and logs. Run:

```sh
pnpm build
FUNCTIONS_LOCAL_FIXTURES=/absolute/path/to/private-fixtures.json \
FUNCTIONS_LOCAL_RESULTS=/tmp/function-contract-results.json \
  node tests/local/function-lifecycle.mjs
```

The test covers 204 deletion, Function recovery, repeated operations, 400/401/404/409
errors, project boundaries, SDK/CLI URL precedence, prefixed gateways, readable
CLI errors, and success output. Both active fixtures finish restored; the expired
and conflicting fixtures remain unchanged. Inspect the local database separately
to verify deployment and audit effects. This test must be rerun when the public
Core contract changes; package import/help checks do not establish compatibility.
