-- 0210 REVIEW ONLY, no activation. Exact detached 0209 SHA 51c1ceed15ff0d71cae177c70bca4637707a0393a56e06bc79fbe6d9f07630e4.
-- Native closure SHA b37afe6e99b8ffe25d7624b644eac485d6c6edbf24b4becef7fd67156f5e593c
-- 11 external assigned-workqueue-only ops wrappers, 88 transitive functions, 17 direct identity references, 17 RLS policies.
-- Legacy Auth unchanged; no runtime grants; existing reviewed_wiring remains literal false.
BEGIN;
DO $pin$ DECLARE r record; BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) THEN RAISE EXCEPTION '0210 requires closed empty registry';END IF;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.prokind='f' AND strpos(p.prosrc,'auth.uid()')>0)<>120 THEN RAISE EXCEPTION '0210 direct identity inventory drift';END IF;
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
('gramsetu_ops_private.current_grant(uuid)','56a180ed7f9bf3d55040cd62ddbfcc2874d98e05f9ee1b05c315d77328e98019','d88ac189d4b4645cdb95a6b045af1e8a830e7efad39d53a820bad33c92c7680f','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.current_lane()','460c764d5b801360bd759013d14363e3d859c6c64301ff5f90390eedc99b0991','9a8e035106b25b933d3119ecc80aeea3c488bf0cdaa9c99e8c26fe23f6286122','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.effective_allowlist_sha(text)','327154f8c21a1cd4c1f255549be10688c4b36a30eeae94a0f6913a0a2b1aa6db','4b6d4ba55699a723b5bcd12b732524e8f0ce6a5694ddec5fc5143d890e9fd7be','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.grant_scope_sha(gramsetu_ops_private.operation_grants)','236bded22c0f784ccc738a7e2a501199fe8e091759ef76a93b49cefe4e53535a','419bd6f8ca8334c660b460cb944c8fe180dc9cb80726120de2a8a04df2d0595c','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_private.independent_reviewers_current(uuid,uuid,timestamp with time zone)','ad1567df127e423fad15a0d933223c495c9e2a9f3d10e21a6043e5b54428b92d','0eb68a4e8ad912633ae10542c38c5532022cfe09e7293dd8bbf280fb484f4546','postgres','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'),
('gramsetu_ops_private.reviewed_wiring()','14ec4e9a9036530f580c698c5fd2bef33361315adef99c32bd990391b9c7ce34','f314251eee972ba6702abe6315463188cda876208f49bec46a8ed79cdda18b4a','postgres','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'),
('gramsetu_ops_private.staff_lane_current(uuid,text)','4043022d1ef810a047ee46f3509573635d593d1603b48c91b9041239eba95660','56ba448ebce64c19574771bd5c6d68518d12e4db433f539f88b240f45bdd917d','postgres','{postgres=X/postgres,gs_ops_proof_owner=X/postgres}'),
('gramsetu_ops_private.verify_bound(text,text,uuid,jsonb)','f8376caa29b9ce546b0bf8ec7033a28a6404bf19602d47d90361d015ede23394','883ee72e30cdcad1cc2b9c46442639746fc4938c2814dad868629d35d7e210b8','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_wrapper_owner=X/gs_ops_proof_owner}'),
('gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)','2784920cf88605408e1ab2dfc0e78e86eaffc17924ab8a54bf8e1f0a860b68dc','06b75cfed5f8103e83a468ae95c25e14c247015b2e0ee7c61622624dbd456da7','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_verifier_rpc=X/gs_ops_wrapper_owner,gs_ops_activator_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.activate_city_commercial_business_role(uuid,uuid,boolean)','b243ced3671a112ed1b32940ec59a6a29e694040ee1ee5152a6a9dd911473832','ef091252f35653f7fb8b3716d4d599277e7cb3d1af7c375be0cd0610c16510ae','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_activator_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.activate_my_city_commercial_buyer(uuid,uuid,boolean)','fe6bb17ff43e73f4c95568b00b9ae9bc3b27e06da64b19643bd706825cff4e06','c6b25db2971b185b93fd9aa72f8ad2aea569df051d8f439b43c07361b04ab20b','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_applicant_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.attest_city_commercial_business_role(uuid,text,uuid,boolean)','a5a66293243f7b8879fe81b5f067fc70e7a92277bed4530618934eb624d52e5c','d5bd8fcef744c38e8e87b2aa952817fc89cf23cffa5316ee98d3b1a2ac9cf5d1','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_verifier_rpc=X/gs_ops_wrapper_owner}'),
('gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)','7f868c8b9ee348cf1f02d7432a8b4a54b5044da0122529eb591eed908417c9d5','575c68bd8cbad4f485fb0de78d935a5f0f884189671f57bda807993bb15d4341','gs_ops_proof_owner','{gs_ops_proof_owner=X/gs_ops_proof_owner,gs_ops_applicant_rpc=X/gs_ops_proof_owner,gs_ops_verifier_rpc=X/gs_ops_proof_owner,gs_ops_activator_rpc=X/gs_ops_proof_owner}'),
('gramsetu_ops_runtime.bind_city_commercial_pending_role(uuid,uuid,boolean)','36e3a6e60dbcf25c64e9554b01487b8643fb0928667f89109cfd302ef33f2d28','7971898e719f79fe888505a375936fdf62c5e00b79241f2073d9c69d08e37fc3','gs_ops_wrapper_owner','{gs_ops_wrapper_owner=X/gs_ops_wrapper_owner,gs_ops_activator_rpc=X/gs_ops_wrapper_owner}'),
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
('marketplace.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)','6ba37a50ec451f24eb8d58beb110a722d5db94cb2619b3ceeab91d522ec5dfa9','a87f4ab1b80d6c75165453d3986e6d04e9045a248e1205f35e4ea7116073094d','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.activate_city_commercial_business_role(uuid,uuid,boolean)','cf0b7814283c7d52ede17631f9f08f8107325764df97e7671134007d2fc41031','be9f0eb68ab68e4e3a6418d14838c830d157e3742a8b0d8881510dce0d343608','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.activate_my_city_commercial_buyer(uuid,uuid,boolean)','703249790ac0f8f9b91638ffba63b0c97b8fcfa12a336fad515ae1c40cf26076','fc0fb4ce0f6e5caf8daf1413f0c64b11e76dc7848434b619ae22abc9b97e106e','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean)','57d7c9edf7c0dfd021270885b6b1a1307baeeb79f7b694c5553e1c61304b1de9','7b718363f1ab14b1895cb1e1575b1c3f089d70322dc050f9dad1b34be31e3c70','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean)','16fdced8b2e578c3c95db903cf2488b41c29000d3fc160371185980f834c6cc2','adb04df557ae4ec76c7fe255fcba87393f588d195f6600510c91f648e7a9c066','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.city_commercial_actor_activation_is_current(uuid)','7107a2968011e08af4f8413c6951c0df6f652011ec76e3c1cacff7c82772bb6a','a96177c68d6a1884c3c3b53d0e89dce0c5a97196e06bc36128d3e0a655438411','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_delivery_admission_is_current(uuid)','aa434095e09016ac9e43363556f87b5d4ae350dc7425f3c59aee8f2348411288','089e48e3a4d25c93decb59a18397f2b73a97491b58c1f16ca4ea01130991d84e','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_live_launch_metadata_current(uuid)','132586d7df64910cd485e9463b292be8c70c0cb59aded72aadae0e0b8c54252f','acda449a275a12dc38b0594a142ffb9a0077bdb340c90bf9c771bf2aff629b2e','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_live_launch_order_current(uuid)','dc9d714a767b1cac2622300adaf1e13f4200be0ad1d8b401202919f05b8c390f','c7c6ab32d616a9007776477b8d7da2a342f43c0d892dcf6bf145aa381860ed2f','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_live_launch_scope_current(uuid,boolean,integer,bigint)','7113367c9d2ac9a4034240cd2a8267b40d19fa485b0fe701642f46067b2ea236','53da6adedddc3449dcdbafc6e1662e0efb2aa07b1ac6defcece0f4e67e2bd3b0','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_scope_lot_source_current(uuid,uuid)','92be2cdd0afc5a6bcb2dce8504ea7420aa7eca988a1e769e5f9e1c1dd0e08e44','e626c4d94693bb95d8139d6f15dee1d7c8a2b3b7788c72b33bcfa554f7bd1259','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_scope_source_current(uuid)','37ce9bb624fcae4eef0bee05ae29f353575ccf6bd391dd8ae954ea4304e520cc','8bd1ed650d4a1b54247e717563b20845cc18b6b82944ea517dfd61bbf5361621','postgres','{postgres=X/postgres}'),
('marketplace.city_commercial_source_lineage_current(uuid,uuid,uuid)','6462422f1b51c1c9e1f39e8515396573bd4efe8ac55f8fa1b474641f22d6e997','d4b6b43c41a4433a36dcb7f3488130ca7fa48f30833930343c15a0a56f66714d','postgres','{postgres=X/postgres}'),
('marketplace.commercial_finance_review_current(uuid,uuid,timestamp with time zone)','bcd829ff1ec3f4a96fdbcd497004323a2fcb27a9979700bffb2eaf896bdd3fec','1da268494dda8928e84fc32b18727479702b30cab65ff562b0c0a2d7f495ba20','postgres','{postgres=X/postgres}'),
('marketplace.commercial_merchant_account_is_current(uuid,text,boolean)','c150e89b765b99ec82a81958b4593a70d1586e1323246e1b50655d867a184236','000cf7931dde9d033b51afc3f85e2438945ad57187e90e901c3c9067e93f12aa','postgres','{postgres=X/postgres}'),
('marketplace.commercial_merchant_scope_is_current(uuid,uuid,text,boolean)','5fdd9021484710b71d5512577d1ef17daee27b35c5368e15f33e14bb0cd87ed9','d194012b95f8c47d9cb59605c10d665991b1c888f5588cd5b1013c0d0114037f','postgres','{postgres=X/postgres}'),
('marketplace.commercial_payment_mode_matches_database(text)','00e1a6c4c38f60605ce88ff2a62511057a117ec2cdba668e959b918b85e0003b','770d03f67715d79e891851ab98cdcd6553d2434881bde0a1881b5ee82024df3c','postgres','{postgres=X/postgres}'),
('marketplace.current_auth_user_id()','d903b94f9023174d28190eefc657706400c26d01438987af8c4fe83f520f9e37','fa5bfd14f5f0c7b1ce10f1ff5c8bfb7b2dc447bc1626283caf9cd04266212a4b','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_live_actor_wrapper_owner=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.guard_city_commercial_delivery_pending()','ab7bb7c09da0d351ea976b63f0077da9c02b3c03f0d2dd7349af67965d9208ed','b200b79aa65390dc4d914032410e38b44a5dcbe7646db2b1193abaf964d1e7c5','postgres','{postgres=X/postgres}'),
('marketplace.has_platform_role(text)','6afe37898735bfb72c13a2ff1bfe3b142deb0d6705848afb829cd304fa164547','ef350b9daa87079e173e66a75e0dca262807382d71c39959ed85c8bdb4df194d','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.is_org_member(uuid)','307d37d0486e92663b7bf130ef6d43490e856f22e1a137561a28d76f8d1b8711','b16cba4df6185d582107024ad79b3194ced181d78186f5297e5716e6fef8ce00','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean)','a5a9c277dd2080870bb859ae277bf4ec8bb6737aa041c1854ed05f7687c013ff','d08813e583b57852fa500fbffb9c403c7e065db5fd2fc3c9c660aecca5c4760c','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.list_my_city_commercial_enrollment_review_work(integer)','18607f2df75496b4c63b34de2b174905883a569ea301a7f4a9ab71db1537b2c3','1355ee558f66858d67c6ad832ab65e258245748aa1589596345758f67a2e65b6','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.list_my_city_commercial_membership_documents()','68e5281475b30194e632387d1310cef78e732d57f20e934e2b2e451ed7b3f961','a54043ea68fbfd741f757eed3084a868b974ae31817b88d08b715190777cdf46','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.lock_city_commercial_actor_activation_current(uuid)','fdbcc9f9db66e595a3081dd5900f4c0806bc599d5b9e7095b34cba9be53cde65','8d7b7888e4141a22db303bea804eeb5417cb0769182ce7d6b555c9733c965339','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_delivery_admission_current(uuid)','aeef45b33c097e97ab3a3ef4d1744ede3dde3a5e1ac22c8287c3db3968b3902f','78b89d5686f0865b00667dd034460eacc5b248f7232b42784f5d7de2c15faf74','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_enrollment_review_assignment(uuid,uuid)','d2af79a5ae0960fd116d391107463d0e23f11dd82b6ecc6f9154857f4ac4ad94','a718e8f7be90e9f9d34eb7ba29bd45b4dcf1a0af780643223a0b7af0c6c79df9','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_public_entity(text)','2d4031ae696a6f7609a0b066122cb0df12b1a7082d86a6330df4df4b98a80cd6','209e840ff07b12b20e2fd833a62f8b4d3cd795e757a9ef36196f34662a373868','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_commercial_public_offer_disclosure(uuid)','acbc6201fc2093513fd08d293ab5868fc2cc7a859a6b3291b9a06442d0ce60a8','156914df86a136e71c9dfb8ebade74e8264251829f5591ad612e6831efe8b3ea','postgres','{postgres=X/postgres}'),
('marketplace.lock_city_public_disclosure_staff(uuid,uuid,uuid)','91ae88541c91ac2630359da115725792d8c50c333179795ea6e6aac43208e468','7037f9f5168ffc80ba57729440cc769b1c0b2fb875fc5a4cb884106195db5453','postgres','{postgres=X/postgres}'),
('marketplace.lock_commercial_merchant_scope_current(uuid,uuid,text,boolean)','2e1f2b1c37098c1562d5d0ea60797bb5f8b4f31891de29e051587c5f49f8dd81','e85a68ebfc70c55a52b6b1bb36dd793a0d61c1d3887d32022f7571f5e9a4bee6','postgres','{postgres=X/postgres}'),
('marketplace.read_city_commercial_enrollment_policy(text)','2b0656ea9c74e50e55f55f62cb4a30560d71ac6a651dcc9377815e4674a8a5cd','b7c364c2c1f52416f8b7d655621fd953b83ca07f327a5965b8aac5e16384cb26','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.read_city_commercial_launch_receipt_template(uuid,text)','408764511d2c79c1cddafab51fb17369a3de68af73069eeea632b4228a82e49e','9378d5139cb458e37e7d4f76efd1f50cbd7466e8d4b2dfb1f796d27fbaadd362','postgres','{postgres=X/postgres}'),
('marketplace.read_my_city_commercial_actor_activations()','40d22d35811e454f43509a194bbeca6b468233f541cf7635952193ea06b502cb','199bdd86f437689a82ec1693a363ca78c1682f11c88f52365ae3bee544266672','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.read_my_city_commercial_enrollments()','450c088f1a49b800e99dbea7c9414e21dbd685593eda36edd20c4df2f5622f5e','805f52bdeb101cbb294f2007381f0074dcefa7447be9349f58e672acb085a648','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.read_my_city_commercial_membership_document(uuid)','6e1505ad46185b8ed27f27b500122c00f9c276e708f308ea6569a2990466e409','88b40aad2929dd439f270a9f8fad577dfb1fc6f30ee906aa60d1b097c0f1499d','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.reject_city_commercial_history_rewrite()','8745b627cc43c3346e857a2e0ebb374d57a93f4ea2a7c0bbb4057076ef064c25','aec9b3bd5e3c4a1e7682953728e11d70f0cabebe59d20b0a29f4750c3cb26923','postgres','{postgres=X/postgres}'),
('marketplace.restrict_city_commercial_origin_supply_update()','1fb5873fdfb45326447d98126a973a7c93e8af98a549cdb9c881d075e1463944','1888c761bc369fca6a4335a7062154e610f08fb57e55ff02d3badb0890bfab6a','postgres','{postgres=X/postgres}'),
('marketplace.review_registration(uuid,text,text,uuid,jsonb)','154911adcfaff479b4610f9ec7f79fd91461618aec72a361de15dcd17986168e','cd4c5eee51a2b99b13fcde8d1416ee887c22eaf25df157da6730fa4a0bb42787','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.stop_city_commercial_catalogue_publication(uuid)','ccbf85019f34196a02486289158074ea653b6bf7f921e3f146cd2acc05fbba48','bcb459987e8de3e713ac228bdf60be8c06d37b754922f8084aa3b94a01fa3a4f','postgres','{postgres=X/postgres}'),
('marketplace.stop_city_commercial_catalogue_revocation()','5f1843b8bccd5c8ad30b2063053c18e85bf2bf139e024dc31a528f16384c57df','93ea36a701593dbd49bb176444f0784cf3bbc8201fc74a014c2f5ca4c31f6286','postgres','{postgres=X/postgres}'),
('marketplace.submit_city_commercial_enrollment(text,uuid,text,text,jsonb,jsonb,uuid,boolean)','c9589dfd7de731823f99c76400b7253069c3965554e15b90e2711859185af46e','d7db7140b161389e71fc6cea7a516216542f78a36844973e341301b8ec533e7c','postgres','{postgres=X/postgres,authenticated=X/postgres,gs_ops_wrapper_owner=X/postgres}'),
('marketplace.submit_registration(text,text,jsonb,jsonb,uuid)','f4164f20eb1edca9a531232da8c31a7981118c92bc88f680ce30ee0774216fe7','8d6e26b5258c41974aa3e6a02752c357a99aeea91fd210249f2442727c697199','postgres','{postgres=X/postgres,authenticated=X/postgres}'),
('marketplace.suspend_city_p0_test_variant_authority_loss()','c541de13746d258d011b54b5ca2b22fdfe4bf59504fa3ad38555c2ad584d7f3c','96d9d029b89f70fef3eddd6940369eec4ff8ab15fa759eb7f68828237680d9a7','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_commercial_pending_role()','ed1d3429254b32a078da9143e0899f8641f9a36c67ae1866d53630814b1dbac8','7184eefc37d41a68e05b64bd59a2a6f7af77e21ab8de36167166b6391f353aab','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_distributor()','a4e6df37543c8b7717b564c2a9a5208a4d3b6854c5b0c5251b45cca2ff03804f','fa76961e2766f686ba2f6461ed7e2953a087d7083a7d9072faccd88c15eb58dc','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_franchise()','9a1310b3a8a3a77d1a43ffc37138df5082c3135876df287846e3049a350e2969','80a4b820b0b6e10b690a40b7644e3c8ae68dcf73cb914763b839f0819a64c677','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_seller()','b3259895da5f973cdfbdf77a3a18a77d2a0f20832240aa37caf36b1bed2908ab','56161ccfbb2b7b592b75838ce725a89450ef41a58f5d2822defe8ac0a0b21a64','postgres','{postgres=X/postgres}'),
('marketplace.suspend_rejected_city_p0_test_seller_draft_site()','e2035e5e0375f7996bd46c516acc31b8c3d34e61b86d54ae84c85296b8985e45','f266b84a4412f59495edae29b9bf4ff2ba46995212c19a185ebcf3ff0bcd9a1b','postgres','{postgres=X/postgres}'),
('marketplace.suspend_stale_city_p0_test_variant()','7f063a91d3ac7e11d619785d6e71e8adfccd6cae2db39a765d4df4e4391fa7bd','9386b34979373018ab796156efd6584d059aaf886e0275e6a47aba6a4a600479','postgres','{postgres=X/postgres}')) x(sig,defsha,bodysha,owner_,acl_) LOOP
 IF to_regprocedure(r.sig) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(r.sig)),'UTF8')),'hex') IS DISTINCT FROM r.defsha OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.sig) AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=r.bodysha AND pg_get_userbyid(p.proowner)=r.owner_ AND p.proacl::text IS NOT DISTINCT FROM r.acl_) THEN RAISE EXCEPTION '0210 exact source/owner/ACL drift %',r.sig;END IF;
 END LOOP;
 FOR r IN SELECT * FROM (VALUES ('customer_profiles','customer_profiles_self_read','(user_id = marketplace.current_auth_user_id())',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('inventory_locations','inventory_locations_member_read','marketplace.is_org_member(organisation_id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('inventory_lots','inventory_lots_member_read','marketplace.is_org_member(organisation_id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('organisation_members','organisation_members_read','((user_id = marketplace.current_auth_user_id()) OR marketplace.is_org_member(organisation_id))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('organisations','organisations_member_read','marketplace.is_org_member(id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('partner_profiles','partner_profiles_member_read','marketplace.is_org_member(organisation_id)',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('platform_roles','platform_roles_self_read','(user_id = marketplace.current_auth_user_id())',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('producer_profiles','producer_profiles_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('producer_sites','producer_sites_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('product_skus','product_skus_member_read','((EXISTS ( SELECT 1
   FROM marketplace.seller_listings l
  WHERE ((l.product_sku_id = product_skus.id) AND marketplace.is_org_member(l.organisation_id)))) OR marketplace.has_platform_role(''MODERATOR''::text) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('registration_intakes','registration_intakes_insert_own',NULL,'((applicant_user_id = marketplace.current_auth_user_id()) AND (application_status = ''SUBMITTED''::text) AND ((organisation_id IS NULL) OR (EXISTS ( SELECT 1
   FROM marketplace.organisation_members member
  WHERE ((member.organisation_id = registration_intakes.organisation_id) AND (member.user_id = marketplace.current_auth_user_id()) AND (member.membership_status = ''ACTIVE''::text) AND (member.member_role = ANY (ARRAY[''OWNER''::text, ''ADMIN''::text])))))))','INSERT','PERMISSIVE','{authenticated}'),
('registration_intakes','registration_intakes_read_owner_or_reviewer','((applicant_user_id = marketplace.current_auth_user_id()) OR ((organisation_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM marketplace.organisation_members member
  WHERE ((member.organisation_id = registration_intakes.organisation_id) AND (member.user_id = marketplace.current_auth_user_id()) AND (member.membership_status = ''ACTIVE''::text) AND (member.member_role = ANY (ARRAY[''OWNER''::text, ''ADMIN''::text])))))) OR marketplace.has_platform_role(''OPERATIONS_ADMIN''::text) OR marketplace.has_platform_role(''VERIFIER''::text) OR marketplace.has_platform_role(''SUPER_ADMIN''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('registration_review_events','registration_review_events_operations_insert',NULL,'((actor_user_id = marketplace.current_auth_user_id()) AND (marketplace.has_platform_role(''OPERATIONS_ADMIN''::text) OR marketplace.has_platform_role(''VERIFIER''::text) OR marketplace.has_platform_role(''SUPER_ADMIN''::text)))','INSERT','PERMISSIVE','{authenticated}'),
('registration_review_events','registration_review_events_operations_read','(marketplace.has_platform_role(''OPERATIONS_ADMIN''::text) OR marketplace.has_platform_role(''VERIFIER''::text) OR marketplace.has_platform_role(''SUPER_ADMIN''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('seller_listings','seller_listings_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''MODERATOR''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('seller_profiles','seller_profiles_member_read','(marketplace.is_org_member(organisation_id) OR marketplace.has_platform_role(''VERIFIER''::text))',NULL,'SELECT','PERMISSIVE','{authenticated}'),
('service_areas','service_areas_member_read','(((organisation_id IS NOT NULL) AND marketplace.is_org_member(organisation_id)) OR ((partner_profile_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM marketplace.partner_profiles p
  WHERE ((p.id = service_areas.partner_profile_id) AND marketplace.is_org_member(p.organisation_id))))))',NULL,'SELECT','PERMISSIVE','{authenticated}'))x(tbl,pol,qual_,check_,cmd_,perm_,roles_) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_policies p WHERE p.schemaname='marketplace' AND (p.tablename,p.policyname)=(r.tbl,r.pol) AND p.qual IS NOT DISTINCT FROM r.qual_ AND p.with_check IS NOT DISTINCT FROM r.check_ AND p.cmd=r.cmd_ AND p.permissive=r.perm_ AND p.roles::text=r.roles_) THEN RAISE EXCEPTION '0210 exact policy drift %',r.pol;END IF;
 END LOOP;
END $pin$;
CREATE OR REPLACE FUNCTION marketplace.act_my_city_commercial_enrollment_review(p_assignment uuid, p_request_id uuid, p_action text, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id();a marketplace.city_commercial_enrollment_review_assignments;e marketplace.city_commercial_enrollments;
 i marketplace.registration_intakes;m marketplace.city_commercial_evidence_manifests;old marketplace.city_commercial_role_attestations;
BEGIN
 IF p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true OR p_action IS NULL OR p_action NOT IN('ATTEST','BIND_PENDING','ACTIVATE')
 THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_enrollment_review_assignments WHERE id=p_assignment;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=a.enrollment_id FOR UPDATE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_enrollment_review_assignment(p_assignment,actor) THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM marketplace.registration_intakes WHERE id=e.intake_id FOR UPDATE;
 SELECT * INTO m FROM marketplace.city_commercial_evidence_manifests WHERE id=a.evidence_manifest_id;
 IF p_action='ATTEST' THEN
  IF actor<>a.reviewer_id THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO old FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id;
  IF NOT FOUND THEN
   IF i.application_status='SUBMITTED' THEN PERFORM marketplace.review_registration(i.id,'STARTED_REVIEW','REVIEW_STARTED',gen_random_uuid(),'{}'::jsonb); END IF;
   IF i.application_status IN('SUBMITTED','UNDER_REVIEW') THEN PERFORM marketplace.review_registration(i.id,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',gen_random_uuid(),'{}'::jsonb); END IF;
  END IF;
  PERFORM marketplace.attest_city_commercial_business_role(e.id,m.manifest_sha256,p_request_id,true);
 ELSIF p_action='BIND_PENDING' THEN
  IF actor<>a.operations_id OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id AND verifier_id=a.reviewer_id AND private_evidence_manifest_sha256=m.manifest_sha256) THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
  PERFORM marketplace.bind_city_commercial_pending_role(e.id,p_request_id,true);
 ELSE
  IF actor<>a.operations_id OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id AND verifier_id=a.reviewer_id AND private_evidence_manifest_sha256=m.manifest_sha256)
  OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id AND approved_by=a.operations_id) THEN RAISE EXCEPTION 'city_enrollment_review_action_denied' USING ERRCODE='42501'; END IF;
  PERFORM marketplace.activate_city_commercial_business_role(e.id,p_request_id,true);
 END IF;
 RETURN jsonb_build_object('assignment_id',a.id,'enrollment_id',e.id,'action',p_action,'status',CASE p_action WHEN 'ATTEST' THEN 'ATTESTED' WHEN 'BIND_PENDING' THEN 'PENDING_ROLE' ELSE 'VERIFIED_CAPABILITY' END,'sale_ready',false);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.activate_city_commercial_business_role(p_enrollment_id uuid, p_request_id uuid, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); e marketplace.city_commercial_enrollments; b marketplace.city_commercial_pending_role_bindings;
 a marketplace.city_commercial_role_attestations; i marketplace.registration_intakes; site marketplace.city_commercial_activation_site_reviews;
 prior marketplace.city_commercial_actor_activations; proof uuid; manifest uuid; decision uuid; location uuid; producer_site uuid; partner uuid; activation uuid;
 kind text; producer_kind text; activities text[];
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL THEN RAISE EXCEPTION 'city_commercial_activation_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id AND role<>'BUYER' FOR UPDATE;
 IF NOT FOUND OR e.applicant_id=actor THEN RAISE EXCEPTION 'city_commercial_business_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND role=e.role AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'city_commercial_activation_conflict' USING ERRCODE='22023'; END IF;
  IF NOT marketplace.city_commercial_actor_activation_is_current(prior.id) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
  RETURN jsonb_build_object('activation_id',prior.id,'role',prior.role,'organisation_id',prior.organisation_id,'inventory_location_id',prior.inventory_location_id,'producer_site_id',prior.producer_site_id,'partner_profile_id',prior.partner_profile_id);
 END IF;
 SELECT id INTO proof FROM marketplace.city_commercial_identity_proofs WHERE enrollment_id=e.id AND verified_user_id=e.applicant_id
 AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() ORDER BY verified_at DESC,id LIMIT 1 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_verified_identity_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO b FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id AND requested_role=e.role FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_pending_binding_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id FOR SHARE;
 IF NOT FOUND OR a.verifier_id IN (actor,b.approved_by,e.applicant_id) THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=b.approved_by AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM marketplace.registration_intakes WHERE id=e.intake_id AND applicant_user_id=e.applicant_id
 AND organisation_id=b.organisation_id AND application_status='APPROVED_IN_PRINCIPLE' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO decision FROM marketplace.registration_review_events WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE'
 AND decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY created_at DESC,id DESC LIMIT 1;
 IF decision IS DISTINCT FROM a.review_event_id THEN RAISE EXCEPTION 'city_commercial_current_attestation_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO manifest FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id AND manifest_sha256=a.private_evidence_manifest_sha256
 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_private_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO site FROM marketplace.city_commercial_activation_site_reviews WHERE enrollment_id=e.id AND evidence_manifest_id=manifest
 AND verifier_id=a.verifier_id AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR (site.site_name,site.state,site.district,site.village,site.pincode) IS DISTINCT FROM
  (btrim(i.intake_payload#>>'{operating_site,site_name}'),i.intake_payload#>>'{operating_site,state}',
   btrim(i.intake_payload#>>'{operating_site,district}'),nullif(btrim(i.intake_payload#>>'{operating_site,village}'),''),i.intake_payload#>>'{operating_site,pincode}') THEN
  RAISE EXCEPTION 'city_commercial_exact_site_review_required' USING ERRCODE='55000'; END IF;
 SELECT organisation_type INTO kind FROM marketplace.organisations WHERE id=b.organisation_id AND organisation_status='UNDER_REVIEW' FOR UPDATE;
 IF NOT FOUND OR (e.role='SELLER' AND kind<>'SELLER') OR (e.role='FRANCHISE' AND kind<>'FRANCHISE_OPERATOR')
 OR (e.role='DISTRIBUTOR' AND kind<>'LOCAL_PARTNER') OR (e.role='PRODUCER' AND kind NOT IN('PRODUCER','SHG','FPO','MANUFACTURER')) THEN
  RAISE EXCEPTION 'city_commercial_pending_org_mismatch' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=b.organisation_id AND user_id=e.applicant_id AND membership_status='INVITED'
 AND member_role=CASE WHEN e.role IN('FRANCHISE','DISTRIBUTOR') THEN 'PARTNER_OPERATOR' ELSE 'OWNER' END FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_pending_member_mismatch' USING ERRCODE='55000'; END IF;
 -- Fail closed rather than inheriting any previous seeded or unrelated role.
 IF EXISTS(SELECT 1 FROM marketplace.seller_profiles WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.producer_profiles WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.partner_profiles WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.producer_sites WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.inventory_locations WHERE organisation_id=b.organisation_id)
 OR EXISTS(SELECT 1 FROM marketplace.service_areas WHERE organisation_id=b.organisation_id) THEN
  RAISE EXCEPTION 'city_commercial_pending_org_already_operational' USING ERRCODE='55000'; END IF;
 IF e.role='PRODUCER' THEN
  producer_kind:=i.intake_payload#>>'{profile,producer_type}';
  IF producer_kind IS NULL OR producer_kind NOT IN ('FARMER','SHG','FPO','ARTISAN','WEAVER','FOOD_MAKER','VILLAGE_MANUFACTURER','HOME_ENTERPRISE','OTHER')
    OR site.village IS NULL OR jsonb_typeof(i.intake_payload#>'{profile,activity_types}') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'city_commercial_producer_site_evidence_required' USING ERRCODE='55000'; END IF;
  SELECT array_agg(v) INTO activities FROM jsonb_array_elements_text(i.intake_payload#>'{profile,activity_types}') v;
  IF coalesce(cardinality(activities),0)=0 OR EXISTS(SELECT 1 FROM unnest(activities) v WHERE v NOT IN ('GROWN','HARVESTED','MADE','PROCESSED','PACKED','ASSEMBLED')) THEN
   RAISE EXCEPTION 'city_commercial_producer_site_evidence_required' USING ERRCODE='55000'; END IF;
  INSERT INTO marketplace.producer_profiles(organisation_id,producer_type,verification_status) VALUES(b.organisation_id,producer_kind,'VERIFIED');
  INSERT INTO marketplace.producer_sites(organisation_id,site_name,village,district,state,pincode,activity_types,site_status)
  VALUES(b.organisation_id,site.site_name,site.village,site.district,site.state,site.pincode,activities,'VERIFIED') RETURNING id INTO producer_site;
 ELSIF e.role='SELLER' THEN
  INSERT INTO marketplace.seller_profiles(organisation_id,verification_status,verified_at) VALUES(b.organisation_id,'VERIFIED',clock_timestamp());
 ELSIF e.role='FRANCHISE' THEN
  INSERT INTO marketplace.partner_profiles(organisation_id,partner_type,capability_status) VALUES(b.organisation_id,'LOCAL_STORE','ACTIVE') RETURNING id INTO partner;
 END IF;
 INSERT INTO marketplace.inventory_locations(organisation_id,location_name,village,district,pincode,location_status)
 VALUES(b.organisation_id,site.site_name,site.village,site.district,site.pincode,'ACTIVE') RETURNING id INTO location;
 UPDATE marketplace.organisations SET organisation_status='VERIFIED',updated_at=clock_timestamp() WHERE id=b.organisation_id;
 UPDATE marketplace.organisation_members SET membership_status='ACTIVE' WHERE organisation_id=b.organisation_id AND user_id=e.applicant_id AND membership_status='INVITED';
 INSERT INTO marketplace.city_commercial_actor_activations(enrollment_id,role,actor_user_id,identity_proof_id,site_review_id,organisation_id,inventory_location_id,producer_site_id,partner_profile_id,approved_by,request_id)
 VALUES(e.id,e.role,e.applicant_id,proof,site.id,b.organisation_id,location,producer_site,partner,actor,p_request_id) RETURNING id INTO activation;
 IF NOT marketplace.city_commercial_actor_activation_is_current(activation) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,b.organisation_id,'CITY_COMMERCIAL_ACTOR_CAPABILITY_VERIFIED','city_commercial_enrollment',e.id,p_request_id::text,
 jsonb_build_object('role',e.role,'activation_id',activation,'no_stock_or_payment',true));
 RETURN jsonb_build_object('activation_id',activation,'role',e.role,'organisation_id',b.organisation_id,'inventory_location_id',location,'producer_site_id',producer_site,'partner_profile_id',partner);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.activate_my_city_commercial_buyer(p_enrollment_id uuid, p_request_id uuid, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); e marketplace.city_commercial_enrollments; prior marketplace.city_commercial_actor_activations; proof uuid; customer uuid; activation uuid;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'city_commercial_auth_required' USING ERRCODE='28000'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL THEN RAISE EXCEPTION 'city_commercial_activation_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id AND role='BUYER' AND applicant_id=actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_buyer_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND role='BUYER' AND enabled
 AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF prior.approved_by<>actor OR prior.request_id<>p_request_id THEN RAISE EXCEPTION 'city_commercial_activation_conflict' USING ERRCODE='22023'; END IF;
  IF NOT marketplace.city_commercial_actor_activation_is_current(prior.id) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
  RETURN prior.customer_profile_id;
 END IF;
 SELECT id INTO proof FROM marketplace.city_commercial_identity_proofs WHERE enrollment_id=e.id AND verified_user_id=actor
 AND revoked_at IS NULL AND verified_at<=clock_timestamp() AND expires_at>clock_timestamp()
 ORDER BY verified_at DESC,id LIMIT 1 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_verified_identity_required' USING ERRCODE='55000'; END IF;
 PERFORM 1 FROM neon_auth."user" WHERE id=actor FOR UPDATE;
 -- Existing legitimate customer profile may be reused, but never confers
 -- commercial eligibility without this exact activation.
 INSERT INTO marketplace.customer_profiles(user_id) VALUES(actor) ON CONFLICT(user_id) DO NOTHING;
 SELECT id INTO STRICT customer FROM marketplace.customer_profiles WHERE user_id=actor;
 INSERT INTO marketplace.city_commercial_actor_activations(enrollment_id,role,actor_user_id,identity_proof_id,customer_profile_id,approved_by,request_id)
 VALUES(e.id,'BUYER',actor,proof,customer,actor,p_request_id) RETURNING id INTO activation;
 IF NOT marketplace.city_commercial_actor_activation_is_current(activation) THEN RAISE EXCEPTION 'city_commercial_activation_not_current' USING ERRCODE='55000'; END IF;
 RETURN customer;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.attest_city_commercial_business_role(p_enrollment_id uuid, p_manifest_sha256 text, p_request_id uuid, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id();e marketplace.city_commercial_enrollments; i marketplace.registration_intakes;
 prior marketplace.city_commercial_role_attestations; decision uuid;reviewer uuid;
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('VERIFIER') THEN RAISE EXCEPTION 'city_commercial_verifier_required' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL OR p_manifest_sha256 IS NULL OR p_manifest_sha256 !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'city_commercial_evidence_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id FOR UPDATE;
 IF NOT FOUND OR e.applicant_id=actor OR e.role='BUYER' THEN RAISE EXCEPTION 'city_commercial_business_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_verifier_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT i FROM marketplace.registration_intakes WHERE id=e.intake_id FOR SHARE;
 IF i.applicant_user_id<>e.applicant_id OR i.application_status<>'APPROVED_IN_PRINCIPLE' THEN
  RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT id,actor_user_id INTO decision,reviewer FROM marketplace.registration_review_events
 WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE' AND decision_code='PRELIMINARY_REVIEW_PASSED'
 ORDER BY created_at DESC,id DESC LIMIT 1;
 IF decision IS NULL OR reviewer<>actor THEN RAISE EXCEPTION 'city_commercial_exact_review_actor_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id AND manifest_sha256=p_manifest_sha256
 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_private_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF (prior.verifier_id,prior.review_event_id,prior.private_evidence_manifest_sha256,prior.request_id) IS DISTINCT FROM (actor,decision,p_manifest_sha256,p_request_id) THEN
   RAISE EXCEPTION 'city_commercial_attestation_conflict' USING ERRCODE='22023'; END IF;
  RETURN e.id;
 END IF;
 IF i.organisation_id IS NOT NULL THEN RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_role_attestations(enrollment_id,verifier_id,review_event_id,private_evidence_manifest_sha256,request_id)
 VALUES(e.id,actor,decision,p_manifest_sha256,p_request_id);
 RETURN e.id;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.bind_city_commercial_pending_role(p_enrollment_id uuid, p_request_id uuid, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); e marketplace.city_commercial_enrollments; i marketplace.registration_intakes;
 a marketplace.city_commercial_role_attestations; prior marketplace.city_commercial_pending_role_bindings;
 decision uuid; org uuid; kind text;
BEGIN
 IF actor IS NULL OR NOT marketplace.has_platform_role('OPERATIONS_ADMIN') THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_request_id IS NULL THEN RAISE EXCEPTION 'city_commercial_binding_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM marketplace.city_commercial_enrollments WHERE id=p_enrollment_id FOR UPDATE;
 IF NOT FOUND OR e.applicant_id=actor OR e.role='BUYER' THEN RAISE EXCEPTION 'city_commercial_business_enrollment_unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=actor AND platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_operations_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_enrollment_policies WHERE id=e.policy_id AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT i FROM marketplace.registration_intakes WHERE id=e.intake_id FOR UPDATE;
 IF i.applicant_user_id<>e.applicant_id OR i.application_status<>'APPROVED_IN_PRINCIPLE' THEN RAISE EXCEPTION 'city_commercial_current_intake_review_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO a FROM marketplace.city_commercial_role_attestations WHERE enrollment_id=e.id;
 IF NOT FOUND OR a.verifier_id IN (actor,e.applicant_id) THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.platform_roles WHERE user_id=a.verifier_id AND platform_role='VERIFIER' AND revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_independent_attestation_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.city_commercial_evidence_manifests WHERE enrollment_id=e.id AND manifest_sha256=a.private_evidence_manifest_sha256
 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_current_private_evidence_required' USING ERRCODE='55000'; END IF;
 SELECT id INTO decision FROM marketplace.registration_review_events WHERE registration_intake_id=i.id AND event_type='APPROVED_IN_PRINCIPLE'
 AND decision_code='PRELIMINARY_REVIEW_PASSED' ORDER BY created_at DESC,id DESC LIMIT 1;
 IF decision IS DISTINCT FROM a.review_event_id THEN RAISE EXCEPTION 'city_commercial_current_attestation_required' USING ERRCODE='55000'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_pending_role_bindings WHERE enrollment_id=e.id;
 IF FOUND THEN
  IF (prior.approved_by,prior.request_id,prior.requested_role,prior.organisation_id) IS DISTINCT FROM (actor,p_request_id,e.role,i.organisation_id) THEN
   RAISE EXCEPTION 'city_commercial_binding_conflict' USING ERRCODE='22023'; END IF;
  RETURN prior.organisation_id;
 END IF;
 IF i.organisation_id IS NOT NULL THEN RAISE EXCEPTION 'city_commercial_binding_conflict' USING ERRCODE='22023'; END IF;
 kind:=CASE e.role WHEN 'DISTRIBUTOR' THEN 'LOCAL_PARTNER' WHEN 'FRANCHISE' THEN 'FRANCHISE_OPERATOR'
 WHEN 'SELLER' THEN 'SELLER' ELSE i.intake_payload#>>'{organisation,organisation_type}' END;
 INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by)
 VALUES(kind,btrim(i.intake_payload#>>'{organisation,public_name}'),'UNDER_REVIEW',e.applicant_id) RETURNING id INTO org;
 INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
 VALUES(org,e.applicant_id,CASE WHEN e.role IN ('DISTRIBUTOR','FRANCHISE') THEN 'PARTNER_OPERATOR' ELSE 'OWNER' END,'INVITED');
 INSERT INTO marketplace.city_commercial_pending_role_bindings(enrollment_id,organisation_id,requested_role,approved_by,request_id)
 VALUES(e.id,org,e.role,actor,p_request_id);
 UPDATE marketplace.registration_intakes SET organisation_id=org,updated_at=clock_timestamp() WHERE id=i.id;
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,org,'CITY_COMMERCIAL_ROLE_PENDING','city_commercial_enrollment',e.id,p_request_id::text,
 jsonb_build_object('role',e.role,'commercial_activation',false,'review_event_id',decision));
 RETURN org;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.current_auth_user_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'marketplace', 'auth', 'pg_temp'
AS $function$
 SELECT CASE WHEN session_user IN ('gs_live_customer_rpc','gs_live_seller_rpc') THEN gramsetu_actor_private.verify_bound() WHEN session_user IN ('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc') THEN gramsetu_ops_private.verify_bound() ELSE auth.uid() END
$function$;
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_enrollment_review_work(p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id();row record;out jsonb:='[]'::jsonb;
BEGIN
 IF actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'city_enrollment_review_work_denied' USING ERRCODE='42501'; END IF;
 FOR row IN SELECT a.id assignment_id,e.id enrollment_id,e.role,i.application_status,i.intake_payload#>>'{organisation,public_name}' organisation_display_name,
 i.intake_payload#>>'{operating_site,district}' district,i.intake_payload#>>'{operating_site,pincode}' pincode,
 a.reviewer_id=actor is_reviewer,a.operations_id=actor is_operations,
 coalesce(att.verifier_id=a.reviewer_id AND att.private_evidence_manifest_sha256=m.manifest_sha256,false) attested,
 b.enrollment_id IS NOT NULL pending_bound,
 coalesce(act.id IS NOT NULL AND marketplace.city_commercial_actor_activation_is_current(act.id),false) capability_current,
 act.id IS NOT NULL activation_recorded,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_identity_proofs p WHERE p.enrollment_id=e.id AND p.verified_user_id=e.applicant_id AND p.revoked_at IS NULL AND p.verified_at<=clock_timestamp() AND p.expires_at>clock_timestamp()) identity_ready,
 EXISTS(SELECT 1 FROM marketplace.city_commercial_activation_site_reviews s WHERE s.enrollment_id=e.id AND s.evidence_manifest_id=m.id AND s.verifier_id=a.reviewer_id AND s.revoked_at IS NULL AND s.verified_at<=clock_timestamp() AND s.expires_at>clock_timestamp()
 AND (s.site_name,s.state,s.district,s.village,s.pincode) IS NOT DISTINCT FROM (btrim(i.intake_payload#>>'{operating_site,site_name}'),i.intake_payload#>>'{operating_site,state}',btrim(i.intake_payload#>>'{operating_site,district}'),nullif(btrim(i.intake_payload#>>'{operating_site,village}'),''),i.intake_payload#>>'{operating_site,pincode}')) site_ready
 FROM marketplace.city_commercial_enrollment_review_assignments a JOIN marketplace.city_commercial_enrollments e ON e.id=a.enrollment_id
 JOIN marketplace.registration_intakes i ON i.id=e.intake_id JOIN marketplace.city_commercial_evidence_manifests m ON m.id=a.evidence_manifest_id
 LEFT JOIN marketplace.city_commercial_role_attestations att ON att.enrollment_id=e.id
 LEFT JOIN marketplace.city_commercial_pending_role_bindings b ON b.enrollment_id=e.id
 LEFT JOIN marketplace.city_commercial_actor_activations act ON act.enrollment_id=e.id
 WHERE actor IN(a.reviewer_id,a.operations_id) AND a.revoked_at IS NULL ORDER BY a.assigned_at DESC,a.id LIMIT p_limit
 LOOP
  IF marketplace.lock_city_commercial_enrollment_review_assignment(row.assignment_id,actor) THEN
   out:=out||jsonb_build_array(to_jsonb(row)||jsonb_build_object('can_attest',row.is_reviewer AND NOT row.attested AND row.application_status IN('SUBMITTED','UNDER_REVIEW','APPROVED_IN_PRINCIPLE'),
   'can_bind',row.is_operations AND row.attested AND NOT row.pending_bound AND row.application_status='APPROVED_IN_PRINCIPLE',
   'can_activate',row.is_operations AND row.attested AND row.pending_bound AND NOT row.activation_recorded AND row.identity_ready AND row.site_ready AND row.application_status='APPROVED_IN_PRINCIPLE'));
  END IF;
 END LOOP;
 RETURN out;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_actor_activations()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
 SELECT coalesce(jsonb_agg(jsonb_build_object('activation_id',a.id,'enrollment_id',a.enrollment_id,'role',a.role,
  'customer_profile_id',a.customer_profile_id,'organisation_id',a.organisation_id,'inventory_location_id',a.inventory_location_id,
  'producer_site_id',a.producer_site_id,'partner_profile_id',a.partner_profile_id,'capability_current',marketplace.city_commercial_actor_activation_is_current(a.id))
  ORDER BY a.activated_at,a.id),'[]'::jsonb) FROM marketplace.city_commercial_actor_activations a WHERE a.actor_user_id=marketplace.current_auth_user_id()
$function$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_enrollments()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
 SELECT coalesce(jsonb_agg(jsonb_build_object('enrollment_id',e.id,'role',e.role,'policy_id',e.policy_id,'intake_id',e.intake_id,
 'accepted_at',e.accepted_at,'policy_current',p.enabled AND p.revoked_at IS NULL AND p.effective_at<=statement_timestamp(),
 'intake_status',i.application_status,'review_attested',a.enrollment_id IS NOT NULL,
 'private_evidence_current',coalesce(manifest.revoked_at IS NULL AND manifest.expires_at>statement_timestamp() AND manifest.id IS NOT NULL,false),'organisation_id',b.organisation_id,
 'organisation_status',o.organisation_status,'membership_status',m.membership_status,'commercial_activation',false)
 ORDER BY e.accepted_at,e.id),'[]'::jsonb)
 FROM marketplace.city_commercial_enrollments e JOIN marketplace.city_commercial_enrollment_policies p ON p.id=e.policy_id
 LEFT JOIN marketplace.registration_intakes i ON i.id=e.intake_id
 LEFT JOIN marketplace.city_commercial_role_attestations a ON a.enrollment_id=e.id
 LEFT JOIN marketplace.city_commercial_evidence_manifests manifest ON manifest.enrollment_id=e.id AND manifest.manifest_sha256=a.private_evidence_manifest_sha256
 LEFT JOIN marketplace.city_commercial_pending_role_bindings b ON b.enrollment_id=e.id
 LEFT JOIN marketplace.organisations o ON o.id=b.organisation_id
 LEFT JOIN marketplace.organisation_members m ON m.organisation_id=b.organisation_id AND m.user_id=e.applicant_id
 WHERE e.applicant_id=marketplace.current_auth_user_id()
$function$;
CREATE OR REPLACE FUNCTION marketplace.review_registration(p_registration_intake_id uuid, p_event_type text, p_decision_code text, p_idempotency_key uuid, p_event_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'marketplace', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_actor_user_id uuid := marketplace.current_auth_user_id();
  v_intake marketplace.registration_intakes%ROWTYPE;
  v_existing marketplace.registration_review_events%ROWTYPE;
  v_event_id uuid;
  v_next_status text;
  v_allowed_categories text[] := ARRAY[
    'IDENTITY_AUTHORITY','ORIGIN_ACTIVITY','PRODUCT_SPECIFICATION',
    'COMPLIANCE','MEDIA_RIGHTS','CAPACITY','OTHER'
  ]::text[];
BEGIN
  IF v_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF NOT (
    marketplace.has_platform_role('VERIFIER')
    OR marketplace.has_platform_role('OPERATIONS_ADMIN')
    OR marketplace.has_platform_role('SUPER_ADMIN')
  ) THEN
    RAISE EXCEPTION 'REVIEWER_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF p_registration_intake_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'INTAKE_AND_IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF p_event_type IS NULL OR p_event_type NOT IN (
    'STARTED_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE','REJECTED','NOTE_ADDED'
  ) THEN
    RAISE EXCEPTION 'UNSUPPORTED_REVIEW_EVENT' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_event_payload) IS DISTINCT FROM 'object'
     OR octet_length(p_event_payload::text) > 8192 THEN
    RAISE EXCEPTION 'INVALID_REVIEW_EVENT_PAYLOAD' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_event_payload) AS item(key)
    WHERE key <> ALL (ARRAY['requested_evidence_categories','review_checklist_version']::text[])
  ) THEN
    RAISE EXCEPTION 'UNSUPPORTED_REVIEW_EVENT_FIELD' USING ERRCODE = '22023';
  END IF;

  IF p_event_payload ? 'review_checklist_version'
     AND length(coalesce(p_event_payload->>'review_checklist_version','')) > 100 THEN
    RAISE EXCEPTION 'REVIEW_CHECKLIST_VERSION_TOO_LONG' USING ERRCODE = '22023';
  END IF;

  IF p_event_payload ? 'requested_evidence_categories' THEN
    IF jsonb_typeof(p_event_payload->'requested_evidence_categories') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'REQUESTED_EVIDENCE_CATEGORIES_MUST_BE_ARRAY' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(p_event_payload->'requested_evidence_categories') AS item(value)
      WHERE NOT (item.value = ANY(v_allowed_categories))
    ) THEN
      RAISE EXCEPTION 'UNSUPPORTED_EVIDENCE_CATEGORY' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_event_type = 'NEEDS_INFORMATION' THEN
    IF COALESCE(p_decision_code,'') NOT IN (
      'IDENTITY_AUTHORITY_REQUIRED','ORIGIN_EVIDENCE_REQUIRED',
      'PRODUCT_SPECIFICATION_REQUIRED','COMPLIANCE_REVIEW_REQUIRED',
      'MEDIA_RIGHTS_REQUIRED','CAPACITY_EVIDENCE_REQUIRED','OTHER'
    ) OR jsonb_typeof(p_event_payload->'requested_evidence_categories') IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_event_payload->'requested_evidence_categories') < 1 THEN
      RAISE EXCEPTION 'INFORMATION_REQUEST_REQUIRES_CODE_AND_CATEGORIES' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'STARTED_REVIEW' THEN
    IF p_decision_code IS DISTINCT FROM 'REVIEW_STARTED'
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_START_REVIEW_DECISION' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'APPROVED_IN_PRINCIPLE' THEN
    IF p_decision_code IS DISTINCT FROM 'PRELIMINARY_REVIEW_PASSED'
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_PRELIMINARY_APPROVAL_DECISION' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'REJECTED' THEN
    IF COALESCE(p_decision_code,'') NOT IN ('NOT_ELIGIBLE','DUPLICATE_APPLICATION','OUT_OF_SCOPE','OTHER')
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_REJECTION_DECISION' USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_type = 'NOTE_ADDED' THEN
    IF COALESCE(p_decision_code,'') NOT IN ('FOLLOW_UP_RECORDED','EVIDENCE_REFERENCED','CHECKLIST_UPDATED','OTHER')
       OR p_event_payload ? 'requested_evidence_categories' THEN
      RAISE EXCEPTION 'INVALID_REVIEW_NOTE_CODE' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO v_intake
  FROM marketplace.registration_intakes AS i
  WHERE i.id = p_registration_intake_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REGISTRATION_INTAKE_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- Idempotent retry: a reviewer action can be safely resent after a timeout.
  SELECT * INTO v_existing
  FROM marketplace.registration_review_events AS e
  WHERE e.actor_user_id = v_actor_user_id
    AND e.review_idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.registration_intake_id IS DISTINCT FROM p_registration_intake_id
       OR v_existing.event_type IS DISTINCT FROM p_event_type
       OR v_existing.decision_code IS DISTINCT FROM p_decision_code
       OR v_existing.event_payload IS DISTINCT FROM p_event_payload THEN
      RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object(
      'intake_id', p_registration_intake_id,
      'review_event_id', v_existing.id,
      'application_status', v_intake.application_status,
      'replayed', true,
      'organisation_created', false,
      'profile_created', false,
      'listing_created', false,
      'seller_verified', false
    );
  END IF;

  v_next_status := v_intake.application_status;

  IF p_event_type = 'STARTED_REVIEW' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','NEEDS_INFORMATION') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'UNDER_REVIEW';

  ELSIF p_event_type = 'NEEDS_INFORMATION' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'NEEDS_INFORMATION';

  ELSIF p_event_type = 'APPROVED_IN_PRINCIPLE' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'APPROVED_IN_PRINCIPLE';

  ELSIF p_event_type = 'REJECTED' THEN
    IF v_intake.application_status NOT IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION','APPROVED_IN_PRINCIPLE') THEN
      RAISE EXCEPTION 'INVALID_REVIEW_STATUS_TRANSITION' USING ERRCODE = '22023';
    END IF;
    v_next_status := 'REJECTED';

  ELSIF p_event_type = 'NOTE_ADDED' THEN
    v_next_status := v_intake.application_status;
  END IF;

  INSERT INTO marketplace.registration_review_events (
    registration_intake_id, actor_user_id, event_type, decision_code,
    reviewer_note, event_payload, review_idempotency_key
  )
  VALUES (
    p_registration_intake_id, v_actor_user_id, p_event_type, p_decision_code,
    NULL, p_event_payload, p_idempotency_key
  )
  RETURNING id INTO v_event_id;

  IF v_next_status IS DISTINCT FROM v_intake.application_status THEN
    UPDATE marketplace.registration_intakes
    SET application_status = v_next_status, updated_at = now()
    WHERE id = p_registration_intake_id;
  END IF;

  INSERT INTO marketplace.audit_events (
    actor_user_id, action, target_type, target_id, event_metadata
  )
  VALUES (
    v_actor_user_id,
    'REGISTRATION_REVIEW_ACTION',
    'registration_intake',
    p_registration_intake_id,
    jsonb_build_object(
      'event_type', p_event_type,
      'decision_code', p_decision_code,
      'previous_status', v_intake.application_status,
      'new_status', v_next_status,
      'review_event_id', v_event_id
    )
  );

  RETURN jsonb_build_object(
    'intake_id', p_registration_intake_id,
    'review_event_id', v_event_id,
    'application_status', v_next_status,
    'replayed', false,
    'organisation_created', false,
    'profile_created', false,
    'listing_created', false,
    'seller_verified', false
  );

EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_existing
    FROM marketplace.registration_review_events AS e
    WHERE e.actor_user_id = v_actor_user_id
      AND e.review_idempotency_key = p_idempotency_key;
    IF FOUND
       AND v_existing.registration_intake_id = p_registration_intake_id
       AND v_existing.event_type = p_event_type
       AND v_existing.decision_code IS NOT DISTINCT FROM p_decision_code
       AND v_existing.event_payload IS NOT DISTINCT FROM p_event_payload THEN
      SELECT i.application_status INTO v_next_status
      FROM marketplace.registration_intakes AS i
      WHERE i.id = p_registration_intake_id;
      RETURN jsonb_build_object(
        'intake_id', p_registration_intake_id,
        'review_event_id', v_existing.id,
        'application_status', v_next_status,
        'replayed', true,
        'organisation_created', false,
        'profile_created', false,
        'listing_created', false,
        'seller_verified', false
      );
    END IF;
    RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_KEY_CONFLICT' USING ERRCODE = '22023';
END;
$function$;
CREATE OR REPLACE FUNCTION marketplace.submit_city_commercial_enrollment(p_role text, p_policy_id uuid, p_terms_sha256 text, p_privacy_sha256 text, p_payload jsonb, p_consent jsonb, p_request_id uuid, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); policy marketplace.city_commercial_enrollment_policies;
 prior marketplace.city_commercial_enrollments; intake uuid; enrollment uuid; app_type text;
 digest text; item record; organisation_type text;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'city_commercial_auth_required' USING ERRCODE='28000'; END IF;
 IF p_role IS NULL OR p_role NOT IN ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR') OR p_request_id IS NULL
 OR p_confirmed IS DISTINCT FROM true OR p_policy_id IS NULL THEN RAISE EXCEPTION 'city_commercial_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO policy FROM marketplace.city_commercial_enrollment_policies WHERE id=p_policy_id AND role=p_role
 AND enabled AND revoked_at IS NULL AND effective_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'city_commercial_enrollment_closed' USING ERRCODE='55000'; END IF;
 IF (p_terms_sha256,p_privacy_sha256) IS DISTINCT FROM (policy.terms_sha256,policy.privacy_sha256)
 OR p_consent IS NULL OR jsonb_typeof(p_consent) IS DISTINCT FROM 'object'
 OR p_consent IS DISTINCT FROM jsonb_build_object('privacy_notice_version',policy.privacy_version,'application_processing',true,
  'accuracy_declaration',true,'approval_boundary_acknowledged',true) THEN
 RAISE EXCEPTION 'city_commercial_terms_or_consent_mismatch' USING ERRCODE='42501'; END IF;
 digest:=encode(sha256(convert_to(jsonb_build_object('payload',p_payload,'consent',p_consent)::text,'UTF8')),'hex');
 PERFORM 1 FROM neon_auth."user" WHERE id=actor FOR UPDATE;
 SELECT * INTO prior FROM marketplace.city_commercial_enrollments WHERE applicant_id=actor AND request_id=p_request_id;
 IF FOUND THEN
  IF (prior.role,prior.policy_id,prior.payload_sha256) IS DISTINCT FROM (p_role,p_policy_id,digest) THEN
   RAISE EXCEPTION 'city_commercial_enrollment_conflicting_replay' USING ERRCODE='22023';
  END IF;
  RETURN prior.id;
 END IF;
 IF EXISTS(SELECT 1 FROM marketplace.registration_intakes WHERE applicant_user_id=actor AND idempotency_key=p_request_id) THEN
  RAISE EXCEPTION 'city_commercial_prior_intake_not_eligible' USING ERRCODE='22023';
 END IF;
 IF p_role='BUYER' THEN
  IF p_payload IS NOT NULL THEN RAISE EXCEPTION 'city_commercial_buyer_payload_not_required' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_commercial_enrollments WHERE applicant_id=actor AND role='BUYER' AND policy_id=p_policy_id) THEN
   RAISE EXCEPTION 'city_commercial_buyer_already_enrolled' USING ERRCODE='22023'; END IF;
 ELSE
  -- Existing intake RPC accepts only this exact approved notice version; if
  -- owner approves a revised notice, this schema contract must be revised first.
  IF policy.privacy_version<>'GRAMSETU-REGISTRATION-PRIVACY-1.0' THEN
   RAISE EXCEPTION 'city_commercial_registration_notice_version_unavailable' USING ERRCODE='55000'; END IF;
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>32768 THEN
   RAISE EXCEPTION 'city_commercial_application_payload_invalid' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(p_payload->'consent')='object' THEN p_payload->'consent' ELSE '{}'::jsonb END) v
    WHERE v.key IN ('contact_followup_optional','public_profile_optional') AND v.value IS DISTINCT FROM 'false'::jsonb)
  OR EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(p_payload->'evidence')='object' THEN p_payload->'evidence' ELSE '{}'::jsonb END) v
    WHERE v.key IN ('pending_notes','compliance_questions') AND v.value IS DISTINCT FROM 'null'::jsonb) THEN
   RAISE EXCEPTION 'city_commercial_separate_optional_consent_or_private_evidence_required' USING ERRCODE='42501';
  END IF;
  -- Reject arbitrary nested objects or raw document-like structured data in
  -- allowed intake groups. Separate private evidence service stores documents;
  -- this endpoint accepts only bounded scalar/flat string-list form values.
  FOR item IN SELECT g.key AS group_name,v.key,v.value FROM jsonb_each(p_payload) g
   CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(g.value)='object' THEN g.value ELSE '{}'::jsonb END) v
  LOOP
   IF jsonb_typeof(item.value) NOT IN ('string','number','boolean','null','array')
     OR (CASE WHEN jsonb_typeof(item.value)='array' THEN
      (jsonb_array_length(item.value)>80 OR EXISTS(SELECT 1 FROM jsonb_array_elements(item.value) x WHERE jsonb_typeof(x)<>'string' OR length(x#>>'{}')>200)) ELSE false END)
     OR (jsonb_typeof(item.value)='string' AND length(item.value#>>'{}')>1000) THEN
    RAISE EXCEPTION 'city_commercial_structured_evidence_not_allowed' USING ERRCODE='22023';
   END IF;
  END LOOP;
  app_type:=CASE p_role WHEN 'DISTRIBUTOR' THEN 'PARTNER' ELSE p_role END;
  organisation_type:=p_payload#>>'{organisation,organisation_type}';
  IF p_payload->>'application_type' IS DISTINCT FROM app_type
  OR EXISTS(SELECT 1 FROM jsonb_each(p_payload) v WHERE v.key NOT IN ('organisation','applicant','operating_site','profile','evidence','consent') AND jsonb_typeof(v.value) NOT IN ('string','null'))
  OR jsonb_typeof(p_payload#>'{organisation,organisation_type}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{organisation,public_name}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{applicant,representative_name}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,district}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,pincode}') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_payload#>'{operating_site,state}') IS DISTINCT FROM 'string'
  OR (p_role='PRODUCER' AND (organisation_type IS NULL OR organisation_type NOT IN ('PRODUCER','SHG','FPO','MANUFACTURER')))
  OR (p_role='SELLER' AND (organisation_type IS NULL OR organisation_type NOT IN ('SELLER','MANUFACTURER','FPO','SHG')))
  OR (p_role='FRANCHISE' AND organisation_type IS DISTINCT FROM 'FRANCHISE_OPERATOR')
  OR (p_role='DISTRIBUTOR' AND (organisation_type IS DISTINCT FROM 'LOCAL_PARTNER' OR p_payload#>>'{profile,partner_type}' IS DISTINCT FROM 'DISTRIBUTOR'))
  OR (p_payload#>>'{operating_site,state}') IS DISTINCT FROM 'Madhya Pradesh'
  OR (p_payload#>>'{operating_site,pincode}') IS NULL OR (p_payload#>>'{operating_site,pincode}') !~ '^[1-9][0-9]{5}$'
  OR length(btrim(coalesce(p_payload#>>'{organisation,public_name}',''))) NOT BETWEEN 2 AND 160
  THEN RAISE EXCEPTION 'city_commercial_role_or_site_mismatch' USING ERRCODE='22023'; END IF;
  intake:=marketplace.submit_registration(app_type,'gramsetu-registration/1.2',p_payload,p_consent,p_request_id);
 END IF;
 INSERT INTO marketplace.city_commercial_enrollments(applicant_id,role,policy_id,intake_id,request_id,payload_sha256)
 VALUES(actor,p_role,p_policy_id,intake,p_request_id,digest) RETURNING id INTO enrollment;
 INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,request_id,event_metadata)
 VALUES(actor,'CITY_COMMERCIAL_ENROLLMENT_ACCEPTED','city_commercial_enrollment',enrollment,p_request_id::text,
 jsonb_build_object('role',p_role,'policy_id',policy.id,'terms_version',policy.terms_version,'privacy_version',policy.privacy_version));
 RETURN enrollment;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.submit_registration(p_application_type text, p_form_schema_version text, p_intake_payload jsonb, p_consent_snapshot jsonb, p_idempotency_key uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'marketplace', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
  v_intake_id uuid;
  v_new_id uuid;
  v_group record;
  v_key text;
BEGIN
  v_user_id := marketplace.current_auth_user_id();
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000'; END IF;
  IF p_application_type IS NULL OR p_application_type NOT IN ('PRODUCER','SELLER','PARTNER','DELIVERY','FRANCHISE') THEN
    RAISE EXCEPTION 'INVALID_APPLICATION_TYPE' USING ERRCODE = '22023';
  END IF;
  IF p_form_schema_version IS DISTINCT FROM 'gramsetu-registration/1.2' THEN
    RAISE EXCEPTION 'UNSUPPORTED_FORM_SCHEMA_VERSION' USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p_intake_payload) IS DISTINCT FROM 'object' OR jsonb_typeof(p_consent_snapshot) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'JSON_OBJECT_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF octet_length(p_intake_payload::text) > 32768 THEN RAISE EXCEPTION 'REGISTRATION_PAYLOAD_TOO_LARGE' USING ERRCODE = '22023'; END IF;
  IF p_intake_payload->>'schema_version' IS DISTINCT FROM p_form_schema_version
     OR p_intake_payload->>'application_type' IS DISTINCT FROM p_application_type
     OR p_intake_payload->>'client_state' IS DISTINCT FROM 'SUBMITTED' THEN
    RAISE EXCEPTION 'REGISTRATION_ENVELOPE_MISMATCH' USING ERRCODE = '22023';
  END IF;
  IF p_consent_snapshot->>'privacy_notice_version' IS DISTINCT FROM 'GRAMSETU-REGISTRATION-PRIVACY-1.0'
     OR p_consent_snapshot->>'application_processing' IS DISTINCT FROM 'true'
     OR p_consent_snapshot->>'accuracy_declaration' IS DISTINCT FROM 'true'
     OR p_consent_snapshot->>'approval_boundary_acknowledged' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'REQUIRED_CONSENT_MISSING' USING ERRCODE = '42501';
  END IF;

  -- Bind the stored form-consent fields to the server-validated snapshot.
  -- This prevents a caller from submitting a true snapshot alongside false
  -- consent values inside the retained application payload.
  IF p_intake_payload #>> '{consent,notice_version}' IS DISTINCT FROM p_consent_snapshot->>'privacy_notice_version'
     OR p_intake_payload #>> '{consent,application_processing}' IS DISTINCT FROM 'true'
     OR p_intake_payload #>> '{consent,accuracy_declaration}' IS DISTINCT FROM 'true'
     OR p_intake_payload #>> '{consent,approval_boundary_acknowledged}' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'CONSENT_SNAPSHOT_MISMATCH' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_intake_payload->'organisation') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_intake_payload->'applicant') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_intake_payload->'operating_site') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_intake_payload->'profile') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_intake_payload->'evidence') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_intake_payload->'consent') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'REGISTRATION_GROUP_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF length(trim(coalesce(p_intake_payload #>> '{organisation,public_name}', ''))) < 2
     OR length(trim(coalesce(p_intake_payload #>> '{applicant,representative_name}', ''))) < 2
     OR length(trim(coalesce(p_intake_payload #>> '{operating_site,district}', ''))) < 2
     OR coalesce(p_intake_payload #>> '{operating_site,state}', '') <> 'Madhya Pradesh' THEN
    RAISE EXCEPTION 'REGISTRATION_REQUIRED_FIELDS_MISSING' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_intake_payload #>> '{evidence,upload_status}', '') <> 'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED' THEN
    RAISE EXCEPTION 'UNSUPPORTED_EVIDENCE_UPLOAD_STATE' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_intake_payload) AS item(key)
    WHERE key <> ALL (ARRAY['schema_version','application_type','client_state','organisation','applicant','operating_site','profile','evidence','consent','reference_product_id']::text[])
  ) THEN RAISE EXCEPTION 'UNSUPPORTED_REGISTRATION_FIELD' USING ERRCODE = '22023'; END IF;

  FOR v_group IN
    SELECT * FROM (VALUES
      ('organisation'::text, ARRAY['organisation_type','public_name','legal_name','business_stage','public_reference_url']::text[]),
      ('applicant'::text, ARRAY['applicant_type','representative_name','representative_role','contact_phone','whatsapp_phone','preferred_contact']::text[]),
      ('operating_site'::text, ARRAY['site_name','village','gram_panchayat','block_or_tehsil','subdistrict','district','state','pincode']::text[]),
      ('profile'::text, ARRAY[
        'producer_type','operating_divisions','division','activity_types','product_categories','product_examples','primary_products','production_summary','photo_rights',
        'production_capacity','capacity_unit','sites_count','seasonality','food_handling','fssai_status','gst_status','udyam_status','storage_facilities',
        'seller_relationship','seller_model','brand_status','brand_authorisation','sku_count','daily_dispatch_capacity','fulfilment_mode','inventory_control',
        'returns_handling','pickup_hours','seller_capacity_summary','partner_type','service_capabilities','service_districts','service_pincodes','facility_type',
        'premises_status','premises_area_sqft','vehicle_types','vehicle_ownership','vehicle_count','capacity_notes','team_size','daily_capacity','cold_chain',
        'operating_hours','handling_capabilities','territory_type','requested_territory_name','requested_district','requested_block','requested_subdistrict',
        'requested_pincodes','service_model','max_route_km','daily_deliveries','shift_hours','experience_years','storage_capacity','franchise_services',
        'available_capital_band','proposed_start_window'
      ]::text[]),
      ('evidence'::text, ARRAY['available_document_types','pending_notes','compliance_questions','upload_status']::text[]),
      ('consent'::text, ARRAY['notice_version','application_processing','accuracy_declaration','approval_boundary_acknowledged','contact_followup_optional','public_profile_optional']::text[])
    ) AS allowed(group_name, keys)
  LOOP
    FOR v_key IN SELECT key FROM jsonb_object_keys(coalesce(p_intake_payload->v_group.group_name, '{}'::jsonb)) AS item(key)
    LOOP
      IF NOT (v_key = ANY(v_group.keys)) THEN
        RAISE EXCEPTION 'UNSUPPORTED_REGISTRATION_FIELD: %.%', v_group.group_name, v_key USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(coalesce(p_intake_payload->'applicant','{}'::jsonb)) AS item(key)
    WHERE lower(key) ~ '(email|aadhaar|aadhar|pan|bank|ifsc|password|otp|token|secret|document|file)'
  ) OR EXISTS (
    SELECT 1 FROM jsonb_object_keys(coalesce(p_intake_payload->'profile','{}'::jsonb)) AS item(key)
    WHERE lower(key) ~ '(aadhaar|aadhar|pan|bank|ifsc|password|otp|token|secret|document_bytes|file_base64)'
  ) THEN RAISE EXCEPTION 'SENSITIVE_FIELD_NOT_ACCEPTED' USING ERRCODE = '22023'; END IF;

  INSERT INTO marketplace.registration_intakes (
    application_type,applicant_user_id,organisation_id,application_status,form_schema_version,intake_payload,consent_snapshot,idempotency_key
  ) VALUES (
    p_application_type,v_user_id,NULL,'SUBMITTED',p_form_schema_version,p_intake_payload,p_consent_snapshot,p_idempotency_key
  ) ON CONFLICT (applicant_user_id,idempotency_key) DO NOTHING RETURNING id INTO v_new_id;

  IF v_new_id IS NOT NULL THEN
    v_intake_id:=v_new_id;
    INSERT INTO marketplace.audit_events(actor_user_id,action,target_type,target_id,event_metadata)
    VALUES(v_user_id,'REGISTRATION_SUBMITTED','registration_intake',v_intake_id,
      jsonb_build_object('application_type',p_application_type,'form_schema_version',p_form_schema_version,
      'privacy_notice_version',p_consent_snapshot->>'privacy_notice_version'));
  ELSE
    SELECT id INTO v_intake_id FROM marketplace.registration_intakes
    WHERE applicant_user_id=v_user_id AND idempotency_key=p_idempotency_key;
  END IF;
  RETURN v_intake_id;
END;
$function$;
CREATE OR REPLACE FUNCTION marketplace.suspend_city_p0_test_variant_authority_loss()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE target_listings uuid[];
BEGIN
  IF current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_TABLE_NAME='platform_roles' THEN
    IF OLD.platform_role='VERIFIER' AND OLD.revoked_at IS NULL THEN
      IF TG_OP='UPDATE' THEN
        IF NEW.user_id=OLD.user_id AND NEW.platform_role='VERIFIER' AND NEW.revoked_at IS NULL THEN RETURN NEW; END IF;
      END IF;
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_draft_reviews r
        ON r.draft_id=v.draft_id AND r.revision=v.revision
      WHERE r.reviewer_user_id=OLD.user_id;
    END IF;
  ELSIF TG_TABLE_NAME='listing_draft_site_access' THEN
    IF OLD.revoked_at IS NULL THEN
      IF TG_OP='UPDATE' THEN
        IF (NEW.location_id,NEW.user_id,NEW.capability)=(OLD.location_id,OLD.user_id,OLD.capability)
          AND NEW.revoked_at IS NULL THEN RETURN NEW; END IF;
      END IF;
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_drafts d ON d.id=v.draft_id
      JOIN marketplace.listing_draft_revisions a ON a.draft_id=d.id AND a.revision=v.revision
      JOIN marketplace.listing_draft_reviews r ON r.draft_id=d.id AND r.revision=v.revision
      WHERE d.location_id=OLD.location_id AND
        ((OLD.capability='AUTHOR' AND a.author_user_id=OLD.user_id)
          OR (OLD.capability='REVIEWER' AND r.reviewer_user_id=OLD.user_id));
    END IF;
  ELSIF TG_TABLE_NAME='organisation_members' THEN
    IF OLD.membership_status='ACTIVE' AND OLD.member_role='OWNER' THEN
      IF TG_OP='UPDATE' THEN
        IF (NEW.organisation_id,NEW.user_id)=(OLD.organisation_id,OLD.user_id)
          AND NEW.membership_status='ACTIVE' AND NEW.member_role='OWNER' THEN RETURN NEW; END IF;
      END IF;
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_drafts d ON d.id=v.draft_id
      JOIN marketplace.listing_draft_revisions a ON a.draft_id=d.id AND a.revision=v.revision
      WHERE d.organisation_id=OLD.organisation_id AND a.author_user_id=OLD.user_id;
    END IF;
  ELSIF TG_TABLE_NAME='inventory_locations' THEN
    IF OLD.location_status='ACTIVE' AND
      (NEW.location_status<>'ACTIVE' OR NEW.organisation_id<>OLD.organisation_id) THEN
      SELECT array_agg(v.listing_id) INTO target_listings
      FROM marketplace.city_p0_reviewed_variant_drafts v JOIN marketplace.listing_drafts d ON d.id=v.draft_id
      WHERE d.location_id=OLD.id;
    END IF;
  END IF;
  IF target_listings IS NOT NULL THEN
    WITH suspended AS (
      UPDATE marketplace.seller_listings SET listing_status='SUSPENDED'
        WHERE id=ANY(target_listings) AND listing_status IN ('DRAFT','SUBMITTED','APPROVED','PUBLISHED')
        RETURNING id,organisation_id
    )
    INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
      SELECT marketplace.current_auth_user_id(),organisation_id,'CITY_P0_SYNTHETIC_VARIANT_AUTHORITY_LOST','seller_listing',id,
        jsonb_build_object('synthetic_only',true,'source',TG_TABLE_NAME,'operation',TG_OP)
      FROM suspended;
    UPDATE marketplace.product_skus SET product_status='SUSPENDED'
      WHERE id IN(SELECT sku_id FROM marketplace.city_p0_reviewed_variant_drafts WHERE listing_id=ANY(target_listings))
        AND product_status IN ('DRAFT','SUBMITTED','APPROVED','ACTIVE');
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.suspend_rejected_city_p0_test_distributor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE linked marketplace.city_p0_distributor_admissions;
BEGIN
 IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR NEW.application_status=OLD.application_status OR
 current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN NEW; END IF;
 SELECT * INTO linked FROM marketplace.city_p0_distributor_admissions WHERE intake_id=NEW.id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 UPDATE marketplace.organisations SET organisation_status='SUSPENDED',updated_at=clock_timestamp() WHERE id=linked.organisation_id;
 UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE organisation_id=linked.organisation_id AND user_id=NEW.applicant_user_id
 AND membership_status IN ('INVITED','ACTIVE');
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
 VALUES(marketplace.current_auth_user_id(),linked.organisation_id,'CITY_P0_SYNTHETIC_DISTRIBUTOR_SUSPENDED','registration_intake',NEW.id,
 jsonb_build_object('reason',NEW.application_status,'synthetic_only',true));
 RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.suspend_rejected_city_p0_test_franchise()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE linked marketplace.city_p0_franchise_admissions;
BEGIN
 IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR NEW.application_status=OLD.application_status OR
 current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN RETURN NEW; END IF;
 SELECT * INTO linked FROM marketplace.city_p0_franchise_admissions WHERE intake_id=NEW.id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 UPDATE marketplace.organisations SET organisation_status='SUSPENDED',updated_at=clock_timestamp() WHERE id=linked.organisation_id;
 UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE organisation_id=linked.organisation_id AND user_id=NEW.applicant_user_id
 AND membership_status IN ('INVITED','ACTIVE');
 UPDATE marketplace.partner_profiles SET capability_status='SUSPENDED' WHERE id=linked.partner_profile_id AND organisation_id=linked.organisation_id;
 UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=linked.location_id AND organisation_id=linked.organisation_id;
 INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
 VALUES(marketplace.current_auth_user_id(),linked.organisation_id,'CITY_P0_SYNTHETIC_FRANCHISE_SUSPENDED','registration_intake',NEW.id,
 jsonb_build_object('reason',NEW.application_status,'synthetic_only',true));
 RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.suspend_rejected_city_p0_test_seller()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE
  org_id uuid;
BEGIN
  IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR
     OLD.application_status=NEW.application_status OR
     current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RETURN NEW;
  END IF;
  SELECT organisation_id INTO org_id FROM marketplace.city_p0_seller_admissions
    WHERE intake_id=NEW.id;
  IF org_id IS NULL THEN RETURN NEW; END IF;
  UPDATE marketplace.organisations SET organisation_status='SUSPENDED',updated_at=clock_timestamp()
    WHERE id=org_id;
  UPDATE marketplace.seller_profiles SET verification_status='SUSPENDED' WHERE organisation_id=org_id;
  UPDATE marketplace.organisation_members SET membership_status='SUSPENDED'
    WHERE organisation_id=org_id AND user_id=NEW.applicant_user_id AND membership_status='ACTIVE';
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
    VALUES (marketplace.current_auth_user_id(),org_id,'CITY_P0_SYNTHETIC_SELLER_SUSPENDED','registration_intake',NEW.id,
      jsonb_build_object('reason',NEW.application_status,'synthetic_only',true));
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION marketplace.suspend_rejected_city_p0_test_seller_draft_site()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE
  site marketplace.city_p0_seller_draft_sites%ROWTYPE;
BEGIN
  IF NEW.application_status NOT IN ('REJECTED','WITHDRAWN') OR
     OLD.application_status=NEW.application_status OR current_database() !~ '^gramsetu_stock_test_[0-9a-f]{12}$' THEN
    RETURN NEW;
  END IF;
  SELECT * INTO site FROM marketplace.city_p0_seller_draft_sites WHERE intake_id=NEW.id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=site.location_id;
  UPDATE marketplace.listing_draft_site_access SET revoked_at=clock_timestamp()
    WHERE location_id=site.location_id AND revoked_at IS NULL
      AND ((user_id=NEW.applicant_user_id AND capability='AUTHOR') OR
           (user_id=site.reviewer_user_id AND capability='REVIEWER'));
  INSERT INTO marketplace.audit_events(actor_user_id,organisation_id,action,target_type,target_id,event_metadata)
    VALUES (marketplace.current_auth_user_id(),NEW.organisation_id,'CITY_P0_SYNTHETIC_DRAFT_SITE_SUSPENDED','inventory_location',site.location_id,
      jsonb_build_object('intake_id',NEW.id,'synthetic_only',true,'reason',NEW.application_status));
  RETURN NEW;
END;
$function$;
-- Canonical 0196 workqueue assignment is mandatory. No direct staff actions.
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
('gs_ops_activator_rpc','act_my_city_commercial_enrollment_review','assignment')
 ) AS v(lane,op,kind) WHERE (v.lane,v.op,v.kind)=(g.lane,g.operation,g.resource_kind))
 THEN RAISE EXCEPTION '0209 grant denied' USING ERRCODE='42501'; END IF;
 RETURN g;
END $function$;
REVOKE EXECUTE ON FUNCTION gramsetu_ops_runtime.attest_city_commercial_business_role(uuid,text,uuid,boolean) FROM gs_ops_verifier_rpc;
REVOKE EXECUTE ON FUNCTION gramsetu_ops_runtime.bind_city_commercial_pending_role(uuid,uuid,boolean),gramsetu_ops_runtime.activate_city_commercial_business_role(uuid,uuid,boolean) FROM gs_ops_activator_rpc;
REVOKE EXECUTE ON FUNCTION marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean),marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean),marketplace.activate_city_commercial_business_role(uuid,uuid,boolean) FROM gs_ops_wrapper_owner;
DO $closed$ BEGIN
 IF gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.reviewed_actor_wiring() OR EXISTS(SELECT 1 FROM gramsetu_ops_private.lane_binding) OR EXISTS(SELECT 1 FROM gramsetu_ops_private.operation_grants) OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc') AND rolcanlogin) THEN RAISE EXCEPTION '0210 closed invariant';END IF;
END $closed$;
COMMIT;
