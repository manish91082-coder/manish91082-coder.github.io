/**
 * Parameterized server-only PostgreSQL adapter for proposed 0151 (wrapping 0144).
 * runCommitted(sql,parameters) must run exactly this statement on the approved
 * private server connection and resolve only AFTER transaction commit succeeds.
 * Never use a browser/Data API token or a client-exposed arbitrary query route.
 * This module neither opens connections nor grants permissions.
 */
export function createCommercialPostgresLedgerPort({runCommitted}={}) {
  if(typeof runCommitted!=='function') throw Error('commercial_committed_db_executor_required');
  const ctx=o=>{
    if(o?.provider!=='RAZORPAY'||!['test','live'].includes(o.mode)||typeof o.accountId!=='string'||!/^acc_[A-Za-z0-9]{1,100}$/.test(o.accountId))
      throw Error('commercial_db_scope_invalid');
    return [o.accountId,o.mode];
  };
  async function call(sql,args,nullable=false){
    const result=await runCommitted(sql,args);
    if(!Array.isArray(result?.rows)||result.rows.length!==1||!Object.hasOwn(result.rows[0],'value'))
      throw Error('commercial_database_result_missing');
    let value=result.rows[0].value;
    if(value===null&&nullable)return null;
    if(typeof value==='string'){try{value=JSON.parse(value);}catch(_){throw Error('commercial_database_value_invalid');}}
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('commercial_database_value_invalid');
    return value;
  }
  return Object.freeze({
    authorize:o=>call('SELECT gramsetu_payment_runtime.authorize($1::text,$2::text,$3::text) AS value',[...ctx(o),o.operation]),
    claimIntent:o=>call('SELECT gramsetu_payment_runtime.claim_intent($1::uuid,$2::uuid,$3::text,$4::text) AS value',[o.userId,o.orderId,...ctx(o)]),
    completeIntent:o=>call('SELECT gramsetu_payment_runtime.complete_intent($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::text,$7::text) AS value',
      [o.paymentId,o.claimId,...ctx(o),o.providerOrderId,o.providerOrderStatus,o.receipt]),
    async markAmbiguous(o){
      const result=await runCommitted('SELECT gramsetu_payment_runtime.mark_ambiguous($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value',
        [o.paymentId,o.claimId,...ctx(o),o.providerOrderId??null]);
      if(!Array.isArray(result?.rows)||result.rows.length!==1)throw Error('commercial_ambiguity_not_persisted');
    },
    buyerStatus:o=>call('SELECT gramsetu_payment_runtime.buyer_status($1::uuid,$2::uuid,$3::text,$4::text) AS value',[o.userId,o.orderId,...ctx(o)],true),
    findBuyerIntent:o=>call('SELECT gramsetu_payment_runtime.find_buyer_intent($1::uuid,$2::uuid,$3::text,$4::text) AS value',[o.userId,o.orderId,...ctx(o)],true),
    findProviderIntent:o=>call('SELECT gramsetu_payment_runtime.find_provider_intent($1::text,$2::text,$3::text) AS value',[o.providerOrderId,...ctx(o)],true),
    findRefundBinding:o=>call('SELECT gramsetu_payment_runtime.find_refund_binding($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value',
      [o.paymentId,o.refundId??null,o.providerRefundId??null,...ctx(o)],true),
    recordEvidence:o=>call('SELECT gramsetu_payment_runtime.record_evidence($1::text,$2::text,$3::text,$4::text,$5::text,$6::uuid,$7::uuid,$8::jsonb) AS value',
      [...ctx(o),o.kind,o.providerEventId,o.digest,o.canonicalPaymentId??null,o.canonicalOrderId??null,JSON.stringify(o.data)])
  });
}
