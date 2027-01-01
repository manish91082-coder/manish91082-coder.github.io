"""Bind the C12 synthetic producer route to requests observed within each action."""
from hashlib import sha256
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
PRIOR = HERE.parent / 'producer-boundary-attribution'
sys.path.insert(0, str(PRIOR))
import c12_compose

def require(condition):
    if not condition:
        raise ValueError('C13_SOURCE_DRIFT')

def changes():
    observer = (HERE / 'observer.mjs').read_text().replace('export function ', 'function ', 1)
    endpoint = '/api/gramsetu/ops/private/'
    pairs = []
    for name, rpc, body in [('permissionRead', 'read_my_city_commercial_catalogue_permissions', 'p_draft===cat.draft'),
                            ('catalogueRead', 'list_my_city_commercial_catalogue_work', 'p_limit===30')]:
        old = (f'    const {name}=()=>page.waitForResponse(res=>{{\n      const req=res.request();\n'
               f"      return res.ok()&&req.method()==='POST'&&new URL(res.url()).pathname==='{endpoint}{rpc}'&&req.postDataJSON()?.{body};\n    }});")
        new = (f"    const {name}=req=>req.method()==='POST'&&new URL(req.url()).origin===new URL(page.url()).origin"
               f"&&new URL(req.url()).pathname==='{endpoint}{rpc}'&&req.postDataJSON()?.{body};")
        pairs.append((old, (observer + '\n' if name=='permissionRead' else '') + new))
    pairs.append(('        return {json: async () => {','        return {ready: outcome, json: async () => {'))
    old = """      const [permission,listing]=await Promise.all([
        permissionRead().then(capture('NATIVE_FAILED_PERMISSION_BODY_READ','NATIVE_FAILED_PERMISSION_JSON_DECODE')),
        catalogueRead().then(capture('NATIVE_FAILED_LISTING_BODY_READ','NATIVE_FAILED_LISTING_JSON_DECODE')),
        trigger()
      ]);"""
    new = """      const gate = observeNewRequests(page, {permission:permissionRead, listing:catalogueRead}, {
        // Match the fixture's 30-second page budget, including body consumption.
        timeoutMs: 30000,
        read: async (response, name) => {
          const captured = name === 'permission'
            ? capture('NATIVE_FAILED_PERMISSION_BODY_READ','NATIVE_FAILED_PERMISSION_JSON_DECODE')(response)
            : capture('NATIVE_FAILED_LISTING_BODY_READ','NATIVE_FAILED_LISTING_JSON_DECODE')(response);
          await captured.ready;
          return captured;
        }
      });
      try {
      const [permission,listing]=await Promise.all([gate.results.permission,gate.results.listing,trigger()]);"""
    # Use the detached observer's explicitly tested bounded deadline.
    pairs.append((old, new))
    pairs.append(('    };\n    producerOrdersPhase=true;', '      gate.assertClean();\n      } finally { gate.close(); }\n    };\n    producerOrdersPhase=true;'))
    return pairs

def prepare():
    source = c12_compose.prepare()[1]
    require(sha256(source.encode()).hexdigest()=='f40fe05bc89b46b9ce975da3150168e86f0e67febe51ebdf568dee14633c4a45')
    anchor = c12_compose.ANCHOR
    require(source.count(anchor)==1)
    insert = ("    for old,new in "+repr(changes())+":\n"
              "        if part.count(old)!=1:raise ValueError('C13_BROWSER_DRIFT')\n"
              "        part=part.replace(old,new,1)\n")
    return source.replace(anchor, insert+anchor, 1)

if __name__ == '__main__':
    try:
        program = prepare()
        driver = HERE.parents[2] / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py'
        sys.argv = [str(driver)]
        sys.path[0] = str(driver.parent)
        print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
        exec(compile(program, str(driver), 'exec'), {'__file__':str(driver),'__name__':'__main__','__package__':None})
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
