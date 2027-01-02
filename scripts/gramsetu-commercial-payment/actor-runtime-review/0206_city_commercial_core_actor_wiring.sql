-- REVIEW ONLY 0206: exact minimum core actor wiring, default permanently closed.
-- Prior exact 0205 SHA e2c0d0cc5ac015e1b5959044d48ece432a8244600a41a643e73cab2cc745c470.
-- No real DB, key, account, merchant, release, role LOGIN, direct-grant revoke or activation.
-- Exact local source 7b8e179e8fdbce47b08e1633dc6b1db4e3424154.
-- Closure inventory SHA fcb2d98823c6244735d702915f07ce180d8bf2ea87af35e1751d09bf4cd2a62d.
BEGIN;
DO $exact_source$
DECLARE v_entry record; v_policy record; v_n integer;
BEGIN
 IF gramsetu_actor_private.reviewed_actor_wiring() OR EXISTS(SELECT 1 FROM gramsetu_actor_private.binding)
 THEN RAISE EXCEPTION '0206 requires closed empty 0205 registry'; END IF;
 SELECT count(*) INTO v_n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND p.prokind='f' AND strpos(p.prosrc,'auth.uid()')>0;
 IF v_n<>127 THEN RAISE EXCEPTION '0206 direct identity inventory changed'; END IF;
 FOR v_entry IN SELECT * FROM (VALUES ('gramsetu_actor_crypto.digest(bytea,text)','e38ffb5ad5e51556f75e8d07b701458f042d627bc05ff87d4e1426f750828f70','dab440e06d2ec1df36f3287fec02eac12a47a62063938e1aac6648560f8a6f3e'),
('gramsetu_actor_crypto.digest(text,text)','fb9332118629bf9eb75c4ffd34a24e5c7126016d6cc9f8f4ae30852033e9477d','dab440e06d2ec1df36f3287fec02eac12a47a62063938e1aac6648560f8a6f3e'),
('gramsetu_actor_crypto.gen_random_uuid()','f5f7f9ded0593e0a20f378fdfb8c66a555009a1f7543efee33ac0bff79dea055','600f08487579ac8fe2c6eda7a606c7020194429229371cad540e80d6f4210ccb'),
('gramsetu_actor_crypto.hmac(bytea,bytea,text)','8b36ff0c80185584aaaa5b2d0e9dd1cc51844e1b8be5eed8a1d7809e9be0ea4a','0de282a244cf286348d0d43813dd3a2feef5299aaa578ae02c537c8a529514fb'),
('gramsetu_actor_crypto.hmac(text,text,text)','94a5046baa780bd3b7238aafbfe4384237e13e4a87c02379b1688704914e37fa','0de282a244cf286348d0d43813dd3a2feef5299aaa578ae02c537c8a529514fb'),
('gramsetu_actor_private.bound_release()','0ce6e24573ce3202d568b9d8710b55509cb2d384d38a38081dc3bf2db15fd703','46f9be22fc40288621c062f404784f797ca7e9597b15b167194652d7b011d4e9'),
('gramsetu_actor_private.canonical_arg(jsonb,integer)','23d77d2c69976e4e8c687a18ccb66f763e4cd005872bed6cc9c9aee72486955a','ee0a3644a9149b0370d3e2aaca4ecaa7f1b25320e28e39cfcce95834d8c70e26'),
('gramsetu_actor_private.current_binding()','772b71fc1e4f12074f6546405ed963f62a67735070c1fa868adc801a1839a35a','1a6a9e77896185097af8f56f46ebe2629bd862394a5daac3ac21cd68786c5031'),
('gramsetu_actor_private.effective_allowlist_sha(text)','907c52b8fd942f662ab69a00ea7cca64f08835f5fc3e1687bc28f5bdc18d6cb9','432a964ae70cc891e603d72fe019f9182a2f0e0fc08a1389dc083dda83837a86'),
('gramsetu_actor_private.filter_order_list(uuid,uuid,jsonb,integer)','198b813aae9ad9d8aa3ab26c86f47c45c46c22dd790ceca0889a3bc7516bd22b','fbb7f4a966a2142ce04f06c8be832fe8ba01db59fbf464edadd2bc87401c0902'),
('gramsetu_actor_private.release_current(uuid,text,text,text,text)','f0c6de8041558f87710a0c57e9b3481f86c92cf9228cf0ac397b8aa2cbe083c2','198d597c34ca7906e9e22298edb234ece9a3f04500eece9d23755f90e5855252'),
('gramsetu_actor_private.resource_current(uuid,text,uuid,boolean)','e9ef1dba179327dd41a31e4ca51f4be3aacaf65676e0856080dde3ab2b2ee40e','812031a7d4d2fa66716ed16fb91e0f6c0860359f173571787cec2ca221db435a'),
('gramsetu_actor_private.reviewed_actor_wiring()','15de2bd28945853d787285c7b3fbe4f63e91c89e87915ba9c282199fd37025a2','f314251eee972ba6702abe6315463188cda876208f49bec46a8ed79cdda18b4a'),
('gramsetu_actor_private.submitted_order_current(uuid,uuid,uuid,uuid)','91ec3c8084c52c232a543950e0223881114e41af1a734987cbb2f15570f79055','ca9ad8372f50b84c43398ac41eb36d2e4c4c969d7fff6d53ba42b1b8ed703448'),
('gramsetu_actor_private.verify_bound(text,text,uuid,jsonb)','95a11e2f15e5b367c75614d285be6e2c5f56f3acf1e38287bc977f09fed6f7f7','3f18f3e42fcea602c0830156d20f26ba3c4ad6e43e0556fdc1ba91b36784295e'),
('gramsetu_actor_runtime.accept_city_commercial_pickup_order(uuid,uuid,boolean)','c0e007f11510ad607475d0cd9f4c41405819bbadd569664e9b242bafe7f60444','b4de11aa8ce87246c66f28fc920d5af059e9bade8010d67a7fec0bc4803be6ee'),
('gramsetu_actor_runtime.bind_actor(uuid,text,text,text,uuid,text,bigint,text)','e69398b7a5d8c7f4598c7c10df432b74db97c801dabd79b89dcb01cec95a72d9','85c81212afada19204c37b975082ec07c6302260e7ca5c8967ff8ce9314c1f78'),
('gramsetu_actor_runtime.challenge()','1be0a122f5297be1753d17d36dc20208e6ad192ff63b6bdf58d15e2d9f0019ad','70f0e45bd6afa0b634ec4d5e21c56e744b71390937c292fe8d09b9a9d9e86392'),
('gramsetu_actor_runtime.confirm_actor()','59354357ce82d50bc24c67aaf3205e0fe7509b472c70927addacffc1e5cd2337','8ba0cef47a270c47fce24a86b04ecfb614bb67a88f2272e8f9d31b8c8851bfc9'),
('gramsetu_actor_runtime.list_my_city_commercial_orders(integer)','6d775fed600042a3c65270e9418207ef572beed390ef4c7030b418d122ac3636','371b873b37db4a877f696fe00d76789f183d282e7d024fc713da338597463149'),
('gramsetu_actor_runtime.read_my_city_commercial_cancel(uuid)','a33add537e1067ae2d428ad230f20d0d77b6a306b6beecb6c09c617b3998d827','d38d7c3eb6af3bcca6b0f5288d77d30fb591e4eda01c9a61b56a8f0671ab3fe9'),
('gramsetu_actor_runtime.read_my_city_commercial_pickup_quote(uuid,uuid,integer)','0cc07b546d49a5a50660ec1a557a97c67b672ab72a3f5a734417279dfbe7dd74','41a90990f0bef31672f94a33f95135e8767fffb1898af3d7a0670d3595b696d6'),
('gramsetu_actor_runtime.request_my_city_commercial_cancel(uuid,uuid,text,boolean)','0e5c44ed227e23dc1d1a76424edeed38ec84afa82c2de9f7ff3435a4bab34742','cad8790a32ef39b24424b517fa2c009dd3055f8e639103767b8ad66266470b0d'),
('gramsetu_actor_runtime.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)','4b38557fb7edf239efd642312c7bbd622f8b340fe4ca6993941a5d0fabe3af9b','8b8bf7d7395a9aa04ac0dc55658f5f535a1ba3b9985291af16cfc0762bb28dc3'),
('marketplace.accept_city_commercial_pickup_order(uuid,uuid,boolean)','8d021a50a83af041160de6edd28aee757f3fd4304df8656090e18c33fa33681e','e8f66f4765fa267dd744a842f6afd7ed62a9825466c90cc9ae51d1b8a42feba1'),
('marketplace.allocate_partner_pickup(uuid,uuid,uuid,uuid,uuid,uuid,text,timestamp with time zone,integer,uuid)','fe0cf247e782565b568716cebea874adea38bde5800a0479bd3ce52eddcc05ce','a5cdd1e3061ec4fdc15fb6192a87d14f5e2fcedbee3babc4cd2ef6713e1687c3'),
('marketplace.bind_city_commercial_live_launch_order()','67ebc5e8081c717e3a97df29f320e4a16778d87ac38e40e9554d40933ceebdf4','b1bb9d3a46d8342547bdb34948c1c820ef3be29661629140706ef073bc657ec6'),
('marketplace.center_cash_ready_for_fulfilment(uuid)','e4f31a8c9ff0e4b0cb9000b9d8ab5a4ada5f3d4f0ff4c92e56ce72fa94a951ef','8cfc22bec58e6493c14bdbf61e18dde95094abdc1ead43c28ec3ad4b1cfa6b23'),
('marketplace.city_commercial_actor_activation_is_current(uuid)','7107a2968011e08af4f8413c6951c0df6f652011ec76e3c1cacff7c82772bb6a','a96177c68d6a1884c3c3b53d0e89dce0c5a97196e06bc36128d3e0a655438411'),
('marketplace.city_commercial_cancel_full_refund_safe(uuid)','783a1e70a14bce89bc1f7cac1f8ecc2e0979b0b63c12dae16f42fc3d11d5dd8a','161e298b5ae11347960c3d71f6174e5a4b10fc4ab2c04b63d80e553ceafe2495'),
('marketplace.city_commercial_cancel_money_clear(uuid,uuid)','e8de7600148e9890255b844dbc78eb11645de175a1cbf689c13dfa02544d985e','8c33a01180b674a57ec7c1dd885328bda0f3ce5db1fa8de0b5d4669d164198f5'),
('marketplace.city_commercial_center_cash_scope(uuid,uuid,boolean)','086a2caec6f04cbbe6018b1a298b221d9483c58c5459cc56e7cfa9d4d608636f','a85decd4555964b220c26c917d09af29f2f222e2508307ddd93142cb3d712828'),
('marketplace.city_commercial_checkout_is_current(uuid)','644afb5bd0a8df94b3d26edc6e0ac37b0a270db04da077d13a6145606f252a85','0f929b809fdd1080b11b32e364170aba55021d88ed38de9210266dbfa3a99772'),
('marketplace.city_commercial_delivery_admission_is_current(uuid)','aa434095e09016ac9e43363556f87b5d4ae350dc7425f3c59aee8f2348411288','089e48e3a4d25c93decb59a18397f2b73a97491b58c1f16ca4ea01130991d84e'),
('marketplace.city_commercial_delivery_coverage_is_reviewed(uuid)','82a7e68a3eae6ad47eff3ddc9e5834ba2ed805b43918d85268a1d55b245a161f','e7598ed491e71473f9a2b64dec9a43b47502654a8316070ac281eda3d58b02cf'),
('marketplace.city_commercial_franchise_retail_operator_is_current(uuid,uuid,uuid,uuid,text)','1cad9fbe33740c47e19f129df9dc40307ca85bee6e52ace56d7ded050072ee0c','4ac21b376e108197cd424395258f9bffd123e08a9e0855295944722f56cb37bb'),
('marketplace.city_commercial_franchise_retail_review_is_current(uuid,uuid)','ef2b47987aeda138c25ab18cd89dadffd9d85c5ba7d4184235115cae1f8e0581','d487307a3f15b46fdd6cb6af1f27b03dc2005c3742775d2a96d39e7dafb80078'),
('marketplace.city_commercial_franchise_retail_scope_is_current(uuid,uuid,uuid,text)','7fb75edecd50b9489a1e30f3e9224353621ce733b3f4fae5690c2fc04fce2301','d6173c914567576e934f1163a49167cd6fb965311eb8417f7cac834d38346264'),
('marketplace.city_commercial_home_address_digest(uuid)','d7a6b35a3521d3b64534fcfd120f222e2140d0ad3c58a42165ca71b63332a5eb','2f1dfe283fd51a86b172283c5cd996575a8ce6c127fb7315dc0bcbc30e44e998'),
('marketplace.city_commercial_home_checkout_is_current(uuid,boolean)','b0edeb675e0c83491422d961dd74d0c4530eb9df7cb34f7281fbaae28e01c7a1','bef54aa045ca5718c7f52eaf3073e50ee3b934ae8bb4cb49ae86af689dc2e421'),
('marketplace.city_commercial_home_contract_is_current(uuid,boolean)','7adbecdbc03fa02a03db339aa976c527e236a17aba593faefcac19d63c7925da','7c729528d168df6abf8eb84a3935fce322c723c255c9b35ef01961825f0d77bf'),
('marketplace.city_commercial_home_gateway_context(uuid)','e75631adc2628c613bef318ac7fb1a065788418e7d01ea4e3daace4e0c2db9e6','ab29dc029dae1121b94a4e0f0c570e3c759dca514c7866e66b7dd1d967afc98e'),
('marketplace.city_commercial_home_order_fulfilment_eligible(uuid)','b76d9cee92e3bde96477cc182d14ce79e682bf2311f5a9068204a141c79589e6','a0379ae8ae9688b4ac0a15dcb52c87ed0b624e59b6186336ca5705e52ea6dcef'),
('marketplace.city_commercial_home_order_payment_eligible(uuid)','ac5970ff259dbdfec16d56e324e276cfe42a9ec0844e6b8004829e8b88466681','ee72181e720380d1476668e33936a2910e62bf8bcec82cac8f3ea6b2dcae5cae'),
('marketplace.city_commercial_live_launch_metadata_current(uuid)','132586d7df64910cd485e9463b292be8c70c0cb59aded72aadae0e0b8c54252f','acda449a275a12dc38b0594a142ffb9a0077bdb340c90bf9c771bf2aff629b2e'),
('marketplace.city_commercial_live_launch_order_current(uuid)','dc9d714a767b1cac2622300adaf1e13f4200be0ad1d8b401202919f05b8c390f','c7c6ab32d616a9007776477b8d7da2a342f43c0d892dcf6bf145aa381860ed2f'),
('marketplace.city_commercial_live_launch_scope_current(uuid,boolean,integer,bigint)','c70f225897492369d34e3606a2b360b8973144e2bbd7b65a2f68238b9492ed5e','7457e6575d8d74b5fb51239cdc402a69898adfa860d1ccad8beee98a27b0f094'),
('marketplace.city_commercial_lot_is_current(uuid,uuid,integer)','c2e62302505e7c0e0b8eca9e5f6ebc0510cdb2f34ae0d40f46cc48778c133fb0','5d835d0530f684ce4874d5779fc6b013955d183ab2e961ee3c96545f09e796da'),
('marketplace.city_commercial_offer_scope_is_current(uuid,boolean)','757d4e5598b870358e9d0ee2525caccd42ff6c02d35dd1177dc422a410c23cd3','dfb46f4acef503baaf03b2f50dbcb007311a4739d55d3aa0d73a84b44dbd1898'),
('marketplace.city_commercial_order_fulfilment_eligible(uuid)','c9dfaa9b489d224976be155a277fec8f22b2ba47bc24c8abeb29afdbf16d8240','7b9c62334840d35297847377ff1f12980934ff2718f5b762ce510da85b3435b8'),
('marketplace.city_commercial_order_payment_eligible(uuid)','b0e038a3cbb670c159c635ef434d72bd9d233e10dc3d60cc746ff74428208572','b0fb74f562e5db97b1bde87a72d4312d8cd831b583df4b57c0df2e7473366ca7'),
('marketplace.city_commercial_pickup_quote(uuid,uuid,integer)','530ed0a8379f31bfaa2c72f5724dfa3b348924fc1e8ccd78ee1ea974706d59da','6396f86eae2946ac60ffdfd40e3d7f001c0449f798b4aa75c8017d6648cc7567'),
('marketplace.city_commercial_producer_site_is_current(uuid,uuid)','bf5ac8a08aa90f9b1f3ee4942ee168084990e686e69eb7590eab890d1bf96062','033f2cbdb5ce563e5a8555797d171bfc785a61b5bfdf7021d03f8b302a8f5a46'),
('marketplace.city_commercial_retail_offer_lot_is_current(uuid,uuid,integer)','5aa5c9627e9d32915d44afc80d5f67575ffaef53bc9b1de8745208299382a716','39dce9c6e24bcd28b7665be818d3b3dba8d2d0f84145eb720bb8645c8a3193e8'),
('marketplace.city_commercial_retail_offer_scope_is_current(uuid,boolean)','99c77dff161236cb4d8b640888dfc5aa22a1aa262088950ebe7dc4f4aa48cc7e','788efbd199cbfb54864b3bb8908fd9f4d9cd808b39a92aef7328cef5adaae741'),
('marketplace.city_commercial_retail_order_operator_allowed(uuid,uuid)','04c8871006825792a471b49645e906931a39973960fe972606be83bbe847a2ec','eaa403cbb5aef3e39bf709876d0ccda3773dd114fb35b8e289c90e7011944a86'),
('marketplace.city_commercial_seller_order_read_allowed(uuid,uuid)','4d24d7fc7aed8d04b4b0b084e36f0f8a1a73496dce3ed58cc832ed92c41f2ca3','af262d8fff3c1f7b5126db0e883a40b67ebbfaec714e2c1fbaa68a10cb70a7bd'),
('marketplace.city_commercial_settlement_contract_current_for_sale(uuid,timestamp with time zone)','54752d98669493d8181864cf88bca3ddaa30adabfdc619d7207ffb9900eec5c4','25b8bf138ce702b2a454a17c9f88201f0887a64121a39d4b98fa7e361c2fee39'),
('marketplace.city_commercial_wholesale_title_lot_is_current(uuid,uuid,uuid,uuid,text)','0fd33b8f204bfe3cbe9ec95191b2d22dad7cd630150e9c6a59abec42c24ca033','e72b3af3a484fe906cd7ae46e614d1565966b1cafb2a43ed20067ab490499d87'),
('marketplace.commercial_finance_review_current(uuid,uuid,timestamp with time zone)','bcd829ff1ec3f4a96fdbcd497004323a2fcb27a9979700bffb2eaf896bdd3fec','1da268494dda8928e84fc32b18727479702b30cab65ff562b0c0a2d7f495ba20'),
('marketplace.commercial_merchant_account_is_current(uuid,text,boolean)','c150e89b765b99ec82a81958b4593a70d1586e1323246e1b50655d867a184236','000cf7931dde9d033b51afc3f85e2438945ad57187e90e901c3c9067e93f12aa'),
('marketplace.commercial_merchant_scope_is_current(uuid,uuid,text,boolean)','5fdd9021484710b71d5512577d1ef17daee27b35c5368e15f33e14bb0cd87ed9','d194012b95f8c47d9cb59605c10d665991b1c888f5588cd5b1013c0d0114037f'),
('marketplace.commercial_payment_mode_matches_database(text)','00e1a6c4c38f60605ce88ff2a62511057a117ec2cdba668e959b918b85e0003b','770d03f67715d79e891851ab98cdcd6553d2434881bde0a1881b5ee82024df3c'),
('marketplace.current_auth_user_id()','cbbe383c6b9043173df4e8216ff1bae64b2d1b0c078dc797ab57a7628f0f17a6','891323efa5e05e58b190e4c751190eb0eac67249d5721b3317630d219d244b1c'),
('marketplace.finish_city_commercial_cancel(uuid,uuid,uuid)','7862c80239fafce60cb606435d1cea4c3fc95a0c99f1fbef83c1cdc48c83e00f','ef5cdc74606c6de09d9bf0e1df7e3f70681c5d84e9415d03d57c2a459161c607'),
('marketplace.guard_city_commercial_center_cash_payment()','79bc15213391086b26d57331494ffd9cb15981520a3eb34dcf8a42268bf04ebb','c9eac6629d98f01dc9bbac308c0a7585c63a15de7cd4f905ce398d8cbb3ee460'),
('marketplace.guard_city_commercial_home_checkout_boundary()','be1edf19afb0bd859e43db516ebfc623788a604b59e89ade090497c895cd7a84','fd2604c61437a6301893c5806210e67d47bce7dc791e53dcd9b00ec59b364b62'),
('marketplace.guard_city_commercial_home_return_lot_hold()','e28ea3c8810326628256c8ca2235d3739dc7960fe33cc571bdb1ab2f1d6e8a5a','75caad4f5ac3643b94340476834c9b61b3d6c3e51f777d7275ffb8ca58f33d99'),
('marketplace.guard_city_commercial_retail_order_operator()','d17a08c74ef4c99cf20766634f9187d91f054a944f0f47c23224b3c6f8df0a08','33f514dad7c3669a3653b8f33eef75357f61004146b6b37851d8381b2d33fb16'),
('marketplace.guard_city_commercial_return_lot_hold()','cc7a9c692d4ddc143a21413a5ca6c0194d0d695a579b689dcd2b16b44cf7eec7','8b1011965c7bc3a3d17019f5f36a3639671a490029f03ee7650369646fe3cc3c'),
('marketplace.guard_city_home_test_noncommercial()','7ec92266fc46d4942575e6af38de26c6db76bcab4de18a443328871b58d4a97e','d666d0e75b0db6304e50aaf406c81d1f32202ea6f3a4eb6ba6e015d76b33d4a2'),
('marketplace.guard_commercial_stock_payment_release()','df93d267f53f5d5bbade8bee934bb221f9adbf1169e5e60bf80222f91c0c0185','491027640ee066794629e085e003913cb5ec623e3ba5e0a6843a43cf48415d9d'),
('marketplace.guard_home_test_stock_release()','7c2d86ef31974277914f5924e4c7729200f81a95554066006d1a634f542a1f20','85d09d5121ea0d4a1c90909250c576af897deaba6348516b98930840d7276317'),
('marketplace.guard_live_commercial_settlement_checkout()','8d5a73b4db7b9c7f85bfb3e954de7770debbca5536df437a77d2c1fb8b97ac28','e68b5e2fafee371d4c6361480e02715d3f4aa8109c167f1d1f047e8d85ec129f'),
('marketplace.has_platform_role(text)','73a3c3a95a597b635ed331167640da53e0dc975c6df68ad274bc719f7789dc57','c73b3851528d30a0ba7ae50ce4f16972cbbf278287a5fc2ba0aaf007f8b03e73'),
('marketplace.is_org_member(uuid)','e472f37e60c5fc7a5a91f3fc15d7eb99fcb3eb37beb4bb60f34237f051b611e3','5d5cdc0d16adfe387ef219771fe40fd0bab05e6af58270441ef8e9ed1701bb11'),
('marketplace.list_my_city_commercial_orders(integer)','325ac960464179e0895124c7cc95a80907ddf02a55e35c449d50f9ce7d794345','ad587056bbbf0ace768584fb92cbd09d357cbbf632143b20bad4a4b8b049e2cc'),
('marketplace.lock_city_commercial_actor_activation_current(uuid)','fdbcc9f9db66e595a3081dd5900f4c0806bc599d5b9e7095b34cba9be53cde65','8d7b7888e4141a22db303bea804eeb5417cb0769182ce7d6b555c9733c965339'),
('marketplace.lock_city_commercial_buyer_current(uuid)','4cfbbd52b3f2c33e0934d6052bebc3cf65f135c16b996df99e5369a92f87084f','9da2a11c9aa0ac2234553e04d5cbceb51e0d10adc99e42a98f8d777e2919fb59'),
('marketplace.lock_city_commercial_delivery_admission_current(uuid)','aeef45b33c097e97ab3a3ef4d1744ede3dde3a5e1ac22c8287c3db3968b3902f','78b89d5686f0865b00667dd034460eacc5b248f7232b42784f5d7de2c15faf74'),
('marketplace.lock_city_commercial_franchise_current(uuid,uuid)','448fc7bb4c429a82297918b9d4e0a7dd40951e5fde0714031116e279116a6e50','ddb58de5968c08a99513bd44b6473d644e85b93a018df61c264156fcdf08f70f'),
('marketplace.lock_city_commercial_franchise_retail_review_current(uuid,uuid)','50a8281a342d396d4cf0039682528061fe2836cd19e8bc70eb25a41cd0ab002f','da77d021cdce3d2a56e46b064cd41ccd6d9dca5554edee4776b190e84913ff14'),
('marketplace.lock_city_commercial_franchise_retail_scope_current(uuid,uuid,uuid,text)','6a24fb108583d3c9a6fe50a3af9bacddfc85be3eadf0e3a8f6d67f4d4546de19','1621819133c26007d6fcb84c50c0a25f020111cca963f80d4951fd4c72ddaaf3'),
('marketplace.lock_city_commercial_producer_site_current(uuid,uuid)','0c946017c5e693ee54228675a6c093bed2d39aced32ce30637536816780d0db6','34bcd9b60c055a4ba16599dc03ce86580909da043362e755a709c9447ad60ef3'),
('marketplace.lock_city_commercial_public_entity(text)','2d4031ae696a6f7609a0b066122cb0df12b1a7082d86a6330df4df4b98a80cd6','209e840ff07b12b20e2fd833a62f8b4d3cd795e757a9ef36196f34662a373868'),
('marketplace.lock_city_commercial_public_offer_disclosure(uuid)','acbc6201fc2093513fd08d293ab5868fc2cc7a859a6b3291b9a06442d0ce60a8','156914df86a136e71c9dfb8ebade74e8264251829f5591ad612e6831efe8b3ea'),
('marketplace.lock_city_commercial_seller_current(uuid)','965df853325637bac38d7d2a15e8f267e1a791230b77feeaabfa62e333b31d27','369b54f78c0bfc4c3b2982740c94b5ff5231e2172f67db7e1d3918300a79511f'),
('marketplace.lock_city_commercial_wholesale_title_lot_current(uuid,uuid,uuid,uuid,text)','451c0d2d621d0fd8d4a106ba922e8af3c981dcd169126c742404927e88f9b81a','bf3bd23eeab75e2f58098edf5f7f2b1c39c44a01bd590f72d23bded9df3edc4c'),
('marketplace.lock_city_public_disclosure_staff(uuid,uuid,uuid)','91ae88541c91ac2630359da115725792d8c50c333179795ea6e6aac43208e468','7037f9f5168ffc80ba57729440cc769b1c0b2fb875fc5a4cb884106195db5453'),
('marketplace.lock_commercial_merchant_scope_current(uuid,uuid,text,boolean)','2e1f2b1c37098c1562d5d0ea60797bb5f8b4f31891de29e051587c5f49f8dd81','e85a68ebfc70c55a52b6b1bb36dd793a0d61c1d3887d32022f7571f5e9a4bee6'),
('marketplace.partner_pickup_site_is_approved(uuid,uuid,uuid,uuid,uuid)','4a3769a8fcb42ca574f99c82bcbf021fa194ea0464641a30bb3f115a8ea87be8','b994f4f6eab95fc3287d0898e08412cd4481387aa27eae35d9fed7f7a0f6daa1'),
('marketplace.pickup_public_remaining(marketplace.assisted_pickup_slots)','3ee88c80b24b8fb7b11f8f1105a6b0022add288c74809720230d002f22dae6e9','0ba67bd2f311d8ef8ef336c9a631e624f6420af4151f4dcbbf83fa9d5bfc1158'),
('marketplace.propagate_city_commercial_wholesale_lot_hold()','32fb4a381bf3ad63f95a0f9a8c6ebbf45d13d8cc693c78c1a47f9752e40e30d0','166479ae39cd32b58812b109e7d492a56694887fed0cc141f1b4372745061feb'),
('marketplace.propagate_return_lot_hold()','4cfb25d062ede78837c2a4bdbf87729c2331f626e579d566addad7f611f796a8','d9f534126a5071d491e283b332b2f804d02b700bb7e26b965ba13d210683a4f4'),
('marketplace.propagate_transfer_lot_hold()','71c8e4efb4f079968be9e5f28175ba89004152d63967433da62459a915b8e765','e3f0665520531eeb804722d282c496c72cc3c4ce886613baf0e2e592c02e4ea5'),
('marketplace.read_city_commercial_launch_receipt_template(uuid,text)','408764511d2c79c1cddafab51fb17369a3de68af73069eeea632b4228a82e49e','9378d5139cb458e37e7d4f76efd1f50cbd7466e8d4b2dfb1f796d27fbaadd362'),
('marketplace.read_my_city_commercial_cancel(uuid)','47825b838d0337a069c80b75845a2fd9d3a9debfa16d5dad4b68be000341ea5c','fc65b74ee7d9eb646b50674036ef530afa19e85fa42a660f47175924fbec68ba'),
('marketplace.read_my_city_commercial_pickup_quote(uuid,uuid,integer)','be042209b1ab049f0f33d2bea034acba1de77c7ee442f0914bf9ca05b7e8972c','befc366fd53765bbba0003336e83a21a4fae36a2ec93c6597dc6bdb10d1a1314'),
('marketplace.reject_city_commercial_checkout_rewrite()','23f6a2d1e9989bf441e0466e479cef93c5c2fd0b6d4294d8f2fc30d77023a409','ba744da73a2d65d257212ec55ddbb581e9abff9e5e1991f4455049e19e859137'),
('marketplace.reject_city_commercial_history_rewrite()','8745b627cc43c3346e857a2e0ebb374d57a93f4ea2a7c0bbb4057076ef064c25','aec9b3bd5e3c4a1e7682953728e11d70f0cabebe59d20b0a29f4750c3cb26923'),
('marketplace.reject_sandbox_journal_rewrite()','f838b98faf206ac3bc38deb94a7830ff44da58528a404e719935239fe4351701','5355b457cce1b7ed4303171ecebe23de1b30d18b08a880955a1f47ea56dc3a67'),
('marketplace.request_my_city_commercial_cancel(uuid,uuid,text,boolean)','7dc753c92bddb0e0694e4b82dc2114237cd311914ad708f924dd498c53d936c6','5491f634f471e6e7ac0a740f95d005ac05f90514e622c84755c656470140f063'),
('marketplace.reserve_order_line_stock_at_location(uuid,uuid,integer,uuid)','c516e619ef42aa1dac43ef240e6bb866500cd73abb242faac71ad89a9919240f','e2b2a53a00348784ba16f59f2720a10fe4c0baa74093c542201e453cd5166f71'),
('marketplace.restore_assisted_pickup_capacity()','e1b12471524cef45595fc1b0f7f2e77abc7ab5bb7d8e3bb65fcef17bb685817e','e5bfc4aecb8d91436647b7cc00be0da026b6b49b45ec1239b3dde3b4885c87eb'),
('marketplace.restore_unconsumed_stock_hold(uuid,text,uuid)','4e5a53b69a6a1c63cbb78bf2916372fa9ad405a876b0b0d8ec9a3de3b7d3c1ed','dc83814ec39ced3e07c57fb5c5e4e7e1f40f138d54bd274b8c8e8ea8435f89ba'),
('marketplace.snapshot_city_commercial_retail_order()','bb1e71f46b27350a429b290c9b3f19fcc8bd8e78216c82819c36e43ce6960d3d','60c6a344632370fc64ecee38e490a819f95edb349c0ed813e37e4bc3919397f2'),
('marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)','f4d70e86462b54792758805ea71863ee5adb124af049a1ebde2a385614757ee0','000ec0778c5d260afeca367ef95106be6c425b47997ead908f01fa80a6e16baf')) AS x(sig,def_sha,body_sha) LOOP
 IF to_regprocedure(v_entry.sig) IS NULL OR encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v_entry.sig)),'UTF8')),'hex') IS DISTINCT FROM v_entry.def_sha
 OR (SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') FROM pg_proc p WHERE p.oid=to_regprocedure(v_entry.sig)) IS DISTINCT FROM v_entry.body_sha
 THEN RAISE EXCEPTION '0206 exact closure source drift %',v_entry.sig; END IF;
 END LOOP;
 FOR v_entry IN SELECT * FROM (VALUES ('order_events','order_events_customer_or_seller_read','0d0935cfa0708ad344ee06ecc9067b8c566f93127bcf42726c153971c75f372c','SELECT','PERMISSIVE'),
('order_lines','order_lines_customer_or_seller_read','52e85c79f7abe59546b1758215586ac70237659dc7fca23cf23978a5106d0bf8','SELECT','PERMISSIVE'),
('orders','orders_customer_or_seller_read','c8bd20b0971c5147a090e51849a9445f52837eebe1343918dec3d80533121d15','SELECT','PERMISSIVE')) AS x(tbl,pol,qual_sha,cmd_,permissive_) LOOP
 SELECT * INTO STRICT v_policy FROM pg_policies WHERE schemaname='marketplace' AND tablename=v_entry.tbl AND policyname=v_entry.pol;
 IF v_policy.roles::text<>'{authenticated}' OR v_policy.with_check IS NOT NULL OR v_policy.cmd IS DISTINCT FROM v_entry.cmd_ OR v_policy.permissive IS DISTINCT FROM v_entry.permissive_
 OR encode(sha256(convert_to(v_policy.qual,'UTF8')),'hex') IS DISTINCT FROM v_entry.qual_sha THEN RAISE EXCEPTION '0206 RLS source drift %',v_entry.pol; END IF;
 END LOOP;
END $exact_source$;
-- Distinct immutable-false cutover switch. Do not enable until ALL direct LIVE
-- paths and historic aftercare separately reviewed; this only gates six core methods.
CREATE FUNCTION gramsetu_actor_private.live_core_cutover_enabled() RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $fn$ SELECT false $fn$;
CREATE FUNCTION gramsetu_actor_private.assert_live_core_entry() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF gramsetu_actor_private.live_core_cutover_enabled() AND current_database()!~'^gramsetu_stock_test_[0-9a-f]{12}$'
 AND session_user NOT IN ('gs_live_customer_rpc','gs_live_seller_rpc') THEN RAISE EXCEPTION '0206 LIVE core server transport required' USING ERRCODE='42501'; END IF;
END $fn$;
-- Current helper verifies identity only (no nested resource check). Confirm
-- separately rechecks current original resource with existing-order semantics,
-- so final quote/checkout cap consumption does not undo valid commit.
CREATE FUNCTION gramsetu_actor_private.confirm_bound_nonadmission() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound(); b gramsetu_actor_private.binding:=gramsetu_actor_private.current_binding(); k text; rid text;
BEGIN
 k:=current_setting('gramsetu.live_resource_kind',true);rid:=current_setting('gramsetu.live_resource',true);
 IF NOT gramsetu_actor_private.resource_current(b.release_id,k,nullif(rid,'-')::uuid,false) THEN RAISE EXCEPTION '0206 final resource stale' USING ERRCODE='42501'; END IF;
 RETURN v_actor;
END $fn$;
-- Exact prior request readback only. No business mutation, canonical quote
-- recomputation or new quota. Never exposes hash/quote/other account row.
-- Try-lock avoids waiting on a same-request holder while this tx has release
-- share locks; unresolved concurrent request fails closed, readback later.
CREATE FUNCTION gramsetu_actor_private.read_exact_submit_replay(p_release uuid,p_actor uuid,p_request uuid,p_scope uuid,p_slot uuid,p_quantity integer,p_quote jsonb,p_proof text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,marketplace,pg_temp AS $fn$
DECLARE v_saved marketplace.city_commercial_checkout_orders; v_customer uuid;
BEGIN
 IF p_request IS NULL OR p_actor IS NULL OR p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quote IS NULL OR p_proof IS NULL
 THEN RAISE EXCEPTION '0206 request invalid' USING ERRCODE='22023'; END IF;
 IF gramsetu_actor_private.verify_bound() IS DISTINCT FROM p_actor OR gramsetu_actor_private.bound_release() IS DISTINCT FROM p_release
 THEN RAISE EXCEPTION '0206 replay actor/release denied' USING ERRCODE='42501'; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('gs-live-submit:'||p_actor::text||':'||p_request::text,0))
 THEN RAISE EXCEPTION '0206 request unresolved readback required' USING ERRCODE='55000'; END IF;
 SELECT id INTO v_customer FROM marketplace.customer_profiles WHERE user_id=p_actor;
 IF v_customer IS NULL THEN RAISE EXCEPTION '0206 buyer scope denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_saved FROM marketplace.city_commercial_checkout_orders WHERE customer_profile_id=v_customer AND request_id=p_request FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF v_saved.mode<>'live' OR v_saved.offer_scope_id<>p_scope OR v_saved.pickup_slot_id<>p_slot OR v_saved.quantity<>p_quantity
 OR v_saved.reviewed_quote IS DISTINCT FROM p_quote
 OR NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_orders lo WHERE lo.release_id=p_release AND lo.order_id=v_saved.order_id AND lo.offer_scope_id=p_scope)
 OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_plans pl WHERE pl.stock_reservation_id=v_saved.stock_reservation_id AND pl.customer_profile_id=v_customer AND pl.proof_sha256=p_proof)
 THEN RAISE EXCEPTION '0206 exact checkout conflicting replay' USING ERRCODE='22023'; END IF;
 RETURN v_saved.order_id;
END $fn$;
REVOKE ALL ON FUNCTION gramsetu_actor_private.live_core_cutover_enabled(),gramsetu_actor_private.assert_live_core_entry(),gramsetu_actor_private.confirm_bound_nonadmission(),gramsetu_actor_private.read_exact_submit_replay(uuid,uuid,uuid,uuid,uuid,integer,jsonb,text) FROM PUBLIC,anonymous,authenticated;
-- Existing canonical function owner may execute proof-only helper, not new
-- actor runtime or public roles. Schema USAGE remains private.
DO $owner_grant$ DECLARE v_owner name; BEGIN
 SELECT pg_get_userbyid(proowner) INTO STRICT v_owner FROM pg_proc WHERE oid='marketplace.current_auth_user_id()'::regprocedure;
 EXECUTE format('GRANT USAGE ON SCHEMA gramsetu_actor_private TO %I',v_owner);
 EXECUTE format('GRANT EXECUTE ON FUNCTION gramsetu_actor_private.verify_bound(text,text,uuid,jsonb),gramsetu_actor_private.assert_live_core_entry() TO %I',v_owner);
END $owner_grant$;
GRANT EXECUTE ON FUNCTION gramsetu_actor_private.read_exact_submit_replay(uuid,uuid,uuid,uuid,uuid,integer,jsonb,text),gramsetu_actor_private.resource_current(uuid,text,uuid,boolean) TO gs_live_actor_wrapper_owner;
GRANT CREATE ON SCHEMA gramsetu_actor_private TO gs_live_actor_proof_owner;
ALTER FUNCTION gramsetu_actor_private.confirm_bound_nonadmission() OWNER TO gs_live_actor_proof_owner;
REVOKE CREATE ON SCHEMA gramsetu_actor_private FROM gs_live_actor_proof_owner;
CREATE OR REPLACE FUNCTION marketplace.accept_city_commercial_pickup_order(p_order_id uuid, p_request_id uuid, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); o marketplace.orders; c marketplace.city_commercial_checkout_orders; prior marketplace.city_commercial_seller_acceptances;
BEGIN
 PERFORM gramsetu_actor_private.assert_live_core_entry();
 IF actor IS NULL OR p_order_id IS NULL OR p_request_id IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'commercial_seller_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT * INTO o FROM marketplace.orders WHERE id=p_order_id FOR UPDATE;
 SELECT * INTO c FROM marketplace.city_commercial_checkout_orders WHERE order_id=p_order_id FOR SHARE;
 IF NOT FOUND OR NOT marketplace.lock_city_commercial_seller_current(c.seller_organisation_id) OR EXISTS(SELECT 1 FROM marketplace.customer_profiles WHERE id=c.customer_profile_id AND user_id=actor) THEN RAISE EXCEPTION 'commercial_seller_scope_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM marketplace.organisation_members WHERE organisation_id=c.seller_organisation_id AND user_id=actor AND membership_status='ACTIVE' AND member_role IN ('OWNER','ADMIN','SELLER_OPERATOR') FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_seller_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM marketplace.city_commercial_seller_acceptances WHERE order_id=p_order_id;
 IF FOUND THEN IF prior.actor_user_id<>actor OR prior.confirmation_request_id<>p_request_id THEN RAISE EXCEPTION 'commercial_seller_confirmation_conflict' USING ERRCODE='22023'; END IF; RETURN p_order_id; END IF;
 IF o.order_status<>'ORDER_CREATED' OR NOT marketplace.city_commercial_checkout_is_current(p_order_id) THEN RAISE EXCEPTION 'commercial_seller_order_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_seller_acceptances(order_id,actor_user_id,confirmation_request_id) VALUES(p_order_id,actor,p_request_id);
 UPDATE marketplace.orders SET order_status='SELLER_ACCEPTED',updated_at=clock_timestamp() WHERE id=p_order_id AND order_status='ORDER_CREATED';
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(p_order_id,'ORDER_CREATED','SELLER_ACCEPTED',actor,'CITY_COMMERCIAL_SELLER_CONFIRMED');
 RETURN p_order_id;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.city_commercial_seller_order_read_allowed(p_order uuid, p_org uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
 SELECT marketplace.is_org_member(p_org) AND EXISTS(SELECT 1 FROM marketplace.orders WHERE id=p_order AND seller_organisation_id=p_org)
 AND (NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_order_responsibilities WHERE order_id=p_order) OR EXISTS(SELECT 1 FROM marketplace.city_commercial_retail_order_responsibilities r JOIN marketplace.city_commercial_retail_offer_bindings b ON b.offer_scope_id=r.offer_scope_id JOIN marketplace.organisation_members m ON m.id=b.seller_operator_member_id WHERE r.order_id=p_order AND m.user_id=marketplace.current_auth_user_id() AND m.organisation_id=p_org AND m.membership_status='ACTIVE' AND m.member_role='SELLER_OPERATOR'))
$function$;
CREATE OR REPLACE FUNCTION marketplace.current_auth_user_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'marketplace', 'auth', 'pg_temp'
AS $function$
 SELECT CASE WHEN session_user IN ('gs_live_customer_rpc','gs_live_seller_rpc') THEN gramsetu_actor_private.verify_bound() ELSE auth.uid() END
$function$;
CREATE OR REPLACE FUNCTION marketplace.has_platform_role(p_role text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'marketplace', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM marketplace.platform_roles r
    WHERE r.user_id = marketplace.current_auth_user_id()
      AND r.platform_role = p_role
      AND r.revoked_at IS NULL
  )
$function$;
CREATE OR REPLACE FUNCTION marketplace.is_org_member(p_org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'marketplace', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM marketplace.organisation_members m
    WHERE m.organisation_id = p_org_id
      AND m.user_id = marketplace.current_auth_user_id()
      AND m.membership_status = 'ACTIVE'
  )
$function$;
CREATE OR REPLACE FUNCTION marketplace.list_my_city_commercial_orders(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id();result jsonb;
BEGIN
 PERFORM gramsetu_actor_private.assert_live_core_entry();
 IF actor IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 -- Historical receipts remain owner-readable even when a sales capability is suspended. No proof or payment provider token.
 SELECT coalesce(jsonb_agg(to_jsonb(work) ORDER BY created_at DESC,order_id),'[]'::jsonb) INTO result FROM (
 SELECT o.id AS order_id,o.order_number,o.order_status,o.created_at,o.currency,c.amount_minor,c.quantity,
 c.reviewed_quote->>'product_name' AS product_name,c.reviewed_quote->>'seller_name' AS seller_name,c.reviewed_quote->>'pickup_site_name' AS pickup_site_name,
 c.reviewed_quote->>'opens_at' AS opens_at,c.reviewed_quote->>'closes_at' AS closes_at,c.eligible_until,
 o.seller_organisation_id AS seller_of_record_id, c.reviewed_quote->>'sale_model' AS sale_model,c.mode,
 coalesce(p.payment_status,'NOT_STARTED') AS payment_status,
 (o.order_status IN ('PAYMENT_PENDING','PACKED') AND p.payment_status='CAPTURED' AND c.eligible_until>statement_timestamp()) AS proof_reissue_possible
 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles buyer ON buyer.id=c.customer_profile_id AND buyer.user_id=actor
 LEFT JOIN LATERAL(SELECT payment_status FROM marketplace.payments WHERE order_id=o.id AND payment_provider='RAZORPAY' ORDER BY created_at DESC,id LIMIT 1) p ON true
 WHERE o.customer_profile_id=buyer.id ORDER BY o.created_at DESC,o.id LIMIT p_limit) work;
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_cancel(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id(); result jsonb;
BEGIN
 PERFORM gramsetu_actor_private.assert_live_core_entry();
 IF actor IS NULL THEN RAISE EXCEPTION 'commercial_cancel_owner_required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.order_id=p_order AND b.user_id=actor)
 THEN RAISE EXCEPTION 'commercial_cancel_owner_required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('orderId',r.order_id,'status',CASE WHEN c.order_id IS NULL THEN 'CANCEL_REQUESTED' ELSE 'CANCELLED' END,
  'reason',r.reason_code,'requestedAt',r.requested_at,'paymentDisposition',COALESCE(c.disposition,'REVIEW_REQUIRED'))
 INTO result FROM marketplace.city_commercial_cancellation_requests r LEFT JOIN marketplace.city_commercial_cancellation_completions c ON c.order_id=r.order_id WHERE r.order_id=p_order;
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.read_my_city_commercial_pickup_quote(p_scope uuid, p_slot uuid, p_quantity integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE buyer uuid; q jsonb;
BEGIN
 PERFORM gramsetu_actor_private.assert_live_core_entry();
 SELECT id INTO buyer FROM marketplace.customer_profiles WHERE user_id=marketplace.current_auth_user_id();
 IF buyer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(buyer) THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 q:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,p_quantity);
 IF q IS NULL THEN RAISE EXCEPTION 'commercial_pickup_offer_unavailable' USING ERRCODE='55000'; END IF;
 RETURN q;
END $function$;
CREATE OR REPLACE FUNCTION marketplace.request_my_city_commercial_cancel(p_order uuid, p_request uuid, p_reason text, p_confirmed boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE actor uuid:=marketplace.current_auth_user_id();o marketplace.orders;r marketplace.city_commercial_cancellation_requests;
BEGIN
 PERFORM gramsetu_actor_private.assert_live_core_entry();
 IF actor IS NULL OR p_order IS NULL OR p_request IS NULL OR p_reason IS NULL OR p_reason NOT IN('CHANGED_MIND','DUPLICATE_ORDER','OTHER') OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'commercial_cancel_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT customer_order.* INTO o FROM marketplace.orders customer_order JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=customer_order.id AND c.customer_profile_id=customer_order.customer_profile_id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id AND b.user_id=actor
 WHERE customer_order.id=p_order FOR UPDATE OF customer_order;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_cancel_owner_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM marketplace.city_commercial_cancellation_requests WHERE order_id=o.id;
 IF FOUND THEN
  IF r.request_id<>p_request OR r.buyer_user_id<>actor OR r.reason_code<>p_reason THEN RAISE EXCEPTION 'commercial_cancel_conflicting_replay' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM marketplace.city_commercial_cancellation_completions WHERE order_id=o.id) THEN RETURN 'CANCELLED'; END IF;
  RETURN marketplace.finish_city_commercial_cancel(o.id,NULL,actor);
 END IF;
 IF o.order_status NOT IN('ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING') OR EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=o.id)
 THEN RAISE EXCEPTION 'commercial_cancel_after_packing_denied' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.city_commercial_cancellation_requests(order_id,request_id,buyer_user_id,prior_order_status,reason_code) VALUES(o.id,p_request,actor,o.order_status,p_reason);
 UPDATE marketplace.orders SET order_status='CANCEL_REQUESTED',updated_at=clock_timestamp() WHERE id=o.id;
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(o.id,o.order_status,'CANCEL_REQUESTED',actor,'COMMERCIAL_BUYER_CANCEL_REQUEST');
 RETURN marketplace.finish_city_commercial_cancel(o.id,NULL,actor);
END $function$;
CREATE OR REPLACE FUNCTION marketplace.submit_my_city_commercial_pickup(p_request_id uuid, p_scope uuid, p_slot uuid, p_quantity integer, p_reviewed_quote jsonb, p_proof_sha256 text, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'marketplace', 'pg_temp'
AS $function$
DECLARE customer uuid; v_scope marketplace.city_commercial_offer_scopes; saved marketplace.city_commercial_checkout_orders;
  v_q jsonb; v_order uuid; v_line uuid; v_assignment uuid; v_lot uuid; v_plan marketplace.assisted_pickup_plans; v_end timestamptz; v_counter uuid; v_sku uuid; v_site uuid; v_seller uuid;
BEGIN
 PERFORM gramsetu_actor_private.assert_live_core_entry();
 IF p_request_id IS NULL OR p_scope IS NULL OR p_slot IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100 OR p_confirmed IS DISTINCT FROM true
 OR jsonb_typeof(p_reviewed_quote) IS DISTINCT FROM 'object' OR p_proof_sha256 IS NULL OR p_proof_sha256!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'commercial_pickup_confirmation_required' USING ERRCODE='22023'; END IF;
 SELECT id INTO customer FROM marketplace.customer_profiles WHERE user_id=marketplace.current_auth_user_id();
 IF customer IS NULL OR NOT marketplace.lock_city_commercial_buyer_current(customer) THEN RAISE EXCEPTION 'commercial_buyer_scope_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO saved FROM marketplace.city_commercial_checkout_orders WHERE customer_profile_id=customer AND request_id=p_request_id;
 IF FOUND THEN
  IF saved.offer_scope_id<>p_scope OR saved.pickup_slot_id<>p_slot OR saved.quantity<>p_quantity OR saved.reviewed_quote IS DISTINCT FROM p_reviewed_quote OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=saved.stock_reservation_id AND proof_sha256=p_proof_sha256) THEN RAISE EXCEPTION 'commercial_checkout_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN saved.order_id;
 END IF;
 v_q:=marketplace.city_commercial_pickup_quote(p_scope,p_slot,p_quantity);
 IF v_q IS NULL OR v_q IS DISTINCT FROM p_reviewed_quote THEN RAISE EXCEPTION 'commercial_pickup_quote_changed' USING ERRCODE='55000'; END IF;
 SELECT * INTO v_scope FROM marketplace.city_commercial_offer_scopes WHERE id=p_scope FOR SHARE;
 SELECT user_id INTO v_counter FROM marketplace.organisation_members WHERE id=v_scope.counter_member_id FOR SHARE;
 v_sku:=(v_q->>'sku_id')::uuid;v_site:=(v_q->>'pickup_location_id')::uuid;v_seller:=(v_q->>'seller_id')::uuid;
 IF EXISTS(SELECT 1 FROM marketplace.organisation_members WHERE organisation_id=v_seller AND user_id=marketplace.current_auth_user_id() AND membership_status='ACTIVE') OR v_counter=marketplace.current_auth_user_id() THEN RAISE EXCEPTION 'commercial_checkout_actor_separation' USING ERRCODE='42501'; END IF;
 -- One canonical order anchor serializes duplicate customer/request submissions. Conflict path rechecks exact saved proof and price.
 INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,currency,subtotal,tax_total,delivery_fee,grand_total,order_status,idempotency_key)
 VALUES('GS-CITY-'||customer||'-'||p_request_id,customer,v_seller,jsonb_build_object('fulfilment','PICKUP','pickup_location_id',v_site),'INR',
 (v_q->>'subtotal_minor')::numeric/100,(v_q->>'tax_minor')::numeric/100,(v_q->>'pickup_fee_minor')::numeric/100,(v_q->>'total_minor')::numeric/100,'ORDER_CREATED','city-commercial:'||customer||':'||p_request_id)
 ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO v_order;
 IF v_order IS NULL THEN
  SELECT * INTO saved FROM marketplace.city_commercial_checkout_orders WHERE customer_profile_id=customer AND request_id=p_request_id;
  IF NOT FOUND OR saved.offer_scope_id<>p_scope OR saved.pickup_slot_id<>p_slot OR saved.quantity<>p_quantity OR saved.reviewed_quote IS DISTINCT FROM p_reviewed_quote OR NOT EXISTS(SELECT 1 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=saved.stock_reservation_id AND proof_sha256=p_proof_sha256) THEN RAISE EXCEPTION 'commercial_checkout_conflicting_replay' USING ERRCODE='22023'; END IF;
  RETURN saved.order_id;
 END IF;
 PERFORM 1 FROM marketplace.assisted_pickup_slots WHERE id=p_slot AND pickup_location_id=v_site AND slot_status='OPEN' AND marketplace.pickup_public_remaining(assisted_pickup_slots)>0 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'commercial_pickup_slot_unavailable' USING ERRCODE='55000'; END IF;
 SELECT lot.id INTO v_lot FROM marketplace.inventory_lots lot JOIN marketplace.fulfilment_handling_policies h ON h.product_sku_id=lot.product_sku_id
 WHERE lot.organisation_id=v_seller AND lot.product_sku_id=v_sku AND lot.inventory_location_id=v_site AND lot.lot_status='AVAILABLE' AND lot.quantity_available>=p_quantity AND lot.quantity_available<>'NaN'::numeric AND marketplace.city_commercial_lot_is_current(lot.id,p_scope,p_quantity)
 AND h.verification_status='VERIFIED' AND h.handling_class='AMBIENT' AND (NOT h.requires_lot_expiry OR lot.expires_on IS NOT NULL) AND (lot.expires_on IS NULL OR lot.expires_on>((clock_timestamp()+interval '30 minutes') AT TIME ZONE 'Asia/Kolkata')::date)
 ORDER BY lot.expires_on NULLS LAST,lot.id LIMIT 1 FOR UPDATE OF lot;
 IF NOT FOUND OR marketplace.city_commercial_pickup_quote(p_scope,p_slot,p_quantity) IS DISTINCT FROM v_q THEN RAISE EXCEPTION 'commercial_pickup_stock_or_terms_changed' USING ERRCODE='55000'; END IF;
 SELECT LEAST(closes_at,v_scope.valid_until,clock_timestamp()+interval '30 minutes') INTO v_end FROM marketplace.assisted_pickup_slots WHERE id=p_slot;
 IF v_end<=clock_timestamp()+interval '1 minute' THEN RAISE EXCEPTION 'commercial_pickup_window_unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO marketplace.order_lines(order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,tax_snapshot,line_total)
 VALUES(v_order,v_sku,v_scope.listing_id,v_q->>'product_name',v_q->>'sku_code',p_quantity,(v_q->>'unit_price_minor')::numeric/100,(v_q->>'tax_minor')::numeric/100,((v_q->>'subtotal_minor')::numeric+(v_q->>'tax_minor')::numeric)/100) RETURNING id INTO v_line;
 INSERT INTO marketplace.partner_assignments(partner_profile_id,order_id,assignment_type,assignment_status) VALUES((v_q->>'pickup_partner_id')::uuid,v_order,'PICKUP','ACCEPTED') RETURNING id INTO v_assignment;
 v_plan:=marketplace.allocate_partner_pickup(v_line,v_lot,v_scope.pickup_approval_id,v_assignment,v_site,v_counter,p_proof_sha256,v_end,30,p_slot);
 SELECT LEAST(v_end,held_until) INTO v_end FROM marketplace.stock_reservations WHERE id=v_plan.stock_reservation_id;
 INSERT INTO marketplace.city_commercial_checkout_orders(order_id,customer_profile_id,request_id,offer_scope_id,listing_id,seller_organisation_id,pickup_approval_id,pickup_slot_id,pickup_location_id,pickup_partner_id,route_id,quantity,reviewed_quote,merchant_scope_id,mode,amount_minor,eligible_until,stock_reservation_id)
 VALUES(v_order,customer,p_request_id,p_scope,v_scope.listing_id,v_seller,v_scope.pickup_approval_id,p_slot,v_site,(v_q->>'pickup_partner_id')::uuid,v_scope.route_id,p_quantity,v_q,v_scope.merchant_scope_id,v_scope.mode,(v_q->>'total_minor')::bigint,v_end,v_plan.stock_reservation_id);
 INSERT INTO marketplace.order_events(order_id,previous_status,next_status,actor_user_id,event_note) VALUES(v_order,NULL,'ORDER_CREATED',marketplace.current_auth_user_id(),'CITY_COMMERCIAL_BUYER_CONFIRMED');
 RETURN v_order;
END $function$;
ALTER POLICY "order_events_customer_or_seller_read" ON marketplace."order_events" USING ((EXISTS ( SELECT 1
   FROM marketplace.orders o
  WHERE ((o.id = order_events.order_id) AND ((EXISTS ( SELECT 1
           FROM marketplace.customer_profiles c
          WHERE ((c.id = o.customer_profile_id) AND (c.user_id = marketplace.current_auth_user_id())))) OR marketplace.city_commercial_seller_order_read_allowed(o.id, o.seller_organisation_id))))));
ALTER POLICY "order_lines_customer_or_seller_read" ON marketplace."order_lines" USING ((EXISTS ( SELECT 1
   FROM marketplace.orders o
  WHERE ((o.id = order_lines.order_id) AND ((EXISTS ( SELECT 1
           FROM marketplace.customer_profiles c
          WHERE ((c.id = o.customer_profile_id) AND (c.user_id = marketplace.current_auth_user_id())))) OR marketplace.city_commercial_seller_order_read_allowed(o.id, o.seller_organisation_id))))));
ALTER POLICY "orders_customer_or_seller_read" ON marketplace."orders" USING (((EXISTS ( SELECT 1
   FROM marketplace.customer_profiles c
  WHERE ((c.id = orders.customer_profile_id) AND (c.user_id = marketplace.current_auth_user_id())))) OR marketplace.city_commercial_seller_order_read_allowed(id, seller_organisation_id) OR marketplace.has_platform_role('SUPPORT'::text)));
CREATE OR REPLACE FUNCTION gramsetu_actor_private.verify_bound(p_route text DEFAULT NULL::text, p_kind text DEFAULT NULL::text, p_resource uuid DEFAULT NULL::uuid, p_args jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE b gramsetu_actor_private.binding:=gramsetu_actor_private.current_binding(); actor text; sid text; route text; kind text; resource text; arg_hash text; expiry text; proof text; expected bytea; msg text; now_sec bigint;
BEGIN
 actor:=current_setting('gramsetu.live_actor',true);sid:=current_setting('gramsetu.live_session_sha',true);route:=current_setting('gramsetu.live_route',true);
 kind:=current_setting('gramsetu.live_resource_kind',true);resource:=current_setting('gramsetu.live_resource',true);arg_hash:=current_setting('gramsetu.live_args_sha',true);
 expiry:=current_setting('gramsetu.live_expiry',true);proof:=current_setting('gramsetu.live_proof',true);
 IF actor IS NULL OR actor!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' OR sid IS NULL OR sid!~'^[a-f0-9]{64}$'
 OR route IS NULL OR NOT ((b.lane='gs_live_customer_rpc' AND ((route='list_my_city_commercial_orders' AND kind='scoped_list' AND resource='-')
 OR (route IN('read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup') AND kind='offer')
 OR (route IN('read_my_city_commercial_cancel','request_my_city_commercial_cancel') AND kind='order')))
 OR (b.lane='gs_live_seller_rpc' AND route='accept_city_commercial_pickup_order' AND kind='order'))
 OR kind IS NULL OR resource IS NULL OR (kind<>'scoped_list' AND resource!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')
 OR arg_hash IS NULL OR arg_hash!~'^[a-f0-9]{64}$' OR expiry IS NULL OR expiry!~'^[0-9]{10}$' OR proof IS NULL OR proof!~'^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION '0205 proof required' USING ERRCODE='42501'; END IF;
 now_sec:=floor(extract(epoch FROM clock_timestamp()));IF expiry::bigint<=now_sec OR expiry::bigint>now_sec+20 THEN RAISE EXCEPTION '0205 proof expiry' USING ERRCODE='42501';END IF;
 msg:='GS-LIVE-ACTOR-v2|'||b.deployment_id||'|'||b.project_id||'|'||b.branch_id||'|'||b.database_name||'|'||b.release_id::text||'|'||b.lane||'|'||b.key_id||'|'||b.transport_review_sha256||'|'||b.role_review_sha256||'|'||b.allowlist_sha256||'|'||pg_current_xact_id()::text||'|'||pg_backend_pid()::text||'|'||sid||'|'||actor||'|'||route||'|'||kind||'|'||resource||'|'||arg_hash||'|'||expiry;
 expected:=gramsetu_actor_crypto.hmac(convert_to(msg,'UTF8'),b.key_material,'sha256');
 IF gramsetu_actor_crypto.digest(expected,'sha256')<>gramsetu_actor_crypto.digest(decode(proof,'hex'),'sha256') THEN RAISE EXCEPTION '0205 MAC denied' USING ERRCODE='42501';END IF;
 IF p_route IS NOT NULL AND (jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(gramsetu_actor_private.canonical_arg(p_args))>16384 OR route IS DISTINCT FROM p_route OR kind IS DISTINCT FROM p_kind OR resource IS DISTINCT FROM coalesce(p_resource::text,'-')
    OR arg_hash IS DISTINCT FROM encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(p_args),'UTF8')),'hex'))
 THEN RAISE EXCEPTION '0205 route/args denied' USING ERRCODE='42501';END IF;
 IF p_route IS NOT NULL AND NOT gramsetu_actor_private.resource_current(b.release_id,kind,nullif(resource,'-')::uuid,p_route='read_my_city_commercial_pickup_quote') THEN RAISE EXCEPTION '0205 resource outside release' USING ERRCODE='42501'; END IF;
 RETURN actor::uuid;
END $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_runtime.confirm_actor()
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ SELECT gramsetu_actor_private.confirm_bound_nonadmission() $function$;
CREATE OR REPLACE FUNCTION gramsetu_actor_runtime.submit_my_city_commercial_pickup(p_request_id uuid, p_scope uuid, p_slot uuid, p_quantity integer, p_reviewed_quote jsonb, p_proof_sha256 text, p_confirmed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE v_actor uuid:=gramsetu_actor_private.verify_bound('submit_my_city_commercial_pickup','offer',p_scope,jsonb_build_object('p_request_id',p_request_id,'p_scope',p_scope,'p_slot',p_slot,'p_quantity',p_quantity,'p_reviewed_quote',p_reviewed_quote,'p_proof_sha256',p_proof_sha256,'p_confirmed',p_confirmed)); v_order uuid;
BEGIN
 -- Even if future registry/closure were misconfigured, unchanged canonical
 -- identity must agree with provider-verified actor before a business call.
 IF marketplace.current_auth_user_id() IS DISTINCT FROM v_actor THEN RAISE EXCEPTION '0205 canonical actor wiring not reviewed' USING ERRCODE='42501'; END IF;
 IF p_confirmed IS DISTINCT FROM true OR p_quantity NOT BETWEEN 1 AND 100 OR p_reviewed_quote->>'mode' IS DISTINCT FROM 'live' THEN RAISE EXCEPTION '0205 live quote required' USING ERRCODE='42501';END IF;
 v_order:=gramsetu_actor_private.read_exact_submit_replay(gramsetu_actor_private.bound_release(),v_actor,p_request_id,p_scope,p_slot,p_quantity,p_reviewed_quote,p_proof_sha256);
 IF v_order IS NOT NULL THEN RETURN v_order; END IF;
 IF NOT gramsetu_actor_private.resource_current(gramsetu_actor_private.bound_release(),'offer',p_scope,true) THEN RAISE EXCEPTION '0206 new admission denied' USING ERRCODE='42501'; END IF;
 v_order:=marketplace.submit_my_city_commercial_pickup(p_request_id,p_scope,p_slot,p_quantity,p_reviewed_quote,p_proof_sha256,p_confirmed);
 IF NOT gramsetu_actor_private.submitted_order_current(gramsetu_actor_private.bound_release(),v_order,p_scope,v_actor) THEN RAISE EXCEPTION '0205 submitted order scope denied' USING ERRCODE='42501';END IF;
 RETURN v_order;
END $function$;
DO $closed$ BEGIN
 IF gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_actor_private.live_core_cutover_enabled() OR EXISTS(SELECT 1 FROM gramsetu_actor_private.binding)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('gs_live_customer_rpc','gs_live_seller_rpc') AND rolcanlogin)
 THEN RAISE EXCEPTION '0206 remains closed'; END IF;
END $closed$;
COMMIT;
