// Appended to the immutable fixture module in the disposable test copy.
test('restart rejects non-WAL storage and preserves the recorded claim', async () => {
 const { DatabaseSync } = await import('node:sqlite');
 const local = fixture();
 const inspect = (action) => {
  const database = new DatabaseSync(local.path, {timeout: 3000});
  try {
   return action(database);
  } finally {
   database.close();
  }
 };
 try {
  const fence = createMixedIssuerFence({...local.opts, initialize: true});
  try {
   const claim = await fence.claim({
    session: local.session,
    envelope: local.envelope(),
    cap: local.cap(),
    args: local.args()
   });
   assert.equal(claim.dispatchAllowed, true);
  } finally {
   fence.close();
  }
  assert.equal(inspect(database => database.prepare('PRAGMA journal_mode=DELETE').get().journal_mode), 'delete');
  assert.throws(() => createMixedIssuerFence(local.opts), /GS_MIXED_FENCE_CLOSED/);
  inspect(database => {
   assert.equal(database.prepare('PRAGMA journal_mode').get().journal_mode, 'delete');
   assert.equal(database.prepare('SELECT count(*) AS count FROM attempts').get().count, 1);
  });
 } finally {
  local.close();
 }
});
