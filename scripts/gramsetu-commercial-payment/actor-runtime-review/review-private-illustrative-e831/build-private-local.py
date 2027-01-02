"""Exact e831b7e V6 closed-source private loopback visual supplement. Not deployable."""
import argparse, copy, hashlib, importlib.util, io, json, pathlib, re, subprocess, zipfile
from PIL import Image
HERE=pathlib.Path(__file__).resolve().parent
COMMIT='e831b7e7349ef579995febafd7be7f6ea4dd79c2'
TREE='d2ce01dca169590d063713e0e9066b519e19ff0b'
P='gramsetu/marketplace/'
SOURCE={
 'product-image-manifest-v2.json':'ba020546c53826e397f6b832a67de214a2c858b6574088fff21a5ab26a733f39',
 'catalogue-v0.5.json':'18a52914c3c8acc586bf97536993ba7df0593deadedb9e6cdca38e779f8127c0',
 'experience.js':'ddb2135c5c853236017b7a5c2385d3374d6d0391006d0eadaa2aae9431926e7c',
 'rich-city-index.html':'c36e9fe77a6d418f962da2f87e1bdaef96c4eb03ca632c98ab537553b93ce9ba',
}
MARKER='PRIVATE_LOCAL_AI_ILLUSTRATION_ONLY'
OLD='''      var restrictedResearchImage=!!(richCity&&richCity.audience!=="protected"&&media&&(
        media.publication_scope!=="PUBLIC_REFERENCE_APPROVED"||media.public_reference_use_allowed!==true));'''
NEW='''      // PRIVATE LOCAL VISUAL REVIEW DERIVATIVE ONLY. Not a production/public grant.
      var localIllustrationReview=!!(richCity&&richCity.audience==="unavailable"&&
        location.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(location.hostname)&&media&&
        record.image_status==="AI_GENERATED_CONCEPT"&&record.image_kind==="AI_CONCEPT"&&
        media.publication_scope==="PRIVATE_LOCAL_AI_ILLUSTRATION_ONLY"&&
        media.provenance==="AI_GENERATED_CONCEPT"&&media.product_match_status==="CONCEPT_ONLY"&&
        media.commercial_use_allowed===false&&media.public_reference_use_allowed!==true&&
        media.source_product_id===productId&&media.url==="./product-images/"+productId+"-concept.webp");
      var restrictedResearchImage=!!(richCity&&richCity.audience!=="protected"&&media&&!localIllustrationReview&&(
        media.publication_scope!=="PUBLIC_REFERENCE_APPROVED"||media.public_reference_use_allowed!==true));'''
def h(b):return hashlib.sha256(b).hexdigest()
def need(ok,msg):
    if not ok:raise ValueError(msg)
def dump(v):return (json.dumps(v,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode()
def main():
    a=argparse.ArgumentParser();a.add_argument('--repo',type=pathlib.Path,required=True);a.add_argument('--out',type=pathlib.Path,required=True);a.add_argument('--private-loopback-only',action='store_true',required=True);a.add_argument('--browser-sample',action='store_true');a.add_argument('--audit-only',action='store_true');v=a.parse_args()
    r=v.repo.resolve();out=v.out.resolve();need(not out.exists(),'new owned output required')
    git=lambda *args:subprocess.check_output(['git','-C',str(r),*args])
    need(git('rev-parse',COMMIT+'^{tree}').decode().strip()==TREE,'exact tree mismatch')
    def src(n):
        path=P+n;entry=git('ls-tree',COMMIT,'--',path).decode().strip().split('\t',1)
        need(len(entry)==2 and entry[1]==path and entry[0].split()[0]=='100644','nonregular or missing '+n)
        return git('show',COMMIT+':'+path)
    data={n:src(n) for n in SOURCE}
    need(all(h(data[n])==d for n,d in SOURCE.items()),'source drift')
    m=json.loads(data['product-image-manifest-v2.json']);cat=json.loads(data['catalogue-v0.5.json']);by={x['id']:x for x in cat['records']}
    rows=m['records'];need(len(rows)==1196 and len({x['product_id'] for x in rows})==1196,'inventory mismatch')
    allowed={};blobs={};withheld=[];missing=[]
    for x in rows:
        i=x['product_id'];im=x.get('image');need(i in by and by[i]['name']==x['product_name'],'SKU/title mismatch '+i)
        if x['image_status']=='EXACT_SKU_SOURCE':
            withheld.append(i);continue
        if x['image_status']=='IMAGE_PENDING':
            missing.append(i);continue
        need(x['image_status']=='AI_GENERATED_CONCEPT' and x['image_kind']=='AI_CONCEPT' and im,'unrecognised image status')
        name='product-images/'+i+'-concept.webp'
        need(re.fullmatch('[A-Z0-9-]+',i) and im['url']=='./'+name and im['repository_path']==P+name and im['source_product_id']==i,'wrong exact path or SKU '+i)
        need(im['provenance']=='AI_GENERATED_CONCEPT' and im['product_match_status']=='CONCEPT_ONLY' and im['publication_scope']=='FEATURE_BRANCH_STAGING_PREVIEW_ONLY' and im['commercial_use_allowed'] is False and im['visible_text_or_brand'] is False and im['text_review'] in ('VISUAL_AND_MULTIPASS_OCR_PASS','EXISTING_BRAND_AND_TEXT_QA_PASS') and im['mime_type']=='image/webp' and (im['width'],im['height'])==(720,540),'provenance/approval mismatch '+i)
        need(not im.get('public_reference_use_allowed'),'unexpected public reference approval '+i)
        b=src(name);need(h(b)==im['sha256'] and len(b)==im['byte_size'],'asset checksum or size mismatch '+i)
        with Image.open(io.BytesIO(b)) as pic:
            pic.load();need(pic.format=='WEBP' and pic.size==(720,540) and getattr(pic,'n_frames',1)==1,'decode/frame mismatch '+i)
        allowed[i]={'product_id':i,'product_name':x['product_name'],'name_hi':x['name_hi'],'path':name,'sha256':im['sha256'],'byte_size':len(b),'width':720,'height':540,'text_review':im['text_review'],'classification':'AI_GENERATED_CONCEPT_NOT_ACTUAL_SELLER_OR_LOT'}
        blobs[i]=b
    need((len(allowed),len(withheld),len(missing))==(459,66,671) and len({x['sha256'] for x in allowed.values()})==459,'unexpected counts or duplicate bytes')
    report={'source_commit':COMMIT,'source_tree':TREE,'source_pins':SOURCE,'mode':MARKER,'deployable':False,'auto_activate':False,'public_reference_use_allowed':False,'commercial_use_allowed':False,'actual_product_photos':False,'total_products':1196,'illustrations':len(allowed),'placeholders':len(withheld)+len(missing),'rights_pending_withheld':sorted(withheld),'image_pending':sorted(missing),'assets':sorted(allowed.values(),key=lambda x:x['product_id']),'image_bytes':sum(map(len,blobs.values())),'existing_visual_ocr_review_carried_forward':True,'new_binary_checks':'exact SKU + canonical title + native hash + Pillow single-frame decode + 720x540 WebP + duplicate SHA-256'}
    out.mkdir(parents=True);(out/'visual-source-manifest.json').write_bytes(dump(report))
    if v.audit_only:
        print(json.dumps({k:report[k] for k in ('source_commit','illustrations','placeholders','image_bytes')},sort_keys=True));return
    # Existing production-facing closed packager remains byte-identical. Its original closed archive is generated separately and never altered.
    tool=r/'scripts/package_gramsetu_rich_city_closed_v6_0.py';spec=importlib.util.spec_from_file_location('closed',tool);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    zpath=out/'original-closed.zip';closed=mod.build(r,COMMIT,zpath)
    root=out/'private-local';root.mkdir();
    with zipfile.ZipFile(zpath) as z:
        need(all(not n.endswith(('.webp','.png','.jpg','.jpeg')) for n in z.namelist()),'closed original unexpectedly contains images')
        z.extractall(root)
    web=root/P
    need(h((web/'experience.js').read_bytes())==SOURCE['experience.js'],'closed archive source mismatch')
    text=(web/'experience.js').read_text();need(text.count(OLD)==1,'unreviewed or repeated UI gate')
    (web/'experience.js').write_text(text.replace(OLD,NEW,1))
    # Make this derivative unmistakably private, without adding a live service.
    html=(web/'index.html').read_text();need(html.count('<div id="app-root">')==1,'unexpected entry')
    html=html.replace('<div id="app-root">','<div role="note" style="padding:12px;background:#fff2ce;color:#392b12;text-align:center;font-weight:700">निजी स्थानीय चित्र समीक्षा · AI के उदाहरण · वास्तविक विक्रेता, माल, खरीद या भुगतान नहीं</div>\n  <div id="app-root">',1);(web/'index.html').write_text(html)
    selected={'CRAFT-0001','MP-0005'} if v.browser_sample else set(allowed)
    need(selected<=set(allowed),'missing browser review sample')
    mm=copy.deepcopy(m)
    for x in mm['records']:
        i=x['product_id']
        if i in selected:
            im=x['image'];im.pop('source_url',None);im['publication_scope']=MARKER;im['public_reference_use_allowed']=False;im['commercial_use_allowed']=False
        else:
            x['image']=None;x['image_status']='IMAGE_PENDING';x['image_kind']='NONE'
        x.pop('image_candidate',None)
    mm['summary'].update({'ai_generated_concepts':len(selected),'image_pending':1196-len(selected),'exact_sku_image_sources':0,'unique_exact_source_paths':0,'normalized_webp_binaries':0,'staging_preview_images_rights_review_pending':0,'publicly_published_images':0,'rights_cleared_images':0,'production_eligible_images':0})
    mm['private_local_visual_review']={'mode':MARKER,'commercial':False,'public':False,'source_commit':COMMIT,'browser_sample_only':v.browser_sample}
    (web/'product-image-manifest-v2.json').write_bytes(dump(mm))
    (web/'product-images').mkdir()
    for i in sorted(selected):(web/allowed[i]['path']).write_bytes(blobs[i])
    # Remove the original closed manifest from the DERIVATIVE directory; its original ZIP remains exact. Never relabel derivative as original closed archive.
    (web/'review-manifest.json').unlink()
    derived={'mode':MARKER,'deployable':False,'auto_activate':False,'source_commit':COMMIT,'original_closed_archive_sha256':closed['archive_sha256'],'selected_images':len(selected),'placeholders':1196-len(selected),'all_source_illustrations':459,'files':{str(f.relative_to(web)):h(f.read_bytes()) for f in sorted(web.rglob('*')) if f.is_file()}}
    (web/'private-local-review-manifest.json').write_bytes(dump(derived))
    print(json.dumps({k:derived[k] for k in ('mode','source_commit','selected_images','placeholders','all_source_illustrations')},sort_keys=True))
if __name__=='__main__':main()
