"""Reproducible exact-source static rich-shell review archive, never a deployment.
No enabled build, server code, private artifacts, images or credentials.
"""
import argparse, hashlib, json, pathlib, re, subprocess, zipfile
HERE=pathlib.Path(__file__).resolve().parent
IMPORT=re.compile(r"""(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\./[^'"\n]+)['"]""")
CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'"
def need(ok,reason):
    if not ok:raise ValueError(reason)
def h(b):return hashlib.sha256(b).hexdigest()

CLOSED_FLAGS=frozenset({
    'RICH_CITY_BATCH_FULL_RETURN_UI_BUILD',
    'RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD',
    'RICH_CITY_BATCH_TEST_UI_BUILD',
    'RICH_CITY_HOME_COD_TEST_UI_BUILD',
    'RICH_CITY_HOME_BUYER_WRITE_UI_BUILD',
    'RICH_CITY_HOME_STAFF_WRITE_UI_BUILD',
    'RICH_CITY_FRANCHISE_TITLE_UI_BUILD',
    'RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD',
    'RICH_CITY_HOME_READ_UI_BUILD',
    'RICH_CITY_CENTER_CASH_UI_BUILD',
    'RICH_CITY_CENTER_CASH_RECOVERY_UI_BUILD',
    'RICH_CITY_AFTERCARE_UI_BUILD',
    'RICH_CITY_BUILD',
    'RICH_CITY_CATALOGUE_ACTION_UI_BUILD',
    'RICH_CITY_CATALOGUE_STOCK_BUILD',
    'RICH_CITY_COLLECTION_UI_BUILD',
    'RICH_CITY_COMPLAINT_PHOTO_UI_BUILD',
    'RICH_CITY_LEGACY_METADATA_UI_BUILD',
    'RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD',
    'RICH_CITY_MEDIA_METADATA_UI_BUILD',
    'RICH_CITY_OPS_AI_UI_BUILD',
    'RICH_CITY_OPS_AUDIT_UI_BUILD',
    'RICH_CITY_OPS_HEALTH_UI_BUILD',
    'RICH_CITY_OPS_SYSTEM_UI_BUILD',
    'RICH_CITY_OPS_UI_BUILD',
    'RICH_CITY_OPS_WORK_UI_BUILD',
    'RICH_CITY_PACKET_UI_BUILD',
    'RICH_CITY_REFUND_UI_BUILD',
    'RICH_CITY_SAVED_ADDRESS_UI_BUILD',
    'RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD',
    'RICH_CITY_PENDING_ADDRESS_STATUS_UI_BUILD',
    'RICH_CITY_MIXED_BAG_REVIEW_TEST_UI_BUILD',
    'RICH_CITY_MIXED_ATOMIC_TEST_UI_BUILD',
    'RICH_CITY_MIXED_PAYABLE_TEST_UI_BUILD',
    'RICH_CITY_STATEMENT_UI_BUILD',
    'RICH_CITY_SLOT_REPLACEMENT_UI_BUILD',
    'RICH_CITY_TRAINING_PRACTICE_BUILD',
    'RICH_CITY_TRAINING_RECEIPT_UI_BUILD',
    'RICH_CITY_WISHLIST_UI_BUILD',
    'RICH_CITY_MIXED_NATIVE_V2_UI_BUILD',
    'RICH_CITY_POS_REVIEW_UI_BUILD',
    'RICH_CITY_OFFER_PREVIEW_UI_BUILD',
    'RICH_CITY_REVERSE_COST_READ_UI_BUILD',
})
def verify_closed_flags(rich):
    code='\n'.join(line.strip() for line in rich.splitlines() if line.strip() and not line.lstrip().startswith('//'))
    need(all(re.fullmatch(r'export const RICH_CITY_[A-Z0-9_]+\s*=\s*null;',line) for line in code.splitlines()),'unexpected rich build code')
    declarations=re.findall(r'^export const (RICH_CITY_[A-Z0-9_]+)\s*=\s*([^;]+);$',code,re.M)
    need(len(declarations)==len(CLOSED_FLAGS) and {n for n,_ in declarations}==CLOSED_FLAGS and all(v.strip()=='null' for _,v in declarations),'rich build not exactly closed')

def build(repo,sha,out):
    repo=pathlib.Path(repo);out=pathlib.Path(out)
    need(re.fullmatch('[a-f0-9]{40}',sha or ''),'exact source SHA required')
    need(not out.exists(),'new archive path required')
    git=lambda *a:subprocess.check_output(['git','-C',str(repo),*a])
    need(git('rev-parse','--verify',sha+'^{commit}').decode().strip()==sha,'source SHA mismatch')
    spec_bytes=(HERE/'rich-city-closed-source-allowlist-v6-1.json').read_bytes()
    spec=json.loads(spec_bytes)
    need(set(spec)=={'version','entry','modules','assets','legacy_dynamic_import_sha256'},'unexpected inventory fields')
    need(spec.get('version')=='GS_RICH_CLOSED_REVIEW_V6_1' and spec.get('entry')=='rich-city-entry.js','unexpected review inventory version/entry')
    modules=set(spec['modules']);assets=set(spec['assets']);names=modules|assets
    need(len(modules)==140 and len(assets)==14 and len(names)==154,'V6.1 explicit inventory count changed')
    need(len(modules)==len(spec['modules']) and len(assets)==len(spec['assets']) and not modules&assets,'nonunique allowlist')
    need(all(re.fullmatch('[a-zA-Z0-9_.-]+',n) for n in names) and all(n.endswith(('.js','.mjs')) for n in modules),'invalid allowlisted path')
    source={}
    for name in sorted(names):
        path='gramsetu/marketplace/'+name
        tree=git('ls-tree',sha,'--',path).decode().split('\t',1)
        need(len(tree)==2 and tree[1].strip()==path and tree[0].split()[0] in ('100644','100755'),'missing, nonregular or redirected source: '+name)
        data=git('show',sha+':'+path)
        need(0<len(data)<=6*1024*1024,'source size denied: '+name)
        source[name]=data
    for n,digest in [('rich-pending-address-write.mjs','253544892bb8c8d035830123f15be135e51144269fa26483cda5fde3454fc46b'),('rich-pending-address-status.mjs','2e4e3a5889b05fb8f438ccf72279ce788ce39a2fd165ec14bb4dc3e4f2edb18a'),('rich-mixed-bag-review.mjs', '691b000c307d1ba9dad71395ba932bad3e0f7b6a5aab968a9753e68f5bc584af'),('rich-mixed-atomic-test.mjs', '4f142763621ad99df1572d194a4d2c9e5ac2c59574e94ce5472a235aca0b12df'),('rich-mixed-payable-test.mjs', 'b2b115dd06e67019bd561eca7f6880d8faeeb220ddd3e60c2108bae4e3923e36'), ('rich-mixed-native-v2.mjs', '36109c6f48fa10eb9d4a96341ca8f94a33b7cfd3de5543d99b9a1b9d74c794f1'), ('rich-pos-reviewed-client.mjs', '4dbf335d810f98f264107a714d93df37517d4062e263e1ea4a1e9adb6dafb29b'), ('rich-offer-preview.mjs', '2aa0cbbea4352824bda9fa3eab6575bf00ed02ca4af6e3f8d7d3b7552e27a1cd'), ('rich-reverse-cost-read.mjs', '4ccf2fdbca4507fd0a6b732ac6bc4b14875c2ce19ec650309a1d6d6520d0c6ae'), ('city-commercial-support.js', '5fee6b91d41ecdbd1b5ef140739083a0eda985a6c17a0d7401b62084d9cbc69c')]:
        need(n in source and h(source[n])==digest,'dormant exact reviewed component drift: '+n)
    # Existing backend dynamic SDK import remains dormant: require exact pinned bytes.
    for n in modules:
        t=source[n].decode()
        dynamic=re.findall(r'\bimport\s*\(([^)\n]+)\)',t)
        if n=='backend.js':
            need(dynamic==['SDK_URL'] and h(source[n])==spec['legacy_dynamic_import_sha256'],'legacy SDK import source drift')
        else:
            need(all((v.strip()[0:1] in (chr(34),chr(39)) and v.strip()[-1:]==v.strip()[0:1] and v.strip()[1:3]=='./' and re.fullmatch('[A-Za-z0-9_.-]+',v.strip()[3:-1])) for v in dynamic),'unreviewed dynamic import '+n)
        for decl in re.finditer(r"^\s*(?:import\s+[\w*{},\s]+?\sfrom\s*|export\s+(?:\{[^}]*\}|\*(?:\s+as\s+\w+)?)\s+from\s*)([\'\"])([^\'\"]+)\1",t,re.M):
            need(re.fullmatch(r'\./[A-Za-z0-9_.-]+',decl.group(2)),'unreviewed static module specifier '+n)
        # Static module imports and re-exports are line-based in this reviewed inventory.
        for line in t.splitlines():
            if re.match(r'^\s*import\s',line) and ('from' in line or line.lstrip().startswith(('import '+chr(39),'import '+chr(34)))):
                need(bool(IMPORT.search(line)),'unreviewed static module specifier '+n)
    seen=set();todo=[spec['entry']]
    while todo:
        n=todo.pop()
        if n in seen:continue
        need(n in modules,'unreviewed local import '+n)
        seen.add(n);todo.extend(x[2:] for x in IMPORT.findall(source[n].decode()))
    need(seen==modules,'module inventory changed; independent allowlist review required')
    rich=source['rich-city-build.js'].decode()
    verify_closed_flags(rich)
    backend=source['backend.js'].decode()
    for n in ('DEPLOYED_STAGING_ORIGIN','HOSTED_P0_CONFIG','HOSTED_GAON_CONFIG','SHARED_HOSTED_BUILD','CITY_TESTER_BUILD'):
        need(re.search(r'^const '+n+r'\s*=\s*null;',backend,re.M),'legacy build not closed: '+n)
    # The closed review explicitly does not package media binaries or private
    # artifacts. Canonical public JSON discovery metadata is read-only.
    html=source['rich-city-index.html'].decode()
    need(html.count('<head>')==1 and 'rich-city-entry.js' in html and 'http-equiv="Content-Security-Policy"' not in html,'unexpected rich entry')
    files={n:b for n,b in source.items() if n!='rich-city-index.html'}
    # Prevent even speculative external preconnect from the local packet.
    html,removed=re.subn(r'^  <link rel="preconnect" href="https://fonts\.(?:googleapis|gstatic)\.com"(?: crossorigin)?>\n','',html,flags=re.M)
    need(removed==2,'unexpected font preconnect inventory')
    files['index.html']=html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+CSP+'">',1).encode()
    # Paths are explicit root-local; nothing from actor review, e2e, SQL,
    # provider, environment, or private artifact trees can enter the archive.
    manifest={'version':spec['version'],'source_sha':sha,'source_allowlist_sha256':h(spec_bytes),'assembly_tool_sha256':h(pathlib.Path(__file__).read_bytes()),'mode':'DEFAULT_CLOSED_REVIEW','production_ready':False,'deployable':False,'private_visual_supplement_included':False,'server_runtime_included':False,'external_connections_allowed':False,'same_origin_static_fetch_allowed':True,'policy_scope':'CSP restricts subresources; tested routes make no API or foreign request; not a general JS scanner or external-navigation sandbox','source_files':{n:h(b) for n,b in sorted(source.items())},'files':{n:h(b) for n,b in sorted(files.items())},'index_change':'CSP and two external font preconnect removals only; original rich-city-index.html renamed index.html','review_note':'Discovery and closed route review only; not operational or commercial acceptance.'}
    files['review-manifest.json']=(json.dumps(manifest,sort_keys=True,indent=2)+'\n').encode()
    with zipfile.ZipFile(out,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for n,b in sorted(files.items()):
            i=zipfile.ZipInfo('gramsetu/marketplace/'+n,date_time=(2026,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16;z.writestr(i,b,compresslevel=9)
    with zipfile.ZipFile(out) as z:
        need(z.namelist()==['gramsetu/marketplace/'+n for n in sorted(files)],'archive member mismatch')
        for n,b in files.items():need(h(z.read('gramsetu/marketplace/'+n))==h(b),'archive digest mismatch')
    return {'archive_sha256':h(out.read_bytes()),'source_count':len(source),'archive_members':len(files),'source_sha':sha,'mode':manifest['mode'],'production_ready':False}
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--repo',type=pathlib.Path,required=True);ap.add_argument('--sha',required=True);ap.add_argument('--out',type=pathlib.Path,required=True)
    a=ap.parse_args();print(json.dumps(build(a.repo,a.sha,a.out),sort_keys=True))
