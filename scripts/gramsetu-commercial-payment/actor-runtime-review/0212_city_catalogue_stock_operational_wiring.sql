-- 0212 REVIEW ONLY: prelaunch catalogue/source inventory/custody operational lanes. No real grants or activation.
-- Exact assigned-only 0210 6a1f4769b011d5e00df29beab247459aae250ce3e5bd281392db34a978aad317.
-- No shopping release dependency; separate exact operations reviewer grant; no browser evidence SHA.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0212 requires closed empty registry';END IF;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.prokind='f' AND strpos(p.prosrc,'auth.uid()')>0)<>104 THEN RAISE EXCEPTION '0212 direct identity inventory drift';END IF;
 FOR r IN SELECT * FROM (VALUES ('gramsetu_actor_crypto.digest(bytea,text)','e38ffb5ad5e51556f75e8d07b701458f042d627bc05ff87d4e1426f750828f70','dab440e06d2ec1df36f3287fec02eac12a47a62063938e1aac6648560f8a6f3e','postgres',NULL),
('gramsetu_actor_crypto.digest(text,text)','fb9332118629bf9eb75c4ffd34a24e5c7126016d6cc9f8f4ae30852033e9477d','dab440e06d2ec1df36f3287fec02eac12a47a62063938e1aac6648560f8a6f3e','postgres',NULL),
('gramsetu_actor_crypto.gen_random_uuid()','f5f7f9ded0593e0a20f378fdfb8c66a555009a1f7543efee33ac0bff79dea055','600f08487579ac8fe2c6eda7a606c7020194429229371cad540e80d6f4210ccb','postgres',NULL),
('gramsetu_actor_crypto.hmac(bytea,bytea,text)','8b36ff0c80185584aaaa5b2d0e9dd1cc51844e1b8be5eed8a1d7809e9be0ea4a','0de282a244cf286348d0d43813dd3a2feef5299aaa578ae02c537c8a529514fb','postgres',NULL),
('gramsetu_actor_crypto.hmac(text,text,text)','94a5046baa780bd3b7238aafbfe4384237e13e4a87c02379b1688704914e37fa','0de282a244cf286348d0d43813dd3a2feef5299aaa578ae02c537c8a529514fb','postgres',NULL),
('gramsetu_actor_private.canonical_arg(jsonb,integer)','23d77d2c69976e4e8c687a18ccb66f763e4cd005872bed6cc9c9aee72486955a','ee0a3644a9149b0370d3e2aaca4ecaa7f1b25320e28e39cfcce95834d8c70e26','gs_live_actor_proof_owner','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner,gs_ops_proof_owner=X/gs_live_actor_proof_owner}'),
('gramsetu_actor_private.current_binding()','772b71fc1e4f12074f6546405ed963f62a67735070c1fa868adc801a1839a35a','1a6a9e77896185097af8f56f46ebe2629bd862394a5daac3ac21cd68786c5031','gs_live_actor_proof_owner','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner}'),
('gramsetu_actor_private.effective_allowlist_sha(text)','907c52b8fd942f662ab69a00ea7cca64f08835f5fc3e1687bc28f5bdc18d6cb9','432a964ae70cc891e603d72fe019f9182a2f0e0fc08a1389dc083dda83837a86','gs_live_actor_proof_owner','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner}'),
('gramsetu_actor_private.release_current(uuid,text,text,text,text)','f0c6de8041558f87710a0c57e9b3481f86c92cf9228cf0ac397b8aa2cbe083c2','198d597c34ca7906e9e22298edb234ece9a3f04500eece9d23755f90e5855252','postgres','{postgres=X/postgres,gs_live_actor_proof_owner=X/postgres}'),
('gramsetu_actor_private.resource_current(uuid,text,uuid,boolean)','e9ef1dba179327dd41a31e4ca51f4be3aacaf65676e0856080dde3ab2b2ee40e','812031a7d4d2fa66716ed16fb91e0f6c0860359f173571787cec2ca221db435a','postgres','{postgres=X/postgres,gs_live_actor_proof_owner=X/postgres,gs_live_actor_wrapper_owner=X/postgres}'),
('gramsetu_actor_private.reviewed_actor_wiring()','15de2bd28945853d787285c7b3fbe4f63e91c89e87915ba9c282199fd37025a2','f314251eee972ba6702abe6315463188cda876208f49bec46a8ed79cdda18b4a','postgres','{postgres=X/postgres,gs_live_actor_proof_owner=X/postgres}'),
('gramsetu_actor_private.verify_bound(text,text,uuid,jsonb)','0b1d35f73f3d813ec395ff53fc0136bfb8c0fdbdbb2fa7cba1a8e4e9198608a1','4b8e8a0972e800a90ec3030ca6fdb5f3b6c2d8abd484631a2ed6b31e60283381','gs_live_actor_proof_owner','{gs_live_actor_proof_owner=X/gs_live_actor_proof_owner,gs_live_actor_wrapper_owner=X/gs_live_actor_proof_owner,postgres=X/gs_live_actor_proof_owner}'),
('gramsetu_ops_private.bound_scope()','b1ec8be25d7878b55ff20d6090850c48292b04502b0e0724dc2b93fcff2fe727','9b6499bc1d7bcdc7ac2db2a8d8cbeabc02563ea1875c37d3ecfa0abbdc11279a','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_wrapper_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.current_grant(uuid)','90bf8fc12d259b045148b4a7293cd82854945bb0a8c90cd4cc4599d7a5a8660f','47644ed25e77b7df8ece2eeecf7a2ea3b5d9096f0b218d367c874d6cd3a534cc','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.current_lane()','460c764d5b801360bd759013d14363e3d859c6c64301ff5f90390eedc99b0991','9a8e035106b25b933d3119ecc80aeea3c488bf0cdaa9c99e8c26fe23f6286122','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.effective_allowlist_sha(text)','327154f8c21a1cd4c1f255549be10688c4b36a30eeae94a0f6913a0a2b1aa6db','4b6d4ba55699a723b5bcd12b732524e8f0ce6a5694ddec5fc5143d890e9fd7be','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.grant_scope_sha(gramsetu_ops_private.operation_grants)','236bded22c0f784ccc738a7e2a501199fe8e091759ef76a93b49cefe4e53535a','419bd6f8ca8334c660b460cb944c8fe180dc9cb80726120de2a8a04df2d0595c','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.independent_reviewers_current(uuid,uuid,timestamp with time zone)','ad1567df127e423fad15a0d933223c495c9e2a9f3d10e21a6043e5b54428b92d','0eb68a4e8ad912633ae10542c38c5532022cfe09e7293dd8bbf280fb484f4546','postgres','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'),
('gramsetu_ops_private.reviewed_wiring()','14ec4e9a9036530f580c698c5fd2bef33361315adef99c32bd990391b9c7ce34','f314251eee972ba6702abe6315463188cda876208f49bec46a8ed79cdda18b4a','postgres','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'),
('gramsetu_ops_private.staff_lane_current(uuid,text)','4043022d1ef810a047ee46f3509573635d593d1603b48c91b9041239eba95660','56ba448ebce64c19574771bd5c6d68518d12e4db433f539f88b240f45bdd917d','postgres','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'),
('gramsetu_ops_private.verify_bound(text,text,uuid,jsonb)','f8376caa29b9ce546b0bf8ec7033a28a6404bf19602d47d90361d015ede23394','883ee72e30cdcad1cc2b9c46442639746fc4938c2814dad868629d35d7e210b8','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_wrapper_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)','2784920cf88605408e1ab2dfc0e78e86eaffc17924ab8a54bf8e1f0a860b68dc','06b75cfed5f8103e83a468ae95c25e14c247015b2e0ee7c61622624dbd456da7','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_verifier_rpc=X/gs_ops_wrapper_owner,gs_ops_activator_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.activate_city_commercial_business_role(uuid,uuid,boolean)','b243ced3671a112ed1b32940ec59a6a29e694040ee1ee5152a6a9dd911473832','ef091252f35653f7fb8b3716d4d599277e7cb3d1af7c375be0cd0610c16510ae','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.activate_my_city_commercial_buyer(uuid,uuid,boolean)','fe6bb17ff43e73f4c95568b00b9ae9bc3b27e06da64b19643bd706825cff4e06','c6b25db2971b185b93fd9aa72f8ad2aea569df051d8f439b43c07361b04ab20b','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.attest_city_commercial_business_role(uuid,text,uuid,boolean)','a5a66293243f7b8879fe81b5f067fc70e7a92277bed4530618934eb624d52e5c','d5bd8fcef744c38e8e87b2aa952817fc89cf23cffa5316ee98d3b1a2ac9cf5d1','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)','7f868c8b9ee348cf1f02d7432a8b4a54b5044da0122529eb591eed908417c9d5','575c68bd8cbad4f485fb0de78d935a5f0f884189671f57bda807993bb15d4341','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_applicant_rpc=X/gs_ops_proof_owner,gs_ops_verifier_rpc=X/gs_ops_proof_owner,gs_ops_activator_rpc=X/gs_ops_proof_owner}'),
('gramsetu_ops_runtime.bind_city_commercial_pending_role(uuid,uuid,boolean)','36e3a6e60dbcf25c64e9554b01487b8643fb0928667f89109cfd302ef33f2d28','7971898e719f79fe888505a375936fdf62c5e00b79241f2073d9c69d08e37fc3','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.challenge(uuid)','1417b07eee9c3f91bbdd19a0c49d25f05d86a36376fdef681859eb741b90065f','d3bc96f24592b79be032aa12e36a234f2f1ae317b52129e822c39a0014bddcdb','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_applicant_rpc=X/gs_ops_proof_owner,gs_ops_verifier_rpc=X/gs_ops_proof_owner,gs_ops_activator_rpc=X/gs_ops_proof_owner}'),
('gramsetu_ops_runtime.confirm_actor()','70dddd9f59fefd3d62384f3775c008b7b007d4ff84e261d60d573d73dcf79514','2af5b2f7f132117e57f4ce07ac11bcc8dbf91c41bf480fde362c9035d0e74851','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_applicant_rpc=X/gs_ops_proof_owner,gs_ops_verifier_rpc=X/gs_ops_proof_owner,gs_ops_activator_rpc=X/gs_ops_proof_owner}'),
('gramsetu_ops_runtime.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean)','7f9128ff9620ad4a399cf5e6b58a3084db14a98c8f67b446d7e46cc361c4deea','03cfc13943bc13ec2d67545e83bc49f665447de683634c53540f85e4ce31b96f','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.list_my_city_commercial_enrollment_review_work(integer)','123cabe4ff07d5f28a3843b24fed19a5677ed86960b7304defe8984f843a29f6','a9df7c2b50d1d2cca19d09479aaeaafdc349abc4eea4da672d24df0bbfb307de','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_verifier_rpc=X/gs_ops_wrapper_owner,gs_ops_activator_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.list_my_city_commercial_membership_documents()','daa3ba7dc631192ebb2fb65f7a417a7ee4fdf34248445f7e65e94eeacebe08f7','8b5cd0c9e55347904747450fcf45368a9115b709632d844d007491ab1c4c7855','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.read_city_commercial_enrollment_policy(text)','0ff3d2a0c520e54c3320dd48c83c0aa69acacf9224ef47c4fe51c8a65a567bd5','7d96a4c2b6503805c8026949e8fc40986e75fd943c9a1a90741d9869b91e95f5','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.read_my_city_commercial_actor_activations()','120def7cf18af7d55f41d0c71b8f9d3f0c34ec86b41a7d6106b81dfdc79f390d','110e7714e44dcc988b4d857c43148ef4999c313b721708df15044b14a64bfcec','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.read_my_city_commercial_enrollments()','e1f233f7858c315e312a07bf92640da237cf00edc66012fb45eb7eed73faef2b','7a87d75030d7ffad3c625edd44699f497e5eacdb8805bd90575c316749b31b35','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.read_my_city_commercial_membership_document(uuid)','a6e3d830561903fc9e98a41380739270333372035c8f3c426516bcd360a45513','6472483d3ee4fcfb6adbd9047a8f48387a45f242dab5b096d2a325b5b783b32e','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.review_registration(uuid,text,text,uuid,jsonb)','bc5ef0cc7ec6c5cb1757977fabc266641b773b457430f261d6e37318ba7cab70','8b1baa2e696516efe30df970c4fefff4427c0789084c4d6e37822de148f016ef','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_verifier_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean)','998181e88a7850353a84a6bfcde748dd47d9b636cd5518df8a1a575ff9e674e1','dac744f2f9813f1761962d700fd7f143fb18fa73c8054b4e7a4f69cdfeb8966c','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('marketplace.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)','1809def963dce0f78364d18689100765e9dc3570321bcf9c4b78cdaaa74011ec','1d14ae3f93fe6e8e6bc9acc0805f42dada2ab4e22894ba1e23d3757a58c556b7','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.activate_city_commercial_business_role(uuid,uuid,boolean)','b37e8174dec255e41c6742bba3e8aa3be51675e90b961da33c6d0282e041ec95','fc535d3ca9a6e67a07f09f566cd6c8e91b250ebeac100866c912483f36ead031','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.activate_my_city_commercial_buyer(uuid,uuid,boolean)','6dbf3c28416f575b7a3fe6230c0ebd219780ef1a6c0b6cc08e611bebd1109d74','407cdb2f8642420cbd24fbf7841b93ff28a3da47c8d7ab9fa8fde76da29e512c','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean)','1832419438ad3d4de5ecbc7c609deae914b0a3195fa849fe1859c9bd52760313','494f245c82808c9c0f0808a1aa8da84ab5f99a4c7d3749fe2d9aaac21903fd48','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean)','cb4d0c81acac8e297d3bd4e88d5049588389c064aebf98dc1e33338e0ef04228','ece953b018d003d9f8fa71bcf39282b83b739119fc35632ab688a8d207826b53','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.city_commercial_actor_activation_is_current(uuid)','7107a2968011e08af4f8413c6951c0df6f652011ec76e3c1cacff7c82772bb6a','a96177c68d6a1884c3c3b53d0e89dce0c5a97196e06bc36128d3e0a655438411','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_delivery_admission_is_current(uuid)','aa434095e09016ac9e43363556f87b5d4ae350dc7425f3c59aee8f2348411288','089e48e3a4d25c93decb59a18397f2b73a97491b58c1f16ca4ea01130991d84e','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_franchise_retail_operator_is_current(uuid,uuid,uuid,uuid,text)','1cad9fbe33740c47e19f129df9dc40307ca85bee6e52ace56d7ded050072ee0c','4ac21b376e108197cd424395258f9bffd123e08a9e0855295944722f56cb37bb','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_franchise_retail_review_is_current(uuid,uuid)','ef2b47987aeda138c25ab18cd89dadffd9d85c5ba7d4184235115cae1f8e0581','d487307a3f15b46fdd6cb6af1f27b03dc2005c3742775d2a96d39e7dafb80078','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_franchise_retail_scope_is_current(uuid,uuid,uuid,text)','7fb75edecd50b9489a1e30f3e9224353621ce733b3f4fae5690c2fc04fce2301','d6173c914567576e934f1163a49167cd6fb965311eb8417f7cac834d38346264','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_inbound_context(uuid,uuid)','3dcd8915f084b8f25dcc8971448787aa060be90e8a8d41d9b30160cf141979e5','b6ea2b7a0ad06490f2baa25080541576c92ff382118d06f720781de12497a13a','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_live_launch_metadata_current(uuid)','132586d7df64910cd485e9463b292be8c70c0cb59aded72aadae0e0b8c54252f','acda449a275a12dc38b0594a142ffb9a0077bdb340c90bf9c771bf2aff629b2e','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_live_launch_order_current(uuid)','dc9d714a767b1cac2622300adaf1e13f4200be0ad1d8b401202919f05b8c390f','c7c6ab32d616a9007776477b8d7da2a342f43c0d892dcf6bf145aa381860ed2f','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_live_launch_scope_current(uuid,boolean,integer,bigint)','7113367c9d2ac9a4034240cd2a8267b40d19fa485b0fe701642f46067b2ea236','53da6adedddc3449dcdbafc6e1662e0efb2aa07b1ac6defcece0f4e67e2bd3b0','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_lot_is_current(uuid,uuid,integer)','1e65adbf6738ad036f6c0608fc56f1fd0e720a8be45cdc0de933a5ecf69f7ab3','d8bad61c0bdc88de339ea64b4df4796c4f3a0d3d6fe3b86fdaa11976c444da5c','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_offer_scope_is_current(uuid,boolean)','757d4e5598b870358e9d0ee2525caccd42ff6c02d35dd1177dc422a410c23cd3','dfb46f4acef503baaf03b2f50dbcb007311a4739d55d3aa0d73a84b44dbd1898','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_producer_site_is_current(uuid,uuid)','bf5ac8a08aa90f9b1f3ee4942ee168084990e686e69eb7590eab890d1bf96062','033f2cbdb5ce563e5a8555797d171bfc785a61b5bfdf7021d03f8b302a8f5a46','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_retail_offer_lot_is_current(uuid,uuid,integer)','5aa5c9627e9d32915d44afc80d5f67575ffaef53bc9b1de8745208299382a716','39dce9c6e24bcd28b7665be818d3b3dba8d2d0f84145eb720bb8645c8a3193e8','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_retail_offer_scope_is_current(uuid,boolean)','99c77dff161236cb4d8b640888dfc5aa22a1aa262088950ebe7dc4f4aa48cc7e','788efbd199cbfb54864b3bb8908fd9f4d9cd808b39a92aef7328cef5adaae741','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_scope_lot_source_current(uuid,uuid)','92be2cdd0afc5a6bcb2dce8504ea7420aa7eca988a1e769e5f9e1c1dd0e08e44','e626c4d94693bb95d8139d6f15dee1d7c8a2b3b7788c72b33bcfa554f7bd1259','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_scope_source_current(uuid)','37ce9bb624fcae4eef0bee05ae29f353575ccf6bd391dd8ae954ea4304e520cc','8bd1ed650d4a1b54247e717563b20845cc18b6b82944ea517dfd61bbf5361621','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_source_lineage_current(uuid,uuid,uuid)','6462422f1b51c1c9e1f39e8515396573bd4efe8ac55f8fa1b474641f22d6e997','d4b6b43c41a4433a36dcb7f3488130ca7fa48f30833930343c15a0a56f66714d','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_wholesale_title_lot_is_current(uuid,uuid,uuid,uuid,text)','0fd33b8f204bfe3cbe9ec95191b2d22dad7cd630150e9c6a59abec42c24ca033','e72b3af3a484fe906cd7ae46e614d1565966b1cafb2a43ed20067ab490499d87','postgres','{postgres=X/postgres}'),
('marketplace.commercial_finance_review_current(uuid,uuid,timestamp with time zone)','bcd829ff1ec3f4a96fdbcd497004323a2fcb27a9979700bffb2eaf896bdd3fec','1da268494dda8928e84fc32b18727479702b30cab65ff562b0c0a2d7f495ba20','postgres','{postgres=X/postgres}'),
('marketplace.commercial_merchant_account_is_current(uuid,text,boolean)','c150e89b765b99ec82a81958b4593a70d1586e1323246e1b50655d867a184236','000cf7931dde9d033b51afc3f85e2438945ad57187e90e901c3c9067e93f12aa','postgres','{postgres=X/postgres}'),
('marketplace.commercial_merchant_scope_is_current(uuid,uuid,text,boolean)','5fdd9021484710b71d5512577d1ef17daee27b35c5368e15f33e14bb0cd87ed9','d194012b95f8c47d9cb59605c10d665991b1c888f5588cd5b1013c0d0114037f','postgres','{postgres=X/postgres}'),
('marketplace.commercial_payment_mode_matches_database(text)','00e1a6c4c38f60605ce88ff2a62511057a117ec2cdba668e959b918b85e0003b','770d03f67715d79e891851ab98cdcd6553d2434881bde0a1881b5ee82024df3c','postgres','{postgres=X/postgres}'),
('marketplace.confirm_city_commercial_catalogue_producer(uuid,text,uuid,boolean)','0de39f9ea8b82d10000c8bdfaf3621a4b2146725d15e70555e0964d66af51c5d','3edbd19d5db790b12cc9310bf231e4dde316e452dece73cc03a8ff3acdf67db8','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.current_auth_user_id()','91a2d73e5827bd75b9fb2e55ce995a77827bfc32d20b684f9b6f3fb885433429','1346048c8cf1f204c4c4f5c3b88f30d5853ca583cee6635989cacf2cc16e85dd','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.dispatch_city_inventory_custody(uuid,uuid,uuid,numeric,text,boolean)','f32eef8fc0030e561d01d50a43ccec88383dffc90d84eb6479a30b8276b1b7e6','a0e28a64338a754b4ef02d33d1bdb3deaa87176394a11588db2fe2e4944f3505','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.dispatch_inventory_transfer(uuid,uuid,uuid,uuid,numeric,text)','65a9c9610f2936c4e9127e14145f053dd0e169a75c2337e6a1b5a7a0c629bbd8','23f7dc4ad1e60572a9e638a8205c343d3082bf4c99dad4805556fe83f52e66ab','postgres','{postgres=X/postgres}'),
('marketplace.guard_city_commercial_delivery_pending()','ab7bb7c09da0d351ea976b63f0077da9c02b3c03f0d2dd7349af67965d9208ed','b200b79aa65390dc4d914032410e38b44a5dcbe7646db2b1193abaf964d1e7c5','postgres','{postgres=X/postgres}'),
('marketplace.guard_city_commercial_home_return_lot_hold()','e28ea3c8810326628256c8ca2235d3739dc7960fe33cc571bdb1ab2f1d6e8a5a','75caad4f5ac3643b94340476834c9b61b3d6c3e51f777d7275ffb8ca58f33d99','postgres','{postgres=X/postgres}'),
('marketplace.guard_city_commercial_return_lot_hold()','cc7a9c692d4ddc143a21413a5ca6c0194d0d695a579b689dcd2b16b44cf7eec7','8b1011965c7bc3a3d17019f5f36a3639671a490029f03ee7650369646fe3cc3c','postgres','{postgres=X/postgres}'),
('marketplace.guard_city_commercial_source_dispatch()','02d35a81db10d9098caa5e62b356445845ecff5ba598228205183b29e4b2a19f','1131b3f9793c778c8d92c14ba1f126d9fc23a328c0c052f2dffac790f826663a','postgres','{postgres=X/postgres}'),
('marketplace.has_platform_role(text)','6afe37898735bfb72c13a2ff1bfe3b142deb0d6705848afb829cd304fa164547','ef350b9daa87079e173e66a75e0dca262807382d71c39959ed85c8bdb4df194d','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean)','9031c747165afce976bb0c69b09093abb9b39878cefd230ec6e576e7b178e592','ef10e258bb6b734ba302ab180478c364adbed744ab3a8e98c290220ae348efcc','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.is_org_member(uuid)','307d37d0486e92663b7bf130ef6d43490e856f22e1a137561a28d76f8d1b8711','b16cba4df6185d582107024ad79b3194ced181d78186f5297e5716e6fef8ce00','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean)','a5a9c277dd2080870bb859ae277bf4ec8bb6737aa041c1854ed05f7687c013ff','d08813e583b57852fa500fbffb9c403c7e065db5fd2fc3c9c660aecca5c4760c','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.list_city_inventory_custody_work(text,integer)','443f18ee6429edc5b4c458513807bd0828dcfdd6d8408ac6efa91462985783d3','d081dd8c10b81073301c84116ef22df51d83030dcacabef04d0db40b6af74018','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.list_my_city_commercial_catalogue_work(integer)','8b4c426471ca9385507abacc774ca78b67470713210b4629fb2fcfb55f64a300','ccb7216df7bf7253c3cae9e5b1a323ae71f5d1ccb6a3ebe3c693382d8417ecc2','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.list_my_city_commercial_enrollment_review_work(integer)','7e6262dc02ae7636b44587a4063b2bf3064a907eb87e8ebda3c715da55c45ba1','6e3916a6a9c70e1bed5fd272e3b38813327de715538010ff430b737d66fc88b8','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.list_my_city_commercial_membership_documents()','68e5281475b30194e632387d1310cef78e732d57f20e934e2b2e451ed7b3f961','a54043ea68fbfd741f757eed3084a868b974ae31817b88d08b715190777cdf46','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.list_my_city_commercial_stock_dashboard(integer)','94bee340216a470d897c2484b27d55662c11186789d56421483b1a6ebf6c565a','fcb5a313c31f3cf56469dc631993f9afcdab04fc98cf0446481c4eb262703411','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.listing_draft_site_organisation(uuid,text)','f2978927895f8470330f2e69e4c5d8baff40817d6ad0a03171c2055275b4e233','6a6ea32fefc7b99789ffe3c9b1f89849b1f15137fb6166120b360a99ac391caf','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_actor_activation_current(uuid)','fdbcc9f9db66e595a3081dd5900f4c0806bc599d5b9e7095b34cba9be53cde65','8d7b7888e4141a22db303bea804eeb5417cb0769182ce7d6b555c9733c965339','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_catalogue_evidence(uuid,uuid)','1e3de45e63f8f18580999bd0364f63dd5fa3002e6ff3881c7140649542c8a160','e196b55f42b0258c26a351cae846ee7411abbe57d06c02f80d7e859b58f87e87','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_delivery_admission_current(uuid)','aeef45b33c097e97ab3a3ef4d1744ede3dde3a5e1ac22c8287c3db3968b3902f','78b89d5686f0865b00667dd034460eacc5b248f7232b42784f5d7de2c15faf74','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_enrollment_review_assignment(uuid,uuid)','d2af79a5ae0960fd116d391107463d0e23f11dd82b6ecc6f9154857f4ac4ad94','a718e8f7be90e9f9d34eb7ba29bd45b4dcf1a0af780643223a0b7af0c6c79df9','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_franchise_current(uuid,uuid)','448fc7bb4c429a82297918b9d4e0a7dd40951e5fde0714031116e279116a6e50','ddb58de5968c08a99513bd44b6473d644e85b93a018df61c264156fcdf08f70f','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_franchise_retail_review_current(uuid,uuid)','50a8281a342d396d4cf0039682528061fe2836cd19e8bc70eb25a41cd0ab002f','da77d021cdce3d2a56e46b064cd41ccd6d9dca5554edee4776b190e84913ff14','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_franchise_retail_scope_current(uuid,uuid,uuid,text)','6a24fb108583d3c9a6fe50a3af9bacddfc85be3eadf0e3a8f6d67f4d4546de19','1621819133c26007d6fcb84c50c0a25f020111cca963f80d4951fd4c72ddaaf3','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_inbound_packet(uuid,uuid,uuid,uuid,uuid,uuid,text,integer,integer)','a7fc6a0f5de9c4829bc6766488075268584746da3f63b234a4ee922540a3371d','8a5163d238c8fbe3817432f285ce6c9feed3a07dae4215e13ce02b0278564efe','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_producer_site_current(uuid,uuid)','0c946017c5e693ee54228675a6c093bed2d39aced32ce30637536816780d0db6','34bcd9b60c055a4ba16599dc03ce86580909da043362e755a709c9447ad60ef3','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_public_entity(text)','2d4031ae696a6f7609a0b066122cb0df12b1a7082d86a6330df4df4b98a80cd6','209e840ff07b12b20e2fd833a62f8b4d3cd795e757a9ef36196f34662a373868','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_public_offer_disclosure(uuid)','acbc6201fc2093513fd08d293ab5868fc2cc7a859a6b3291b9a06442d0ce60a8','156914df86a136e71c9dfb8ebade74e8264251829f5591ad612e6831efe8b3ea','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_seller_current(uuid)','965df853325637bac38d7d2a15e8f267e1a791230b77feeaabfa62e333b31d27','369b54f78c0bfc4c3b2982740c94b5ff5231e2172f67db7e1d3918300a79511f','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_seller_site_current(uuid,uuid)','41657e29b41fc3291d8c5b051623e8f748af70733ae963a72766a5a30f1c1be2','333f6c69d9b4822f6152e701a954ea7684302aa772133f407b578b8b24b34db0','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_wholesale_title_lot_current(uuid,uuid,uuid,uuid,text)','451c0d2d621d0fd8d4a106ba922e8af3c981dcd169126c742404927e88f9b81a','bf3bd23eeab75e2f58098edf5f7f2b1c39c44a01bd590f72d23bded9df3edc4c','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_inventory_custody_scope(uuid,text)','77daf8ab85fcf8a7fdcb3c71479b4c48af0315cd730f9a24e6b4e47a2e491fa9','80ba5fc87f194f5fb4655e26aa651843933e23a7e597a5495926eb0f242c3fee','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_public_disclosure_staff(uuid,uuid,uuid)','91ae88541c91ac2630359da115725792d8c50c333179795ea6e6aac43208e468','7037f9f5168ffc80ba57729440cc769b1c0b2fb875fc5a4cb884106195db5453','postgres','{postgres=X/postgres}'),
('marketplace.lock_commercial_merchant_scope_current(uuid,uuid,text,boolean)','2e1f2b1c37098c1562d5d0ea60797bb5f8b4f31891de29e051587c5f49f8dd81','e85a68ebfc70c55a52b6b1bb36dd793a0d61c1d3887d32022f7571f5e9a4bee6','postgres','{postgres=X/postgres}'),
('marketplace.propagate_city_commercial_wholesale_lot_hold()','32fb4a381bf3ad63f95a0f9a8c6ebbf45d13d8cc693c78c1a47f9752e40e30d0','166479ae39cd32b58812b109e7d492a56694887fed0cc141f1b4372745061feb','postgres','{postgres=X/postgres}'),
('marketplace.propagate_return_lot_hold()','4cfb25d062ede78837c2a4bdbf87729c2331f626e579d566addad7f611f796a8','d9f534126a5071d491e283b332b2f804d02b700bb7e26b965ba13d210683a4f4','postgres','{postgres=X/postgres}'),
('marketplace.propagate_transfer_lot_hold()','71c8e4efb4f079968be9e5f28175ba89004152d63967433da62459a915b8e765','e3f0665520531eeb804722d282c496c72cc3c4ce886613baf0e2e592c02e4ea5','postgres','{postgres=X/postgres}'),
('marketplace.publish_city_commercial_catalogue(uuid,uuid,boolean)','1f6392a7f0555faffcebb0eeae5136c9193a77874105774a7e2e511edb38740f','fbc3f10ffa0e177855c371eae93ecfe88cf3ca3604725b19d02b3e26772c8b6d','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_city_commercial_catalogue_policy(text)','f6b7ef2fc89c1dd04bd0daf327e7d3b9a209d155e14c40c958def58e83c48464','2029c3f6891336aa155491d9f0ff53552f94a69cb5db04a91d54b9e3e691f3ac','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_city_commercial_catalogue_review_evidence(uuid,uuid)','b206cd4ae5f98c28a5bec69c2e69f274f97ad1c1dea486fbe776f66b766e8850','7287815acc1b0b4c705449bcbd37c95fa100ae45718b8ff02aee894a18637e10','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_city_commercial_enrollment_policy(text)','2b0656ea9c74e50e55f55f62cb4a30560d71ac6a651dcc9377815e4674a8a5cd','b7c364c2c1f52416f8b7d655621fd953b83ca07f327a5965b8aac5e16384cb26','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.read_city_commercial_launch_receipt_template(uuid,text)','408764511d2c79c1cddafab51fb17369a3de68af73069eeea632b4228a82e49e','9378d5139cb458e37e7d4f76efd1f50cbd7466e8d4b2dfb1f796d27fbaadd362','postgres','{postgres=X/postgres}'),
('marketplace.read_my_city_commercial_actor_activations()','e6f2338bf9790b7af7bdb0febc6d5d21abd6959b203a4972fc326b9b25ba401e','c5851c380c65d05abe111adc5c9fbf262a22af9fb6d2cd7e457d93d55d121f15','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.read_my_city_commercial_catalogue_context(text,text,integer)','3342f7a2754877e538e115652844c409c2498e5e6fb15d6f0f277bfa5dc141e4','fcb79fd986245f6c10eaf2adb333f6f2302c92dd34020ebabe3f02c8582b5e65','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_my_city_commercial_catalogue_permissions(uuid)','0b1845873097c8d21d5b41663d22874e0539eaefafe8bd43207c8911a85a72e5','497e5ec323bfe9e2576564923039ecc7af437ffa620effb3488e5fb0e09c0ab4','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.read_my_city_commercial_enrollments()','bc8f4bb9203edf12f7550954053c09d43a8eaf9e1971dcbb14c79c7156009054','4a9f68866586d7d8bd3320e70146f5495794a5642c58b31605fd309403c7dc7a','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.read_my_city_commercial_membership_document(uuid)','6e1505ad46185b8ed27f27b500122c00f9c276e708f308ea6569a2990466e409','88b40aad2929dd439f270a9f8fad577dfb1fc6f30ee906aa60d1b097c0f1499d','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean)','6233c532a3a3c6aa793e7103213f3ca427d856c396c1d98f7284fe8c7f9e9f53','59d85f962871ac5d1d98e927c373bca05b1bd3a93867d4d3c46e03d8cb2e2d1b','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.receive_city_inventory_custody(uuid,numeric,boolean,text,boolean)','388a3aeb74d515853ef7c6a663d64c5906c89e87e6448356790cfb8149141076','c8c7816f81e4369818fb8519b07e0c8abaed28ab6006c438adcc093fd84b168f','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.receive_inventory_transfer(uuid,uuid,numeric,boolean,text)','60376000cfc71138f60ba0b54c7f4dc408aa8e30eb7c8007bccb0cfad828c93d','e216100459a3364b95542e01b736f0d9e4ca2c535d436aa5dc7bb1cd53f53d0e','postgres','{postgres=X/postgres}'),
('marketplace.record_inventory_transfer_discrepancy(uuid,uuid,numeric,text)','c222dcd33cf561d3e508fbf2eaadff146f3c582261c1595d8b755d7a48ec3d2b','1c2ab40f8bb5c946d1831e0da0325e8bf5ad4b6acfadd2e06cf8c81822f8a5b9','postgres','{postgres=X/postgres}'),
('marketplace.reject_city_commercial_history_rewrite()','8745b627cc43c3346e857a2e0ebb374d57a93f4ea2a7c0bbb4057076ef064c25','aec9b3bd5e3c4a1e7682953728e11d70f0cabebe59d20b0a29f4750c3cb26923','postgres','{postgres=X/postgres}'),
('marketplace.reject_receipt_after_transfer_discrepancy()','c5e24b4f6a776837f65b351d8d83b4ac354aefcccfe252518e9d1c7844f4c143','49c123d44dc4f59b6dfec11c7a2a2386d6a8553ee120def7c39f537b90b09d1c','postgres','{postgres=X/postgres}'),
('marketplace.reject_sandbox_journal_rewrite()','f838b98faf206ac3bc38deb94a7830ff44da58528a404e719935239fe4351701','5355b457cce1b7ed4303171ecebe23de1b30d18b08a880955a1f47ea56dc3a67','postgres','{postgres=X/postgres}'),
('marketplace.restrict_city_commercial_origin_supply_update()','1fb5873fdfb45326447d98126a973a7c93e8af98a549cdb9c881d075e1463944','1888c761bc369fca6a4335a7062154e610f08fb57e55ff02d3badb0890bfab6a','postgres','{postgres=X/postgres}'),
('marketplace.review_city_commercial_catalogue(uuid,uuid,uuid,boolean)','b8cc160fe0f6067f0e8cc88d092fc37e0dca42ed79ba0e91e62c3063840abe77','97cd1ae4bdc75ac6cd46bf898e15385b34fd8a25e194b52cf8981963e7f2b5e4','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.review_listing_draft_revision(uuid,integer,text,text)','ef6e3b4624931c600a3afa141ed2f9e12382b27004562f98510b0c1d49f4cb77','8fef9c1cbf1c386ce758403f3fa646e3d70d3067ab21fe0c2001bf874b65a5fb','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.review_registration(uuid,text,text,uuid,jsonb)','9727c6a7775473480c771565625cb91a351ddc925f0268e3dc4662daf340d7f5','3e9c0672726711b2766eec35e5fc070aab14ad6a4f63970cb617744f4eb9adac','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.save_listing_draft_revision(uuid,uuid,uuid,integer,text,text,boolean)','7c0ba534f325ee31129e551847b89771066469ae169ddbe07ab8c301af259264','1eef500d66a2cd26406fbac902b906f86e9900a3405d17eedb076dab2f75a7d5','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.snapshot_inventory_transfer_source_location()','c58a998e49a25e319f8c4eb9ff1036f8d8a0de5982685d780dc1c2e13373cb64','0783fee7648a5720ba89d5804bd7f90eb86fb53d9cc03ac0f8746f3e712e022a','postgres','{postgres=X/postgres}'),
('marketplace.stop_city_commercial_catalogue_publication(uuid)','ccbf85019f34196a02486289158074ea653b6bf7f921e3f146cd2acc05fbba48','bcb459987e8de3e713ac228bdf60be8c06d37b754922f8084aa3b94a01fa3a4f','postgres','{postgres=X/postgres}'),
('marketplace.stop_city_commercial_catalogue_revocation()','5f1843b8bccd5c8ad30b2063053c18e85bf2bf139e024dc31a528f16384c57df','93ea36a701593dbd49bb176444f0784cf3bbc8201fc74a014c2f5ca4c31f6286','postgres','{postgres=X/postgres}'),
('marketplace.submit_city_commercial_catalogue_draft(uuid,uuid,uuid,uuid,uuid,text,text,integer,text,text,text,bigint,boolean)','608d927de71aa6290a81294da9fd453cb7c25a299b1385109c4c0bc3b4147a78','a58066c2eacf991a2e145b9b5a460c340022663115dcd0771e307a9e5fa6379c','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean)','d0065d8ba3d60461ad5e2dcb3a466d48ff7f100bf81a862063c21292a17e67a0','f74e27b2d9750972a05301682ead348d721a2ac95c31b059bb1235f8cf2f5d57','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.submit_registration(text,text,jsonb,jsonb,uuid)','48791c16ba0ddf57f58b420d238fca52000331858f098074253876e7ce746393','0d44e3cb9358cfb561accfb86876b377579d491f25c819faf2892618559ef6a9','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.suspend_city_p0_test_variant_authority_loss()','951f86c2ae8b26201d3e958635a2de04798169b7a194ea4fa7ae93525e33e85b','ba1a39fe1b67fa386f49667ed996df7a5b366089576e4c6f896d19a7b40ab29a','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_commercial_pending_role()','ed1d3429254b32a078da9143e0899f8641f9a36c67ae1866d53630814b1dbac8','7184eefc37d41a68e05b64bd59a2a6f7af77e21ab8de36167166b6391f353aab','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_distributor()','6a5cf169bb935f49ca8cabbb7e1ee1e9236720629ef3b3aec4fdc056b0a1e434','aa09ace478adf8ce9208c23ecf3677922c72fb93912133c41128e06410edea39','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_franchise()','156286c773d3e9d5f49c6ca38314ee956d100b415afada15cc1619c19e9d1054','03a8d325559609da3089b7364fd675d0c62d65c127cf6aec030efd51761515f7','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_seller()','acb3dce8d7097904b7306f7838f846bc5d351c0979ce7a82e817992c2cd3832c','5d96180cad009806c14b07724a07206eb53cb434a29b4122015b433a4ed5faea','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_seller_draft_site()','9750ebc1977bf4741931999516d2f4de85a15207b01f2427096e6d4bbcaf81a7','3cc2ed444952610819ac854d63afe602dab3901e24c124d877a94c8e658c993e','postgres','{postgres=X/postgres}'),
('marketplace.suspend_stale_city_p0_test_variant()','7f063a91d3ac7e11d619785d6e71e8adfccd6cae2db39a765d4df4e4391fa7bd','9386b34979373018ab796156efd6584d059aaf886e0275e6a47aba6a4a600479','postgres','{postgres=X/postgres}')) x(sig,defsha,bodysha,owner_,acl_) LOOP
 IF to_regprocedure(r.sig) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(r.sig)),'UTF8')),'hex') IS DISTINCT FROM r.defsha OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=r.bodysha AND pg_get_userbyid(p.proowner)=r.owner_ AND p.proacl::text IS NOT DISTINCT FROM r.acl_) THEN RAISE EXCEPTION '0212 exact source/owner/ACL drift %',r.sig;END IF;
 END LOOP;
 FOR r IN SELECT * FROM (VALUES ('catalogue_families','catalogue_families_moderator_read','(marketplace.has_platform_role(''MODERATOR''::text) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('customer_profiles','customer_profiles_self_read','(user_id = marketplace.current_auth_user_id())',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('inventory_locations','inventory_locations_member_read','marketplace.is_org_member(organisation_id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('inventory_lots','inventory_lots_member_read','marketplace.is_org_member(organisation_id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('inventory_movements','inventory_movements_member_read','(EXISTS ( SELECT 1
   FROM marketplace.inventory_lots l
  WHERE ((l.id = inventory_movements.inventory_lot_id) AND marketplace.is_org_member(l.organisation_id))))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('organisation_members','organisation_members_read','((user_id = marketplace.current_auth_user_id()) OR marketplace.is_org_member(organisation_id))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('organisations','organisations_member_read','marketplace.is_org_member(id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('origin_claims','origin_claims_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('origin_evidence','origin_evidence_member_read','((EXISTS ( SELECT 1
   FROM marketplace.origin_claims c
  WHERE ((c.id = origin_evidence.origin_claim_id) AND marketplace.is_org_member(c.organisation_id)))) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('partner_profiles','partner_profiles_member_read','marketplace.is_org_member(organisation_id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('platform_roles','platform_roles_self_read','(user_id = marketplace.current_auth_user_id())',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('producer_profiles','producer_profiles_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('producer_sites','producer_sites_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('product_compliance_records','compliance_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''MODERATOR''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('product_media','product_media_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''MODERATOR''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('product_skus','product_skus_member_read','((EXISTS ( SELECT 1
   FROM marketplace.seller_listings l
  WHERE ((l.product_sku_id = product_skus.id) AND marketplace.is_org_member(l.organisation_id)))) OR marketplace.has_platform_role(''MODERATOR''::text) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('product_specifications','product_specs_member_read','((EXISTS ( SELECT 1
   FROM marketplace.seller_listings l
  WHERE ((l.product_sku_id = product_specifications.product_sku_id) AND marketplace.is_org_member(l.organisation_id)))) OR marketplace.has_platform_role(''MODERATOR''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('registration_intakes','registration_intakes_insert_own',NULL,'((applicant_user_id = marketplace.current_auth_user_id()) AND (application_status = ''SUBMITTED''::text) AND ((organisation_id IS NULL) OR (EXISTS ( SELECT 1
   FROM marketplace.organisation_members member
  WHERE ((member.organisation_id = registration_intakes.organisation_id) AND (member.user_id = marketplace.current_auth_user_id()) AND (member.membership_status = ''ACTIVE''::text) AND (member.member_role = ANY (ARRAY[''OWNER''::text, ''ADMIN''::text])))))))','INSERT','PERMISSIVE','{authenticated}'),
('registration_intakes','registration_intakes_read_owner_or_reviewer','((applicant_user_id = marketplace.current_auth_user_id()) OR ((organisation_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM marketplace.organisation_members member
  WHERE ((member.organisation_id = registration_intakes.organisation_id) AND (member.user_id = marketplace.current_auth_user_id()) AND (member.membership_status = ''ACTIVE''::text) AND (member.member_role = ANY (ARRAY[''OWNER''::text, ''ADMIN''::text])))))) OR marketplace.has_platform_role(''OPERATIONS_ADMIN''::text) OR marketplace.has_platform_role(''VERIFIER''::text) OR marketplace.has_platform_role(''SUPER_ADMIN''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('registration_review_events','registration_review_events_operations_insert',NULL,'((actor_user_id = marketplace.current_auth_user_id()) AND (marketplace.has_platform_role(''OPERATIONS_ADMIN''::text) OR marketplace.has_platform_role(''VERIFIER''::text) OR marketplace.has_platform_role(''SUPER_ADMIN''::text)))','INSERT','PERMISSIVE','{authenticated}'),
('registration_review_events','registration_review_events_operations_read','(marketplace.has_platform_role(''OPERATIONS_ADMIN''::text) OR marketplace.has_platform_role(''VERIFIER''::text) OR marketplace.has_platform_role(''SUPER_ADMIN''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('returns','returns_customer_or_seller_read','((EXISTS ( SELECT 1
   FROM marketplace.customer_profiles c
  WHERE ((c.id = returns.customer_profile_id) AND (c.user_id = marketplace.current_auth_user_id())))) OR (EXISTS ( SELECT 1
   FROM marketplace.orders o
  WHERE ((o.id = returns.order_id) AND marketplace.is_org_member(o.seller_organisation_id)))))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('seller_listings','seller_listings_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''MODERATOR''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('seller_profiles','seller_profiles_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('service_areas','service_areas_member_read','(((organisation_id IS NOT NULL) AND marketplace.is_org_member(organisation_id)) OR ((partner_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM marketplace.partner_profiles p
  WHERE ((p.id = service_areas.partner_profile_id) AND marketplace.is_org_member(p.organisation_id))))))',NULL,'SELECT','PERMISSIVE','{authenticated}'))x(tbl,pol,qual_,check_,cmd_,perm_,roles_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_policies p WHERE p.schemaname='marketplace' AND (p.tablename,p.policyname)=(r.tbl,r.pol) AND p.qual IS NOT DISTINCT FROM r.qual_ AND p.with_check IS NOT DISTINCT FROM r.check_ AND p.cmd=r.cmd_ AND p.permissive=r.perm_ AND p.roles::text=r.roles_) THEN RAISE EXCEPTION '0212 exact policy drift %',r.pol;END IF;
 END LOOP;
END $pin$;
DO $registry_pin$ DECLARE r record; BEGIN
 FOR r IN SELECT * FROM (VALUES
 ('gramsetu_ops_private.lane_binding','lane_binding_lane_check','CHECK ((lane = ANY (ARRAY[''gs_ops_applicant_rpc''::text, ''gs_ops_verifier_rpc''::text, ''gs_ops_activator_rpc''::text])))'),
 ('gramsetu_ops_private.operation_grants','operation_grants_resource_kind_check','CHECK ((resource_kind = ANY (ARRAY[''application_policy_role''::text, ''enrollment_policy''::text, ''self_list''::text, ''enrollment''::text, ''enrollment_document_policy''::text, ''document''::text, ''intake''::text, ''assigned_list''::text, ''assignment''::text])))'),
 ('gramsetu_ops_private.operation_grants','operation_grants_check3','CHECK (((resource_kind = ANY (ARRAY[''self_list''::text, ''assigned_list''::text, ''application_policy_role''::text])) = (resource_id IS NULL)))'),
 ('gramsetu_ops_private.operation_grants','operation_grants_check4','CHECK (((operation = ANY (ARRAY[''read_city_commercial_enrollment_policy''::text, ''read_my_city_commercial_enrollments''::text, ''read_my_city_commercial_actor_activations''::text, ''list_my_city_commercial_membership_documents''::text, ''read_my_city_commercial_membership_document''::text, ''list_my_city_commercial_enrollment_review_work''::text])) OR (approved_args_sha256 IS NOT NULL)))')
 ) x(rel,cn,df) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conrelid=to_regclass(r.rel) AND c.conname=r.cn AND pg_get_constraintdef(c.oid)=r.df AND c.convalidated) THEN RAISE EXCEPTION '0212 grant constraint drift %',r.cn;END IF;
 END LOOP;
END $registry_pin$;
CREATE ROLE gs_ops_catalogue_seller_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_catalogue_producer_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_catalogue_verifier_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_catalogue_publish_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_source_receive_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_source_inspect_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_custody_dispatch_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE gs_ops_custody_receive_rpc NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
ALTER TABLE gramsetu_ops_private.lane_binding DROP CONSTRAINT lane_binding_lane_check, ADD CONSTRAINT lane_binding_lane_check CHECK(lane IN ('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc'));
ALTER TABLE gramsetu_ops_private.operation_grants DROP CONSTRAINT operation_grants_resource_kind_check, ADD CONSTRAINT operation_grants_resource_kind_check CHECK(resource_kind IN ('application_policy_role','enrollment_policy','self_list','enrollment','enrollment_document_policy','document','intake','assigned_list','assignment','catalogue_policy','catalogue_draft','inbound_receipt','custody_transfer'));
ALTER TABLE gramsetu_ops_private.operation_grants DROP CONSTRAINT operation_grants_check3, ADD CONSTRAINT operation_grants_check3 CHECK((resource_kind IN('self_list','assigned_list','application_policy_role','catalogue_policy'))=(resource_id IS NULL));
-- All new operations, even reads, retain exact approved argument digest (existing old read exceptions unchanged).
CREATE OR REPLACE FUNCTION marketplace.confirm_city_commercial_catalogue_producer(p_draft uuid, p_terms_sha256 text, p_request uuid, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); d marketplace.city_commercial_catalogue_submissions; p marketplace.city_commercial_catalogue_policies; old marketplace.city_commercial_catalogue_producer_consents;
BEGIN
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft FOR SHARE;
 IF NOT FOUND OR actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR actor=d.author_id
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations WHERE role='PRODUCER' AND actor_user_id=actor AND organisation_id=d.producer_id AND producer_site_id=d.producer_site_id)
 OR NOT marketplace.lock_city_commercial_producer_site_current(d.producer_id,d.producer_site_id) THEN RAISE EXCEPTION 'city_catalogue_producer_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM marketplace.city_commercial_catalogue_policies WHERE id=d.policy_id AND enabled AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR p_terms_sha256 IS DISTINCT FROM p.supply_terms_sha256 THEN RAISE EXCEPTION 'city_catalogue_producer_terms_mismatch' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_catalogue_producer_consents WHERE draft_id=d.draft_id;
 IF FOUND THEN IF (old.producer_actor_id,old.terms_sha256,old.request_id) IS DISTINCT FROM (actor,p_terms_sha256,p_request) THEN RAISE EXCEPTION 'city_catalogue_producer_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN d.draft_id; END IF;
 INSERT INTO marketplace.city_commercial_catalogue_producer_consents(draft_id,producer_actor_id,terms_sha256,request_id) VALUES(d.draft_id,actor,p_terms_sha256,p_request);
 RETURN d.draft_id;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.current_auth_user_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'marketplace', 'auth', 'pg_temp'
AS $function$
 SELECT CASE WHEN session_user IN ('gs_live_customer_rpc','gs_live_seller_rpc') THEN gramsetu_actor_private.verify_bound() WHEN session_user IN ('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc') THEN gramsetu_ops_private.verify_bound() ELSE auth.uid() END
$function$;
CREATE OR REPLACE FUNCTION marketplace.inspect_city_commercial_source_inventory(p_receipt uuid, p_inspection uuid, p_counted integer, p_accepted integer, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE evidence_digest text; actor uuid:=marketplace.current_auth_user_id(); r marketplace.city_commercial_inbound_receipts; prior marketplace.city_commercial_inbound_inspections;
 org uuid; sku uuid; source marketplace.inventory_lots; child uuid; adjust_move uuid; child_move uuid;
 remainder integer; result text;
BEGIN
 IF actor IS NULL THEN
   RAISE EXCEPTION 'city_commercial_inbound_auth_required' USING ERRCODE='42501';
 END IF;
 IF p_receipt IS NULL OR p_inspection IS NULL OR p_counted IS NULL OR p_counted NOT BETWEEN 0 AND 1000
   OR p_accepted IS NULL OR p_accepted NOT BETWEEN 0 AND 1000 OR p_accepted>p_counted
   OR p_confirmed IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'city_commercial_inbound_inspection_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT * INTO r FROM marketplace.city_commercial_inbound_receipts WHERE id=p_receipt;
 IF NOT FOUND OR r.received_by=actor THEN
   RAISE EXCEPTION 'city_commercial_inbound_independent_reviewer_required' USING ERRCODE='42501';
 END IF;
 SELECT c.organisation_id,c.sku_id INTO org,sku FROM marketplace.city_commercial_inbound_context(r.listing_id,r.inventory_location_id) c;
 IF (org,sku) IS DISTINCT FROM (r.organisation_id,r.sku_id) THEN
   RAISE EXCEPTION 'city_commercial_inbound_receipt_scope_mismatch' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM marketplace.listing_draft_site_access access
 JOIN marketplace.platform_roles role ON role.user_id=access.user_id
  AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL
 WHERE access.location_id=r.inventory_location_id AND access.user_id=actor AND access.capability='REVIEWER'
   AND access.revoked_at IS NULL FOR SHARE OF access,role;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.organisation_members m
       WHERE m.organisation_id IN(org,(SELECT d.producer_id FROM marketplace.city_commercial_catalogue_publications pub JOIN marketplace.city_commercial_catalogue_submissions d ON d.draft_id=pub.draft_id WHERE pub.listing_id=r.listing_id)) AND m.user_id=actor AND m.membership_status='ACTIVE') THEN
   RAISE EXCEPTION 'city_commercial_inbound_independent_reviewer_required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO r FROM marketplace.city_commercial_inbound_receipts WHERE id=p_receipt FOR UPDATE;
 -- Receipt authority is historical: it need not remain unexpired, but an
 -- explicit revocation invalidates any subsequent physical release.
 PERFORM 1 FROM marketplace.city_commercial_inbound_packets q
 WHERE q.id=r.id AND q.receipt_id=r.id AND q.operation='RECEIVE'
 AND q.listing_id=r.listing_id AND q.location_id=r.inventory_location_id AND q.shipment_ref=r.shipment_line_ref
 AND q.actor_id=r.received_by AND q.counted=r.received_quantity AND q.evidence_sha256=r.evidence_sha256
 AND marketplace.commercial_payment_mode_matches_database(q.mode) FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations v WHERE v.packet_id=r.id) THEN
 RAISE EXCEPTION 'city_commercial_inbound_receipt_revoked' USING ERRCODE='42501'; END IF;
 evidence_digest:=marketplace.lock_city_commercial_inbound_packet(p_inspection,p_receipt,r.listing_id,r.inventory_location_id,r.shipment_line_ref,actor,'INSPECT',p_counted,p_accepted);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_inspection::text,133));
 SELECT * INTO prior FROM marketplace.city_commercial_inbound_inspections WHERE receipt_id=p_receipt;
 IF FOUND THEN
   IF (prior.id,prior.reviewer_user_id,prior.physically_counted_quantity,prior.accepted_quantity,prior.evidence_sha256)
       IS DISTINCT FROM (p_inspection,actor,p_counted,p_accepted,evidence_digest) THEN
     RAISE EXCEPTION 'city_commercial_inbound_inspection_replay_conflict' USING ERRCODE='22023';
   END IF;
   RETURN jsonb_build_object('inspection_id',prior.id,'receipt_id',r.id,'accepted_lot_id',prior.accepted_lot_id,
    'accepted_quantity',prior.accepted_quantity,'quarantine_quantity',prior.quarantine_quantity,
    'disposition',prior.disposition,'replayed',true);
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_inspections x WHERE x.id=p_inspection) THEN
   RAISE EXCEPTION 'city_commercial_inbound_inspection_replay_conflict' USING ERRCODE='22023';
 END IF;
 IF evidence_digest=r.evidence_sha256 OR p_accepted>r.received_quantity
    OR (p_counted<>r.received_quantity AND p_accepted<>0) THEN
   RAISE EXCEPTION 'city_commercial_inbound_count_or_evidence_mismatch' USING ERRCODE='22023';
 END IF;
 SELECT * INTO source FROM marketplace.inventory_lots WHERE id=r.quarantine_lot_id FOR UPDATE;
 IF NOT FOUND OR source.organisation_id<>org OR source.product_sku_id<>sku OR source.inventory_location_id<>r.inventory_location_id
     OR source.lot_status<>'QUARANTINE' OR source.quantity_available<>0 OR source.quantity_received<>r.received_quantity
     OR source.expires_on IS NOT NULL THEN
   RAISE EXCEPTION 'city_commercial_inbound_quarantine_not_intact' USING ERRCODE='55000';
 END IF;
 remainder:=r.received_quantity-p_accepted;
 result:=CASE WHEN p_counted<>r.received_quantity THEN 'COUNT_MISMATCH'
              WHEN p_accepted=0 THEN 'HOLD' WHEN remainder>0 THEN 'PARTIAL_ACCEPTED' ELSE 'ACCEPTED' END;
 IF p_accepted>0 THEN
   -- Split physical custody: the original quarantined lot retains only the unresolved
   -- quantity; the inspected child lot contains exactly accepted quantity. A balanced
   -- pair of quantity movements preserves net physical receipt without double counting.
   UPDATE marketplace.inventory_lots SET quantity_received=remainder,
      lot_status=CASE WHEN remainder=0 THEN 'CLOSED' ELSE 'QUARANTINE' END WHERE id=source.id;
   INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
       quantity_received,quantity_available,lot_status)
    VALUES(org,sku,r.inventory_location_id,'CITY-COMMERCIAL-ACCEPTED-'||p_inspection::text,p_accepted,p_accepted,'AVAILABLE')
    RETURNING id INTO child;
   INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES(source.id,'ADJUSTMENT',-p_accepted,'CITY_COMMERCIAL_INBOUND_INSPECTION',p_inspection,actor) RETURNING id INTO adjust_move;
   INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
    VALUES(child,'RECEIVE',p_accepted,'CITY_COMMERCIAL_INBOUND_INSPECTION',p_inspection,actor) RETURNING id INTO child_move;
 END IF;
 INSERT INTO marketplace.city_commercial_inbound_inspections(id,receipt_id,reviewer_user_id,physically_counted_quantity,
    accepted_quantity,quarantine_quantity,disposition,accepted_lot_id,quarantine_adjustment_movement_id,accepted_receive_movement_id,evidence_sha256)
 VALUES(p_inspection,r.id,actor,p_counted,p_accepted,remainder,result,child,adjust_move,child_move,evidence_digest);
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_COMMERCIAL_INBOUND_INSPECTED','inventory_lot',source.id,p_inspection::text,
    jsonb_build_object('receipt_id',r.id,'counted_quantity',p_counted,'accepted_quantity',p_accepted,
     'quarantine_quantity',remainder,'disposition',result));
 RETURN jsonb_build_object('inspection_id',p_inspection,'receipt_id',r.id,'accepted_lot_id',child,
    'accepted_quantity',p_accepted,'quarantine_quantity',remainder,'disposition',result,'replayed',false);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_catalogue_work(p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 IF actor IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'city_catalogue_queue_scope_required' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(rowset)),'[]'::jsonb) INTO result FROM (
 SELECT d.draft_id,d.revision,d.product_name,d.variant_name,d.pack_quantity,d.pack_unit,d.price_minor,d.activity_claim,
  p.id policy_id,p.supply_terms_sha256,producer.public_name producer_name,seller.public_name seller_name,
  c.draft_id IS NOT NULL producer_confirmed,m.id IS NOT NULL evidence_available,CASE WHEN EXISTS(SELECT 1 FROM marketplace.platform_roles pr WHERE pr.user_id=actor AND pr.platform_role='OPERATIONS_ADMIN' AND pr.revoked_at IS NULL) OR EXISTS(SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles pr ON pr.user_id=g.user_id AND pr.platform_role='VERIFIER' AND pr.revoked_at IS NULL WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL) THEN m.id ELSE NULL END manifest_id,r.draft_id IS NOT NULL reviewed,pub.sku_id,pub.listing_id,false sale_ready
 FROM marketplace.city_commercial_catalogue_submissions d
 JOIN marketplace.city_commercial_catalogue_policies p ON p.id=d.policy_id
 JOIN marketplace.organisations producer ON producer.id=d.producer_id JOIN marketplace.organisations seller ON seller.id=d.seller_id
 LEFT JOIN marketplace.city_commercial_catalogue_producer_consents c ON c.draft_id=d.draft_id
 LEFT JOIN marketplace.city_commercial_catalogue_evidence_manifests m ON m.draft_id=d.draft_id AND m.revoked_at IS NULL AND m.expires_at>clock_timestamp()
 LEFT JOIN marketplace.city_commercial_catalogue_reviews r ON r.draft_id=d.draft_id
 LEFT JOIN marketplace.city_commercial_catalogue_publications pub ON pub.draft_id=d.draft_id
 WHERE d.author_id=actor OR EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='PRODUCER' AND a.actor_user_id=actor AND a.organisation_id=d.producer_id AND a.producer_site_id=d.producer_site_id)
 OR EXISTS(SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles role ON role.user_id=g.user_id AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL
 WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL)
 OR EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 ORDER BY d.submitted_at DESC,d.draft_id LIMIT p_limit
 ) rowset;
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.lock_city_commercial_inbound_packet(p_id uuid, p_receipt uuid, p_listing uuid, p_location uuid, p_shipment uuid, p_actor uuid, p_operation text, p_counted integer, p_accepted integer)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE p marketplace.city_commercial_inbound_packets; owner_id uuid; producer_id uuid;
BEGIN
 SELECT * INTO p FROM marketplace.city_commercial_inbound_packets WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR (p.receipt_id,p.listing_id,p.location_id,p.shipment_ref,p.actor_id,p.operation,p.counted,p.accepted) IS DISTINCT FROM (p_receipt,p_listing,p_location,p_shipment,p_actor,p_operation,p_counted,p_accepted)
 OR p.actor_id IS DISTINCT FROM marketplace.current_auth_user_id() OR NOT marketplace.commercial_payment_mode_matches_database(p.mode)
 OR p.approved_at>clock_timestamp() OR p.valid_until<=clock_timestamp()
 OR EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_packet_revocations WHERE packet_id=p.id) THEN
 RAISE EXCEPTION 'city_commercial_inbound_packet_required' USING ERRCODE='42501'; END IF;
 SELECT d.seller_id,d.producer_id INTO owner_id,producer_id FROM marketplace.city_commercial_catalogue_publications pub JOIN marketplace.city_commercial_catalogue_submissions d ON d.draft_id=pub.draft_id WHERE pub.listing_id=p_listing;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=p.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL AND granted_at<=p.approved_at FOR SHARE;
 IF NOT FOUND OR owner_id IS NULL OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE user_id=p.approved_by AND organisation_id IN(owner_id,producer_id) AND membership_status='ACTIVE') THEN
 RAISE EXCEPTION 'city_commercial_inbound_packet_required' USING ERRCODE='42501'; END IF;
 RETURN p.evidence_sha256;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.publish_city_commercial_catalogue(p_draft uuid, p_request uuid, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); d marketplace.city_commercial_catalogue_submissions; r marketplace.city_commercial_catalogue_reviews;
 m marketplace.city_commercial_catalogue_evidence_manifests; p marketplace.city_commercial_catalogue_policies; site marketplace.producer_sites;
 family marketplace.catalogue_families; old marketplace.city_commercial_catalogue_publications; sku uuid; claim uuid; listing uuid; link uuid; expiry timestamptz;
BEGIN
 SELECT * INTO r FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=p_draft FOR SHARE;
 IF NOT FOUND OR actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_catalogue_evidence(p_draft,r.evidence_manifest_id)
 THEN RAISE EXCEPTION 'city_catalogue_publication_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF actor IN(d.author_id,r.reviewer_id) OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE')
 THEN RAISE EXCEPTION 'city_catalogue_independent_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_independent_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles role JOIN marketplace.listing_draft_site_access g ON g.user_id=role.user_id AND g.location_id=d.seller_location_id AND g.capability='REVIEWER' AND g.revoked_at IS NULL
 WHERE role.user_id=r.reviewer_id AND role.platform_role='VERIFIER' AND role.revoked_at IS NULL FOR SHARE OF role,g;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_reviewer_revoked' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=d.draft_id;
 IF FOUND THEN IF (old.approved_by,old.request_id) IS DISTINCT FROM (actor,p_request) THEN RAISE EXCEPTION 'city_catalogue_publication_conflicting_replay' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('sku_id',old.sku_id,'listing_id',old.listing_id,'source_link_id',old.source_link_id,'sale_ready',false); END IF;
 SELECT * INTO m FROM marketplace.city_commercial_catalogue_evidence_manifests WHERE id=r.evidence_manifest_id;
 SELECT * INTO p FROM marketplace.city_commercial_catalogue_policies WHERE id=d.policy_id;
 SELECT * INTO site FROM marketplace.producer_sites WHERE id=d.producer_site_id;
 SELECT * INTO family FROM marketplace.catalogue_families WHERE id=d.family_id AND category_code=p.category_code AND family_status<>'ARCHIVED' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_category_not_supported' USING ERRCODE='55000'; END IF;
 expiry:=LEAST(m.expires_at,p.expires_at);
 INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,category_group,variant_name,net_quantity,quantity_unit,product_status)
 VALUES(d.family_id,'GS-COMM-'||d.draft_id,d.product_name,family.category_code,family.category_group,d.variant_name,d.pack_quantity,d.pack_unit,'ACTIVE') RETURNING id INTO sku;
 INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until)
 VALUES(d.seller_id,site.id,sku,d.activity_claim,site.village,site.district,site.state,'VERIFIED',r.reviewer_id,r.reviewed_at,(expiry AT TIME ZONE 'Asia/Kolkata')::date) RETURNING id INTO claim;
 INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,expires_on,evidence_status)
 VALUES(claim,'COMMERCIAL_PRIVATE_REVIEWED_ORIGIN',m.origin_private_object_key,(expiry AT TIME ZONE 'Asia/Kolkata')::date,'ACCEPTED');
 INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,specification_json,reviewed_status,reviewed_by)
 VALUES(sku,d.materials,jsonb_build_object('source_draft',d.draft_id,'source_revision',d.revision,'pack_quantity',d.pack_quantity,'pack_unit',d.pack_unit),'APPROVED',r.reviewer_id);
 INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,licence_or_certificate_hash,valid_until,review_status,reviewed_by)
 SELECT sku,d.seller_id,k,m.compliance_evidence->>k,(expiry AT TIME ZONE 'Asia/Kolkata')::date,'ACCEPTED',r.reviewer_id FROM unnest(p.required_compliance_types) k;
 INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by)
 VALUES(sku,d.seller_id,m.media_object_key,m.media_rights_basis,'CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',r.reviewer_id);
 INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,currency,unit_price,listing_status,approved_by,approved_at,published_at)
 VALUES(d.seller_id,sku,claim,'INR',d.price_minor::numeric/100,'PUBLISHED',actor,clock_timestamp(),clock_timestamp()) RETURNING id INTO listing;
 INSERT INTO marketplace.city_commercial_origin_supply_links(seller_organisation_id,producer_organisation_id,producer_site_id,product_sku_id,origin_claim_id,agreement_sha256,evidence_sha256,verified_by,approved_by,verified_at,approved_at,expires_at)
 VALUES(d.seller_id,d.producer_id,site.id,sku,claim,p.supply_terms_sha256,m.manifest_sha256,r.reviewer_id,actor,r.reviewed_at,clock_timestamp(),expiry) RETURNING id INTO link;
 INSERT INTO marketplace.city_commercial_catalogue_publications(draft_id,sku_id,listing_id,origin_claim_id,source_link_id,approved_by,request_id) VALUES(d.draft_id,sku,listing,claim,link,actor,p_request);
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_CATALOGUE_PUBLISHED','listing_draft',d.draft_id,p_request::text,jsonb_build_object('sku_id',sku,'listing_id',listing,'sale_ready',false));
 RETURN jsonb_build_object('sku_id',sku,'listing_id',listing,'source_link_id',link,'sale_ready',false);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.read_city_commercial_catalogue_policy(p_category text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
 SELECT jsonb_build_object('policy_id',id,'category',category_code,'mode',mode,'supply_terms_sha256',supply_terms_sha256,'required_compliance_types',required_compliance_types)
 FROM marketplace.city_commercial_catalogue_policies WHERE marketplace.current_auth_user_id() IS NOT NULL AND category_code=p_category AND enabled AND revoked_at IS NULL
 AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() AND marketplace.commercial_payment_mode_matches_database(mode)
$function$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_catalogue_context(p_category text, p_search text, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); policy jsonb; seller_sites jsonb; sources jsonb; families jsonb;
BEGIN
 IF actor IS NULL OR p_category IS NULL OR p_search IS NULL OR length(p_search)>100 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50
 THEN RAISE EXCEPTION 'city_catalogue_context_scope_required' USING ERRCODE='42501'; END IF;
 policy:=marketplace.read_city_commercial_catalogue_policy(p_category);
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO seller_sites FROM (
 SELECT a.inventory_location_id location_id,a.organisation_id,l.location_name
 FROM marketplace.city_commercial_actor_activations a
 JOIN marketplace.listing_draft_site_access g ON g.location_id=a.inventory_location_id AND g.user_id=actor AND g.capability='AUTHOR' AND g.revoked_at IS NULL
 JOIN marketplace.inventory_locations l ON l.id=a.inventory_location_id
 WHERE a.role='SELLER' AND a.actor_user_id=actor AND marketplace.city_commercial_actor_activation_is_current(a.id) AND policy IS NOT NULL
 ORDER BY l.location_name,a.id LIMIT 20
 ) r;
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO sources FROM (
 SELECT g.seller_location_id location_id,g.producer_site_id,g.producer_organisation_id,o.public_name,l.site_name,l.district,l.activity_types
 FROM marketplace.city_commercial_catalogue_source_discovery_grants g
 JOIN marketplace.producer_sites l ON l.id=g.producer_site_id AND l.organisation_id=g.producer_organisation_id
 JOIN marketplace.organisations o ON o.id=g.producer_organisation_id
 JOIN marketplace.inventory_locations sellerloc ON sellerloc.id=g.seller_location_id AND sellerloc.organisation_id=g.seller_organisation_id
 WHERE policy IS NOT NULL AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(seller_sites) x WHERE x->>'location_id'=g.seller_location_id::text AND x->>'organisation_id'=g.seller_organisation_id::text)
 AND marketplace.city_commercial_producer_site_is_current(g.producer_organisation_id,g.producer_site_id)
 ORDER BY o.public_name,l.site_name,g.id LIMIT 50
 ) r;
 SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO families FROM (
 SELECT id family_id,family_name,category_group FROM marketplace.catalogue_families
 WHERE policy IS NOT NULL AND jsonb_array_length(seller_sites)>0 AND category_code=p_category AND family_status<>'ARCHIVED'
 AND (p_search='' OR strpos(lower(family_name),lower(btrim(p_search)))>0)
 ORDER BY family_name,id LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('policy',policy,'seller_sites',seller_sites,'sources',sources,'families',families);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_catalogue_permissions(p_draft uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); d marketplace.city_commercial_catalogue_submissions; r marketplace.city_commercial_catalogue_reviews; producer boolean; reviewer boolean; ops boolean;
BEGIN
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF actor IS NULL OR NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=p_draft;
 producer:=actor<>d.author_id AND EXISTS(SELECT 1 FROM marketplace.city_commercial_actor_activations a WHERE a.role='PRODUCER' AND a.actor_user_id=actor AND a.organisation_id=d.producer_id AND a.producer_site_id=d.producer_site_id AND marketplace.city_commercial_actor_activation_is_current(a.id));
 reviewer:=actor<>d.author_id AND EXISTS(SELECT 1 FROM marketplace.listing_draft_site_access g JOIN marketplace.platform_roles pr ON pr.user_id=g.user_id AND pr.platform_role='VERIFIER' AND pr.revoked_at IS NULL WHERE g.location_id=d.seller_location_id AND g.user_id=actor AND g.capability='REVIEWER' AND g.revoked_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE');
 ops:=actor<>d.author_id AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE');
 IF NOT (actor=d.author_id OR producer OR reviewer OR ops) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('draft_id',d.draft_id,'is_author',actor=d.author_id,'can_producer_confirm',producer,'can_review',reviewer,'can_publish',ops AND r.reviewer_id IS NOT NULL AND actor<>r.reviewer_id,'materials',d.materials,'activity_claim',d.activity_claim,'producer_site_name',(SELECT site_name FROM marketplace.producer_sites WHERE id=d.producer_site_id));
END $function$;
CREATE OR REPLACE FUNCTION marketplace.receive_city_commercial_source_inventory(p_listing uuid, p_location uuid, p_receipt uuid, p_shipment_ref uuid, p_quantity integer, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE evidence_digest text; actor uuid:=marketplace.current_auth_user_id(); org uuid; sku uuid; prior marketplace.city_commercial_inbound_receipts;
 lot uuid; move uuid;
BEGIN
 IF actor IS NULL THEN
   RAISE EXCEPTION 'city_commercial_inbound_auth_required' USING ERRCODE='42501';
 END IF;
 IF p_listing IS NULL OR p_location IS NULL OR p_receipt IS NULL OR p_shipment_ref IS NULL
   OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 1000
   OR p_confirmed IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'city_commercial_inbound_confirmation_required' USING ERRCODE='22023';
 END IF;
 SELECT c.organisation_id,c.sku_id INTO org,sku FROM marketplace.city_commercial_inbound_context(p_listing,p_location) c;
 PERFORM 1 FROM marketplace.organisation_members m
 JOIN marketplace.listing_draft_site_access access ON access.location_id=p_location
  AND access.user_id=m.user_id AND access.capability='AUTHOR' AND access.revoked_at IS NULL
 WHERE m.organisation_id=org AND m.user_id=actor AND m.membership_status='ACTIVE'
   AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR','INVENTORY_OPERATOR')
 FOR SHARE OF m,access;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_inbound_receiver_required' USING ERRCODE='42501'; END IF;
 evidence_digest:=marketplace.lock_city_commercial_inbound_packet(p_receipt,p_receipt,p_listing,p_location,p_shipment_ref,actor,'RECEIVE',p_quantity,NULL);
 -- Receipt ID + supplier shipment line identity are stable independently of retries.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_receipt::text,131));
 PERFORM pg_advisory_xact_lock(hashtextextended(org::text||':'||p_shipment_ref::text,132));
 SELECT * INTO prior FROM marketplace.city_commercial_inbound_receipts WHERE id=p_receipt;
 IF FOUND THEN
   IF (prior.organisation_id,prior.listing_id,prior.inventory_location_id,prior.sku_id,prior.shipment_line_ref,
      prior.received_quantity,prior.received_by,prior.evidence_sha256) IS DISTINCT FROM
      (org,p_listing,p_location,sku,p_shipment_ref,p_quantity,actor,evidence_digest) THEN
     RAISE EXCEPTION 'city_commercial_inbound_receipt_replay_conflict' USING ERRCODE='22023';
   END IF;
   RETURN jsonb_build_object('receipt_id',prior.id,'quarantine_lot_id',prior.quarantine_lot_id,
      'received_quantity',prior.received_quantity,'replayed',true);
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.city_commercial_inbound_receipts r WHERE r.organisation_id=org AND r.shipment_line_ref=p_shipment_ref) THEN
   RAISE EXCEPTION 'city_commercial_inbound_shipment_already_recorded' USING ERRCODE='22023';
 END IF;
 INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
    quantity_received,quantity_available,lot_status)
 VALUES(org,sku,p_location,'CITY-COMMERCIAL-RECEIPT-'||p_receipt::text,p_quantity,0,'QUARANTINE') RETURNING id INTO lot;
 INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
 VALUES(lot,'RECEIVE',p_quantity,'CITY_COMMERCIAL_INBOUND_RECEIPT',p_receipt,actor) RETURNING id INTO move;
 INSERT INTO marketplace.city_commercial_inbound_receipts(id,organisation_id,listing_id,inventory_location_id,sku_id,
    shipment_line_ref,quarantine_lot_id,receive_movement_id,received_quantity,received_by,evidence_sha256)
 VALUES(p_receipt,org,p_listing,p_location,sku,p_shipment_ref,lot,move,p_quantity,actor,evidence_digest);
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_COMMERCIAL_INBOUND_RECEIVED','inventory_lot',lot,p_receipt::text,
     jsonb_build_object('received_quantity',p_quantity,'available_quantity',0));
 RETURN jsonb_build_object('receipt_id',p_receipt,'quarantine_lot_id',lot,'received_quantity',p_quantity,
    'replayed',false);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.review_city_commercial_catalogue(p_draft uuid, p_manifest uuid, p_request uuid, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); d marketplace.city_commercial_catalogue_submissions; old marketplace.city_commercial_catalogue_reviews;
BEGIN
 IF actor IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true OR NOT marketplace.lock_city_commercial_catalogue_evidence(p_draft,p_manifest)
 THEN RAISE EXCEPTION 'city_catalogue_current_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO d FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF actor=d.author_id OR EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id IN(d.seller_id,d.producer_id) AND user_id=actor AND membership_status='ACTIVE')
 OR marketplace.listing_draft_site_organisation(d.seller_location_id,'REVIEWER') IS DISTINCT FROM d.seller_id THEN
 RAISE EXCEPTION 'city_catalogue_independent_reviewer_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM marketplace.city_commercial_catalogue_reviews WHERE draft_id=d.draft_id;
 IF FOUND THEN IF (old.evidence_manifest_id,old.reviewer_id,old.review_request_id) IS DISTINCT FROM (p_manifest,actor,p_request) THEN RAISE EXCEPTION 'city_catalogue_review_conflicting_replay' USING ERRCODE='22023'; END IF; RETURN d.draft_id; END IF;
 -- Cannot convert an already reviewed legacy draft into a commercial approval.
 IF EXISTS(SELECT 1 FROM marketplace.listing_draft_reviews WHERE draft_id=d.draft_id AND revision=d.revision) THEN RAISE EXCEPTION 'city_catalogue_prior_review_denied' USING ERRCODE='55000'; END IF;
 PERFORM marketplace.review_listing_draft_revision(d.draft_id,d.revision,'REVIEWED','Commercial exact evidence and producer consent reviewed');
 INSERT INTO marketplace.city_commercial_catalogue_reviews(draft_id,revision,evidence_manifest_id,reviewer_id,review_request_id) VALUES(d.draft_id,d.revision,p_manifest,actor,p_request);
 RETURN d.draft_id;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.submit_city_commercial_catalogue_draft(p_draft uuid, p_policy uuid, p_location uuid, p_family uuid, p_producer_site uuid, p_name text, p_variant text, p_quantity integer, p_unit text, p_materials text, p_activity text, p_price_minor bigint, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); seller uuid; producer uuid; policy marketplace.city_commercial_catalogue_policies; prior marketplace.city_commercial_catalogue_submissions;
BEGIN
 IF actor IS NULL OR p_draft IS NULL OR p_policy IS NULL OR p_location IS NULL OR p_family IS NULL OR p_producer_site IS NULL
 OR p_name IS NULL OR p_variant IS NULL OR p_materials IS NULL OR p_quantity IS NULL OR p_unit IS NULL OR p_activity IS NULL OR p_price_minor IS NULL
 OR length(btrim(p_name)) NOT BETWEEN 2 AND 160 OR length(btrim(p_variant)) NOT BETWEEN 1 AND 80
 OR length(btrim(p_materials)) NOT BETWEEN 2 AND 500 OR p_quantity NOT BETWEEN 1 AND 1000 OR p_unit NOT IN('piece','set')
 OR p_activity NOT IN('MADE','PROCESSED','PACKED','ASSEMBLED') OR p_price_minor NOT BETWEEN 100 AND 999999999 OR p_confirmed IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'city_catalogue_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_catalogue_policies WHERE id=p_policy AND enabled AND revoked_at IS NULL
 AND effective_at<=clock_timestamp() AND expires_at>clock_timestamp() AND marketplace.commercial_payment_mode_matches_database(mode) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_policy_closed' USING ERRCODE='55000'; END IF;
 SELECT organisation_id INTO seller FROM marketplace.city_commercial_actor_activations WHERE role='SELLER' AND actor_user_id=actor AND inventory_location_id=p_location;
 SELECT organisation_id INTO producer FROM marketplace.producer_sites WHERE id=p_producer_site AND p_activity=ANY(activity_types);
 IF seller IS NULL OR producer IS NULL OR seller=producer OR NOT marketplace.lock_city_commercial_seller_site_current(seller,p_location)
 OR NOT marketplace.lock_city_commercial_producer_site_current(producer,p_producer_site)
 OR marketplace.listing_draft_site_organisation(p_location,'AUTHOR') IS DISTINCT FROM seller THEN
  RAISE EXCEPTION 'city_catalogue_actor_site_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.catalogue_families WHERE id=p_family AND category_code=policy.category_code AND family_status<>'ARCHIVED' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_catalogue_category_not_supported' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=p_draft;
 IF FOUND THEN
  IF (prior.policy_id,prior.author_id,prior.seller_id,prior.seller_location_id,prior.producer_id,prior.producer_site_id,prior.family_id,prior.product_name,prior.variant_name,prior.pack_quantity,prior.pack_unit,prior.materials,prior.activity_claim,prior.price_minor)
  IS DISTINCT FROM (p_policy,actor,seller,p_location,producer,p_producer_site,p_family,btrim(p_name),btrim(p_variant),p_quantity,p_unit,btrim(p_materials),p_activity,p_price_minor)
  THEN RAISE EXCEPTION 'city_catalogue_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN prior.draft_id;
 END IF;
 -- A legacy draft cannot retrospectively be labelled real commercial.
 IF EXISTS(SELECT 1 FROM marketplace.listing_drafts WHERE id=p_draft) THEN RAISE EXCEPTION 'city_catalogue_prior_draft_denied' USING ERRCODE='22023'; END IF;
 PERFORM marketplace.save_listing_draft_revision(p_draft,p_location,p_family,0,left(btrim(p_name)||' · '||btrim(p_variant)||' · '||btrim(p_materials),500), 'COMMERCIAL-'||p_draft,true);
 INSERT INTO marketplace.city_commercial_catalogue_submissions(draft_id,revision,policy_id,author_id,seller_id,seller_location_id,producer_id,producer_site_id,family_id,product_name,variant_name,pack_quantity,pack_unit,materials,activity_claim,price_minor)
 VALUES(p_draft,1,p_policy,actor,seller,p_location,producer,p_producer_site,p_family,btrim(p_name),btrim(p_variant),p_quantity,p_unit,btrim(p_materials),p_activity,p_price_minor);
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_CATALOGUE_SUBMITTED','listing_draft',p_draft,p_draft::text,jsonb_build_object('sale_ready',false));
 RETURN p_draft;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_lane()
 RETURNS gramsetu_ops_private.lane_binding
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding;
BEGIN
 IF NOT gramsetu_ops_private.reviewed_wiring() OR session_user NOT IN('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc')
 OR current_database()~*'test|synthetic|qa|sandbox|disposable' THEN RAISE EXCEPTION '0209 wiring closed' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT b FROM gramsetu_ops_private.lane_binding WHERE lane=session_user FOR SHARE;
 IF b.database_name<>current_database() OR b.revoked_at IS NOT NULL OR b.valid_from>clock_timestamp() OR b.valid_until<=clock_timestamp()
 OR b.allowlist_sha256 IS DISTINCT FROM gramsetu_ops_private.effective_allowlist_sha(b.lane)
 THEN RAISE EXCEPTION '0209 lane/key denied' USING ERRCODE='42501'; END IF;
 RETURN b;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.staff_lane_current(p_actor uuid, p_lane text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_actor AND to_jsonb(u)->'emailVerified'='true'::jsonb) THEN RETURN false; END IF;
 IF p_lane IN('gs_ops_applicant_rpc','gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_source_receive_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc') THEN RETURN true; END IF;
 RETURN EXISTS(SELECT 1 FROM marketplace.platform_roles r WHERE r.user_id=p_actor AND r.platform_role=CASE p_lane WHEN 'gs_ops_verifier_rpc' THEN 'VERIFIER' WHEN 'gs_ops_catalogue_verifier_rpc' THEN 'VERIFIER' WHEN 'gs_ops_source_inspect_rpc' THEN 'VERIFIER' WHEN 'gs_ops_activator_rpc' THEN 'OPERATIONS_ADMIN' WHEN 'gs_ops_catalogue_publish_rpc' THEN 'OPERATIONS_ADMIN' ELSE '' END AND r.revoked_at IS NULL);
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_ops_private.current_grant(p_id uuid)
 RETURNS gramsetu_ops_private.operation_grants
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_ops_private.lane_binding:=gramsetu_ops_private.current_lane(); g gramsetu_ops_private.operation_grants;
BEGIN
 SELECT * INTO STRICT g FROM gramsetu_ops_private.operation_grants WHERE id=p_id AND lane=b.lane FOR SHARE;
 IF g.revoked_at IS NOT NULL OR g.valid_from>clock_timestamp() OR g.valid_until<=clock_timestamp() OR g.valid_until>b.valid_until
 OR g.scope_sha256 IS DISTINCT FROM gramsetu_ops_private.grant_scope_sha(g) OR NOT gramsetu_ops_private.staff_lane_current(g.actor_user_id,g.lane)
 OR NOT gramsetu_ops_private.independent_reviewers_current(g.independent_reviewer_id,g.independent_approver_id,g.valid_from)
 OR NOT EXISTS(SELECT 1 FROM (VALUES
('gs_ops_applicant_rpc','read_city_commercial_enrollment_policy','application_policy_role'),
('gs_ops_applicant_rpc','submit_city_commercial_enrollment','enrollment_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_enrollments','self_list'),
('gs_ops_applicant_rpc','read_my_city_commercial_actor_activations','self_list'),
('gs_ops_applicant_rpc','list_my_city_commercial_membership_documents','self_list'),
('gs_ops_applicant_rpc','activate_my_city_commercial_buyer','enrollment'),
('gs_ops_applicant_rpc','issue_my_city_commercial_membership_document','enrollment_document_policy'),
('gs_ops_applicant_rpc','read_my_city_commercial_membership_document','document'),
('gs_ops_verifier_rpc','review_registration','intake'),
('gs_ops_verifier_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_activator_rpc','list_my_city_commercial_enrollment_review_work','assigned_list'),
('gs_ops_verifier_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_activator_rpc','act_my_city_commercial_enrollment_review','assignment'),
('gs_ops_catalogue_seller_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_producer_rpc','read_city_commercial_catalogue_policy','catalogue_policy'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_producer_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_verifier_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_publish_rpc','list_my_city_commercial_catalogue_work','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_context','self_list'),
('gs_ops_catalogue_seller_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','read_my_city_commercial_catalogue_permissions','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','read_city_commercial_catalogue_review_evidence','catalogue_draft'),
('gs_ops_catalogue_seller_rpc','submit_city_commercial_catalogue_draft','catalogue_draft'),
('gs_ops_catalogue_producer_rpc','confirm_city_commercial_catalogue_producer','catalogue_draft'),
('gs_ops_catalogue_verifier_rpc','review_city_commercial_catalogue','catalogue_draft'),
('gs_ops_catalogue_publish_rpc','publish_city_commercial_catalogue','catalogue_draft'),
('gs_ops_source_receive_rpc','receive_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_source_inspect_rpc','inspect_city_commercial_source_inventory','inbound_receipt'),
('gs_ops_custody_dispatch_rpc','dispatch_city_inventory_custody','custody_transfer'),
('gs_ops_custody_receive_rpc','receive_city_inventory_custody','custody_transfer'),
('gs_ops_custody_dispatch_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_custody_receive_rpc','list_city_inventory_custody_work','self_list'),
('gs_ops_catalogue_seller_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_source_receive_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_dispatch_rpc','list_my_city_commercial_stock_dashboard','self_list'),
('gs_ops_custody_receive_rpc','list_my_city_commercial_stock_dashboard','self_list')
 ) AS v(lane,op,kind) WHERE (v.lane,v.op,v.kind)=(g.lane,g.operation,g.resource_kind))
 THEN RAISE EXCEPTION '0209 grant denied' USING ERRCODE='42501'; END IF;
 RETURN g;
END $function$;

CREATE FUNCTION gramsetu_ops_private.catalogue_terms(p_draft uuid,p_policy uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v text;
BEGIN
 PERFORM gramsetu_ops_private.verify_bound();
 SELECT p.supply_terms_sha256 INTO STRICT v FROM marketplace.city_commercial_catalogue_submissions d JOIN marketplace.city_commercial_catalogue_policies p ON p.id=d.policy_id
 WHERE d.draft_id=p_draft AND p.id=p_policy AND p.enabled AND p.revoked_at IS NULL AND p.effective_at<=clock_timestamp() AND p.expires_at>clock_timestamp() FOR SHARE OF d,p;
 RETURN v;
END $fn$;
CREATE FUNCTION gramsetu_ops_private.custody_evidence() RETURNS text LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE g gramsetu_ops_private.operation_grants;
BEGIN
 PERFORM gramsetu_ops_private.verify_bound(); g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF g.operation NOT IN('dispatch_city_inventory_custody','receive_city_inventory_custody') OR g.review_evidence_sha256!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION '0212 custody review denied' USING ERRCODE='42501';END IF;
 RETURN g.review_evidence_sha256;
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_private.catalogue_terms(uuid,uuid),gramsetu_ops_private.custody_evidence() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.catalogue_terms(uuid,uuid),gramsetu_ops_private.custody_evidence() TO gs_ops_wrapper_owner;
CREATE FUNCTION gramsetu_ops_private.custody_source_current(p_lot uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE l marketplace.inventory_lots; g gramsetu_ops_private.operation_grants;
BEGIN
 PERFORM gramsetu_ops_private.verify_bound();g:=gramsetu_ops_private.current_grant(current_setting('gramsetu.ops_grant',true)::uuid);
 IF g.operation IS DISTINCT FROM 'dispatch_city_inventory_custody' OR p_lot IS DISTINCT FROM g.policy_id THEN RAISE EXCEPTION '0212 custody source scope denied' USING ERRCODE='42501';END IF;
 -- Match canonical custody lock order and avoid shared-to-exclusive lot upgrade.
 PERFORM marketplace.lock_city_inventory_custody_scope(g.aux_id,'DISPATCH');
 SELECT * INTO l FROM marketplace.inventory_lots WHERE id=p_lot FOR UPDATE;
 PERFORM 1 FROM marketplace.inventory_transfer_routes WHERE id=g.aux_id FOR SHARE;
 IF NOT FOUND OR l.lot_status IS DISTINCT FROM 'AVAILABLE' THEN RETURN false;END IF;
 RETURN marketplace.city_commercial_source_lineage_current(l.id,l.organisation_id,l.product_sku_id);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_private.custody_source_current(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION gramsetu_ops_private.custody_source_current(uuid) TO gs_ops_wrapper_owner;
GRANT CREATE ON SCHEMA gramsetu_ops_runtime TO gs_ops_wrapper_owner;
CREATE FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_policy(p_category text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_city_commercial_catalogue_policy','catalogue_policy',NULL::uuid,jsonb_build_object('p_category',p_category));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 v_result:=marketplace.read_city_commercial_catalogue_policy(p_category);IF v_result->>'policy_id' IS DISTINCT FROM v_scope->>'policy_id' THEN RAISE EXCEPTION '0212 catalogue policy scope' USING ERRCODE='42501';END IF;RETURN v_result;
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_policy(text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_commercial_catalogue_policy(text) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_policy(text) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_policy(text) TO gs_ops_catalogue_seller_rpc,gs_ops_catalogue_producer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_catalogue_work(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_catalogue_work','self_list',NULL::uuid,jsonb_build_object('p_limit',p_limit));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '0212 list limit denied' USING ERRCODE='42501';END IF; RETURN marketplace.list_my_city_commercial_catalogue_work(p_limit);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_catalogue_work(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_catalogue_work(integer) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_catalogue_work(integer) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_catalogue_work(integer) TO gs_ops_catalogue_seller_rpc,gs_ops_catalogue_producer_rpc,gs_ops_catalogue_verifier_rpc,gs_ops_catalogue_publish_rpc;
CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_context(p_category text,p_search text,p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_catalogue_context','self_list',NULL::uuid,jsonb_build_object('p_category',p_category,'p_search',p_search,'p_limit',p_limit));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '0212 list limit denied' USING ERRCODE='42501';END IF; RETURN marketplace.read_my_city_commercial_catalogue_context(p_category,p_search,p_limit);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_context(text,text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_catalogue_context(text,text,integer) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_context(text,text,integer) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_context(text,text,integer) TO gs_ops_catalogue_seller_rpc,gs_ops_catalogue_producer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_permissions(p_draft uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_my_city_commercial_catalogue_permissions','catalogue_draft',p_draft,jsonb_build_object('p_draft',p_draft));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 RETURN marketplace.read_my_city_commercial_catalogue_permissions(p_draft);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_permissions(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_my_city_commercial_catalogue_permissions(uuid) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_permissions(uuid) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_my_city_commercial_catalogue_permissions(uuid) TO gs_ops_catalogue_seller_rpc,gs_ops_catalogue_producer_rpc,gs_ops_catalogue_verifier_rpc,gs_ops_catalogue_publish_rpc;
CREATE FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_review_evidence(p_draft uuid,p_manifest uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('read_city_commercial_catalogue_review_evidence','catalogue_draft',p_draft,jsonb_build_object('p_draft',p_draft,'p_manifest',p_manifest));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_manifest::text IS DISTINCT FROM v_scope->>'aux_id' THEN RAISE EXCEPTION '0212 evidence scope' USING ERRCODE='42501';END IF; RETURN marketplace.read_city_commercial_catalogue_review_evidence(p_draft,p_manifest);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_review_evidence(uuid,uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.read_city_commercial_catalogue_review_evidence(uuid,uuid) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_review_evidence(uuid,uuid) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.read_city_commercial_catalogue_review_evidence(uuid,uuid) TO gs_ops_catalogue_verifier_rpc;
CREATE FUNCTION gramsetu_ops_runtime.submit_city_commercial_catalogue_draft(p_draft uuid,p_policy uuid,p_location uuid,p_family uuid,p_producer_site uuid,p_name text,p_variant text,p_quantity integer,p_unit text,p_materials text,p_activity text,p_price_minor bigint,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('submit_city_commercial_catalogue_draft','catalogue_draft',p_draft,jsonb_build_object('p_draft',p_draft,'p_policy',p_policy,'p_location',p_location,'p_family',p_family,'p_producer_site',p_producer_site,'p_name',p_name,'p_variant',p_variant,'p_quantity',p_quantity,'p_unit',p_unit,'p_materials',p_materials,'p_activity',p_activity,'p_price_minor',p_price_minor,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_policy::text IS DISTINCT FROM v_scope->>'policy_id' OR p_location::text IS DISTINCT FROM v_scope->>'aux_id' THEN RAISE EXCEPTION '0212 draft policy/location scope' USING ERRCODE='42501';END IF; RETURN marketplace.submit_city_commercial_catalogue_draft(p_draft,p_policy,p_location,p_family,p_producer_site,p_name,p_variant,p_quantity,p_unit,p_materials,p_activity,p_price_minor,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.submit_city_commercial_catalogue_draft(uuid,uuid,uuid,uuid,uuid,text,text,integer,text,text,text,bigint,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.submit_city_commercial_catalogue_draft(uuid,uuid,uuid,uuid,uuid,text,text,integer,text,text,text,bigint,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.submit_city_commercial_catalogue_draft(uuid,uuid,uuid,uuid,uuid,text,text,integer,text,text,text,bigint,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.submit_city_commercial_catalogue_draft(uuid,uuid,uuid,uuid,uuid,text,text,integer,text,text,text,bigint,boolean) TO gs_ops_catalogue_seller_rpc;
CREATE FUNCTION gramsetu_ops_runtime.confirm_city_commercial_catalogue_producer(p_draft uuid,p_request uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('confirm_city_commercial_catalogue_producer','catalogue_draft',p_draft,jsonb_build_object('p_draft',p_draft,'p_request',p_request,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF v_scope->>'policy_id' IS NULL THEN RAISE EXCEPTION '0212 consent policy scope' USING ERRCODE='42501';END IF; RETURN marketplace.confirm_city_commercial_catalogue_producer(p_draft,gramsetu_ops_private.catalogue_terms(p_draft,(v_scope->>'policy_id')::uuid),p_request,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.confirm_city_commercial_catalogue_producer(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.confirm_city_commercial_catalogue_producer(uuid,text,uuid,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.confirm_city_commercial_catalogue_producer(uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.confirm_city_commercial_catalogue_producer(uuid,uuid,boolean) TO gs_ops_catalogue_producer_rpc;
CREATE FUNCTION gramsetu_ops_runtime.review_city_commercial_catalogue(p_draft uuid,p_manifest uuid,p_request uuid,p_confirmed boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('review_city_commercial_catalogue','catalogue_draft',p_draft,jsonb_build_object('p_draft',p_draft,'p_manifest',p_manifest,'p_request',p_request,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_manifest::text IS DISTINCT FROM v_scope->>'aux_id' THEN RAISE EXCEPTION '0212 evidence scope' USING ERRCODE='42501';END IF; RETURN marketplace.review_city_commercial_catalogue(p_draft,p_manifest,p_request,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.review_city_commercial_catalogue(uuid,uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.review_city_commercial_catalogue(uuid,uuid,uuid,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.review_city_commercial_catalogue(uuid,uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.review_city_commercial_catalogue(uuid,uuid,uuid,boolean) TO gs_ops_catalogue_verifier_rpc;
CREATE FUNCTION gramsetu_ops_runtime.publish_city_commercial_catalogue(p_draft uuid,p_request uuid,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('publish_city_commercial_catalogue','catalogue_draft',p_draft,jsonb_build_object('p_draft',p_draft,'p_request',p_request,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; RETURN marketplace.publish_city_commercial_catalogue(p_draft,p_request,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.publish_city_commercial_catalogue(uuid,uuid,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.publish_city_commercial_catalogue(uuid,uuid,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.publish_city_commercial_catalogue(uuid,uuid,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.publish_city_commercial_catalogue(uuid,uuid,boolean) TO gs_ops_catalogue_publish_rpc;
CREATE FUNCTION gramsetu_ops_runtime.receive_city_commercial_source_inventory(p_listing uuid,p_location uuid,p_receipt uuid,p_shipment_ref uuid,p_quantity integer,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('receive_city_commercial_source_inventory','inbound_receipt',p_receipt,jsonb_build_object('p_listing',p_listing,'p_location',p_location,'p_receipt',p_receipt,'p_shipment_ref',p_shipment_ref,'p_quantity',p_quantity,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_listing::text IS DISTINCT FROM v_scope->>'aux_id' OR p_location::text IS DISTINCT FROM v_scope->>'policy_id' THEN RAISE EXCEPTION '0212 source listing/site scope' USING ERRCODE='42501';END IF; RETURN marketplace.receive_city_commercial_source_inventory(p_listing,p_location,p_receipt,p_shipment_ref,p_quantity,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean) TO gs_ops_source_receive_rpc;
CREATE FUNCTION gramsetu_ops_runtime.inspect_city_commercial_source_inventory(p_receipt uuid,p_inspection uuid,p_counted integer,p_accepted integer,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('inspect_city_commercial_source_inventory','inbound_receipt',p_receipt,jsonb_build_object('p_receipt',p_receipt,'p_inspection',p_inspection,'p_counted',p_counted,'p_accepted',p_accepted,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_inspection::text IS DISTINCT FROM v_scope->>'aux_id' THEN RAISE EXCEPTION '0212 inspection packet scope' USING ERRCODE='42501';END IF; RETURN marketplace.inspect_city_commercial_source_inventory(p_receipt,p_inspection,p_counted,p_accepted,p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean) TO gs_ops_source_inspect_rpc;
CREATE FUNCTION gramsetu_ops_runtime.dispatch_city_inventory_custody(p_transfer_id uuid,p_route_id uuid,p_source_lot_id uuid,p_quantity integer,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('dispatch_city_inventory_custody','custody_transfer',p_transfer_id,jsonb_build_object('p_transfer_id',p_transfer_id,'p_route_id',p_route_id,'p_source_lot_id',p_source_lot_id,'p_quantity',p_quantity,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_route_id::text IS DISTINCT FROM v_scope->>'aux_id' OR p_source_lot_id::text IS DISTINCT FROM v_scope->>'policy_id' OR p_quantity NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION '0212 custody route/lot scope' USING ERRCODE='42501';END IF; IF NOT gramsetu_ops_private.custody_source_current(p_source_lot_id) THEN RAISE EXCEPTION '0212 reviewed source lineage required' USING ERRCODE='42501';END IF; RETURN marketplace.dispatch_city_inventory_custody(p_transfer_id,p_route_id,p_source_lot_id,p_quantity,gramsetu_ops_private.custody_evidence(),p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.dispatch_city_inventory_custody(uuid,uuid,uuid,integer,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.dispatch_city_inventory_custody(uuid,uuid,uuid,numeric,text,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.dispatch_city_inventory_custody(uuid,uuid,uuid,integer,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.dispatch_city_inventory_custody(uuid,uuid,uuid,integer,boolean) TO gs_ops_custody_dispatch_rpc;
CREATE FUNCTION gramsetu_ops_runtime.receive_city_inventory_custody(p_transfer_id uuid,p_received_quantity integer,p_received_intact boolean,p_confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('receive_city_inventory_custody','custody_transfer',p_transfer_id,jsonb_build_object('p_transfer_id',p_transfer_id,'p_received_quantity',p_received_quantity,'p_received_intact',p_received_intact,'p_confirmed',p_confirmed));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION '0212 explicit confirmation required' USING ERRCODE='42501';END IF; IF p_received_quantity NOT BETWEEN 0 AND 1000 THEN RAISE EXCEPTION '0212 custody count scope' USING ERRCODE='42501';END IF; RETURN marketplace.receive_city_inventory_custody(p_transfer_id,p_received_quantity,p_received_intact,gramsetu_ops_private.custody_evidence(),p_confirmed);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.receive_city_inventory_custody(uuid,integer,boolean,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.receive_city_inventory_custody(uuid,numeric,boolean,text,boolean) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.receive_city_inventory_custody(uuid,integer,boolean,boolean) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.receive_city_inventory_custody(uuid,integer,boolean,boolean) TO gs_ops_custody_receive_rpc;
CREATE FUNCTION gramsetu_ops_runtime.list_city_inventory_custody_work(p_direction text,p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('list_city_inventory_custody_work','self_list',NULL::uuid,jsonb_build_object('p_direction',p_direction,'p_limit',p_limit));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF NOT coalesce((session_user='gs_ops_custody_dispatch_rpc' AND p_direction='DISPATCH') OR (session_user='gs_ops_custody_receive_rpc' AND p_direction='RECEIVE'),false) THEN RAISE EXCEPTION '0212 custody direction denied' USING ERRCODE='42501';END IF; IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '0212 list limit denied' USING ERRCODE='42501';END IF; RETURN marketplace.list_city_inventory_custody_work(p_direction,p_limit);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_city_inventory_custody_work(text,integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_city_inventory_custody_work(text,integer) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_city_inventory_custody_work(text,integer) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_city_inventory_custody_work(text,integer) TO gs_ops_custody_dispatch_rpc,gs_ops_custody_receive_rpc;
CREATE FUNCTION gramsetu_ops_runtime.list_my_city_commercial_stock_dashboard(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_ops_private.verify_bound('list_my_city_commercial_stock_dashboard','self_list',NULL::uuid,jsonb_build_object('p_limit',p_limit));v_scope jsonb:=gramsetu_ops_private.bound_scope();v_result jsonb;
BEGIN
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0212 actor denied' USING ERRCODE='42501';END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION '0212 list limit denied' USING ERRCODE='42501';END IF; RETURN marketplace.list_my_city_commercial_stock_dashboard(p_limit);
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_stock_dashboard(integer) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_stock_dashboard(integer) TO gs_ops_wrapper_owner;
ALTER FUNCTION gramsetu_ops_runtime.list_my_city_commercial_stock_dashboard(integer) OWNER TO gs_ops_wrapper_owner;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.list_my_city_commercial_stock_dashboard(integer) TO gs_ops_catalogue_seller_rpc,gs_ops_source_receive_rpc,gs_ops_custody_dispatch_rpc,gs_ops_custody_receive_rpc;
REVOKE CREATE ON SCHEMA gramsetu_ops_runtime FROM gs_ops_wrapper_owner;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_catalogue_seller_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_catalogue_seller_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_catalogue_producer_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_catalogue_producer_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_catalogue_verifier_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_catalogue_verifier_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_catalogue_publish_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_catalogue_publish_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_source_receive_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_source_receive_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_source_inspect_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_source_inspect_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_custody_dispatch_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_custody_dispatch_rpc;
GRANT USAGE ON SCHEMA gramsetu_ops_runtime TO gs_ops_custody_receive_rpc;
GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.challenge(uuid),gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text),gramsetu_ops_runtime.confirm_actor() TO gs_ops_custody_receive_rpc;
DO $closed$ BEGIN
IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc') AND rolcanlogin) THEN RAISE EXCEPTION '0212 closed invariant';END IF;
END $closed$;
COMMIT;
