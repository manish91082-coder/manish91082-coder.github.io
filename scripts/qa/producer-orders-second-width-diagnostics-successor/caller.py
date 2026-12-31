"""Run exact reviewed C4 composition plus fixed C5 stage diagnostics."""
import hashlib
import sys
from pathlib import Path
from types import ModuleType

C4='e2c1777487ad8659d7bfa69ca3928c497e3244758f3406be0eeb2539e6d461c6'
C4_STAGE='e0b8ee42314845422bf8c3324d807d1dc15b8a506faf1bc98529c2acdb5b28f6'
PRIOR='4c3802356c3dff18779669212153629abf098497f771e38789b7274a03abc86d'
STAGE='6c433a5b8b9a20e88d2cb3d9dd6007e7b6b9e815604c8cb36bfe8c2322ddd5d8'
BUILD='76ebfc0e9d6cdea9b716e4489f3cb53fcddcba289825fcb9fc5ea928ff1eb2cb'
FINAL='37479810d9abb05d91dd819099292d225279e8ff1e1fbf6103ae27777451c57e'

def pinned(path, expected):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected:
        raise ValueError('JOINED_SECOND_WIDTH_COMPOSER_MISMATCH')
    ns={'__name__':'reviewed_composer','__file__':str(path)}
    exec(compile(raw,'<exact-reviewed-composer>','exec'),ns)
    return ns

def programs(folder):
    prior_folder=folder.parent/'producer-orders-stage-diagnostics-successor'
    # C4's unchanged build imports stage4; bind only the hash-checked exact helper
    # for its composition, then restore the prior Python import state.
    previous=sys.modules.get('stage4')
    stage4=ModuleType('stage4')
    stage4.__dict__.update(pinned(prior_folder/'stage4.py',C4_STAGE))
    sys.modules['stage4']=stage4
    try:
        driver,base,c3,prior=pinned(prior_folder/'caller.py',C4)['programs'](prior_folder)
    finally:
        if previous is None: sys.modules.pop('stage4',None)
        else: sys.modules['stage4']=previous
    if hashlib.sha256(prior.encode()).hexdigest()!=PRIOR:
        raise ValueError('JOINED_SECOND_WIDTH_PRIOR_MISMATCH')
    stage=(folder/'stage5.py').read_bytes()
    if hashlib.sha256(stage).hexdigest()!=STAGE:
        raise ValueError('JOINED_SECOND_WIDTH_STAGE_MISMATCH')
    previous=sys.modules.get('stage5')
    stage5=ModuleType('stage5')
    stage5.__dict__.update(pinned(folder/'stage5.py',STAGE))
    sys.modules['stage5']=stage5
    try:
        final=pinned(folder/'build.py',BUILD)['derive'](prior,stage.decode())
    finally:
        if previous is None: sys.modules.pop('stage5',None)
        else: sys.modules['stage5']=previous
    if hashlib.sha256(final.encode()).hexdigest()!=FINAL:
        raise ValueError('JOINED_SECOND_WIDTH_FINAL_MISMATCH')
    return driver,base,c3,prior,final

def main():
    driver,_,_,_,program=programs(Path(__file__).resolve().parent)
    print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.',flush=True)
    sys.argv=[str(driver)]
    sys.path[0]=str(driver.parent)
    exec(compile(program,str(driver),'exec'),{'__file__':str(driver),'__name__':'__main__','__package__':None})

if __name__=='__main__':
    try: main()
    except Exception:
        print('JOINED_CALLER_FAILED',flush=True)
        sys.exit(1)
