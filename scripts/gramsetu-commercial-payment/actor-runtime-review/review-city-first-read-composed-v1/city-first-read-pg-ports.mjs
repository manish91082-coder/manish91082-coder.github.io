// Detached first-read SQL bindings. Each transaction callback must use one
// isolated login connection, await COMMIT before returning and discard it on
// uncertain cleanup. This module does not provision roles or connect to Neon.
const scopeSql = `SELECT current_database() AS database, current_user AS role,
  session_user AS login_role, current_setting('transaction_read_only') AS read_only`;
const offerSql = 'SELECT marketplace.list_city_commercial_pickup_collection_offers($1::text,$2::text,$3::text,$4::integer) AS value';
const actorSql = "SELECT set_config('request.jwt.claim.sub',$1::text,true) AS actor";
const orderSql = 'SELECT marketplace.list_my_city_commercial_orders($1::integer) AS value';

const pinPattern = /^[1-9][0-9]{5}$/;
const actorPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const rolePattern = /^[a-z][a-z0-9_]{0,62}$/;
const collections = new Set(['ALL', 'VILLAGE_ORIGIN', 'MP_LOCAL_FOOD', 'MP_ART_HANDLOOM']);
const validLimit = limit => Number.isSafeInteger(limit) && limit >= 1 && limit <= 20;

function singleRow(result) {
  if (!Array.isArray(result?.rows) || result.rows.length !== 1 || !result.rows[0]) {
    throw Error('city_first_read_db_result_invalid');
  }
  return result.rows[0];
}

export function createCityFirstReadPgPorts({
  mode, database, catalogueRole, ownerRole, catalogueTransaction, ownerTransaction
} = {}) {
  if (mode !== 'test' || typeof database !== 'string' || !/^gramsetu_stock_test_[a-f0-9]{12}$/.test(database) ||
      typeof catalogueRole !== 'string' || !rolePattern.test(catalogueRole) ||
      typeof ownerRole !== 'string' || !rolePattern.test(ownerRole) || ownerRole === catalogueRole ||
      typeof catalogueTransaction !== 'function' || typeof ownerTransaction !== 'function' ||
      catalogueTransaction === ownerTransaction) {
    throw Error('city_first_read_db_binding_invalid');
  }

  async function checkScope(query, role, readOnly, signal) {
    signal.throwIfAborted();
    const scope = singleRow(await query(scopeSql, []));
    if (scope.database !== database || scope.role !== role || scope.login_role !== role ||
        scope.read_only !== (readOnly ? 'on' : 'off')) {
      throw Error('city_first_read_db_scope_unconfirmed');
    }
    signal.throwIfAborted();
  }

  async function readTestOffers({pin, collection, mode: requested, limit, signal}) {
    if (requested !== 'test' || typeof pin !== 'string' || !pinPattern.test(pin) ||
        !collections.has(collection) || !validLimit(limit) || !(signal instanceof AbortSignal)) {
      throw Error('city_first_read_db_arguments_invalid');
    }
    signal.throwIfAborted();
    // The approved catalogue function uses row locks internally.
    return catalogueTransaction({readOnly:false, signal}, async query => {
      await checkScope(query, catalogueRole, false, signal);
      const {value} = singleRow(await query(offerSql, [pin, collection, 'test', limit]));
      signal.throwIfAborted();
      if (!value || !Array.isArray(value.offers) || typeof value.limited !== 'boolean') {
        throw Error('city_first_read_db_result_invalid');
      }
      return value;
    });
  }

  async function readTestOrders({actor, limit, signal}) {
    if (typeof actor !== 'string' || !actorPattern.test(actor) || !validLimit(limit) ||
        !(signal instanceof AbortSignal)) {
      throw Error('city_first_read_db_arguments_invalid');
    }
    signal.throwIfAborted();
    return ownerTransaction({readOnly:true, signal}, async query => {
      await checkScope(query, ownerRole, true, signal);
      const bound = singleRow(await query(actorSql, [actor]));
      if (bound.actor !== actor) throw Error('city_first_read_db_scope_unconfirmed');
      signal.throwIfAborted();
      const {value} = singleRow(await query(orderSql, [limit]));
      signal.throwIfAborted();
      if (!Array.isArray(value)) throw Error('city_first_read_db_result_invalid');
      return value;
    });
  }

  return Object.freeze({readTestOffers, readTestOrders});
}
