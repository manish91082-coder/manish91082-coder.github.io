"""Synthetic local-only binder terms marker regression. No actual fixture IDs."""
import importlib.util,pathlib,hashlib
p=pathlib.Path(__file__).with_name('package_checkout.py');s=importlib.util.spec_from_file_location('pkg',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
head='केवल नियंत्रित synthetic QA परीक्षण। कोई वास्तविक सामान, पैसा, अधिकार, अनुबंध या प्रदाता सत्यापन नहीं।\n'
tail='एक काल्पनिक nonfood pack ₹25 + pickup ₹5; वास्तविक भुगतान बंद है। QA में cancel/return का परीक्षण मात्र।\n'
run='00000001-1111-4111-8111-111111111111';other='00000002-2222-4222-8222-222222222222';scope='00000003-3333-4333-8333-333333333333'
marker='TEST ONLY '+run+' pickup offer and returns\n';exact=head+marker+tail
base=dict(classification='synthetic-only',scope_id=scope,revision=1,privacy_reviewed=True)
def check(txt,extra=None,ok=True):
 raw=txt.encode('utf-8');spec={**base,'sha256':hashlib.sha256(raw).hexdigest(),**(extra or {})}
 try:m.check_synthetic_terms(spec,raw);assert ok,'invalid marker accepted'
 except ValueError:assert not ok,'valid marker denied'
check(exact,{'synthetic_run_id':run});check(head+tail)
for txt,extra in [
 (exact,None),(head+tail,{'synthetic_run_id':run}),(exact,{'synthetic_run_id':other}),(head+marker.replace(run,scope)+tail,{'synthetic_run_id':scope}),
 (head+marker.replace('TEST ONLY','QA TEST')+tail,{'synthetic_run_id':run}),(head+marker.replace('pickup offer and returns','synthetic supply terms')+tail,{'synthetic_run_id':run}),
 (head+marker.strip()+' '+other+'\n'+tail,{'synthetic_run_id':run}),(head+marker+marker+tail,{'synthetic_run_id':run}),
 (head+marker+tail+'same '+run,{'synthetic_run_id':run}),(head+marker+tail+'extraX'+other+'X',{'synthetic_run_id':run}),
 (head+marker+tail+'test@example.invalid',{'synthetic_run_id':run}),(head+marker+tail+' 9876543210 ',{'synthetic_run_id':run}),
 (head+tail+'extra '+other,None),(head+marker+tail,{'synthetic_run_id':run,'extra_key':'denied'}),(head+marker+tail,{'synthetic_run_id':None})
 ]:check(txt,extra,False)
print('PASS exact synthetic terms marker and previous UUID-free terms; 15 negative cases denied.')
