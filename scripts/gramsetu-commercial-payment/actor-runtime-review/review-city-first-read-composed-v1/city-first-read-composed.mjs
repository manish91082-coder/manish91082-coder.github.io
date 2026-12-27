// Detached TEST composition. The host must supply reviewed bindings and a
// signed observation verifier. No route, store or workload is installed here.
import {createCityFirstReadReview} from '../../city-first-read-review.mjs';
import {createCityReviewedNeonSession} from './city-neon-key-binding.mjs';
import {createCityFirstReadPgPorts} from './city-first-read-pg-ports.mjs';

export function createCityFirstReadRuntime({
 enabled = false, binding, observeAdmission, cookieName, fetchAuth,
 catalogueRole, ownerRole, catalogueTransaction, ownerTransaction, clock = Date.now
} = {}) {
 if (enabled !== true || binding?.mode !== 'test' || typeof observeAdmission !== 'function') {
  return createCityFirstReadReview();
 }
 try {
  const getCurrentSession = createCityReviewedNeonSession({
   mode:binding.mode, baseUrl:binding.authBaseUrl, issuer:binding.authIssuer,
   audience:binding.authAudience, allowedOrigin:binding.origin, cookieName,
   reviewedKeySetSha256:binding.authJwksSha256, fetchImpl:fetchAuth, clock
  });
  const ports = createCityFirstReadPgPorts({
   mode:binding.mode, database:binding.database, catalogueRole, ownerRole,
   catalogueTransaction, ownerTransaction
  });
  return createCityFirstReadReview({enabled, binding, observeAdmission, getCurrentSession, clock, ...ports});
 } catch {
  return createCityFirstReadReview();
 }
}
