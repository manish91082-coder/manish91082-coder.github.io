"""Run exact reviewed C5 composition plus fixed C6 readback diagnostics."""
import hashlib
import sys
from pathlib import Path
from types import ModuleType

C5='c5b6521da2d33f56c41ccccab4018a0e2bb9986ee76eb84c8592a36094cfdbfa'
PRIOR='37479810d9abb05d91dd819099292d225279e8ff1e1fbf6103ae27777451c57e'
STAGE='74ae354c323a83ed213b355fe87245b9a3dd3be294177771c4d7ae44a51aaf68'
BUILD='a55378b915d5ade8f6b217af0f142de9e3158986313c11d437a8313d53283a17'
FINAL='9baa5733d34b68d52636c24cade7f4fbd96377ad825887be877d45d3314a4ffd'

def pinned(path, expected):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected:
        raise ValueError('JOINED_RELOAD_READBACK_COMPOSER_MISMATCH')
    ns={'__name__':'reviewed_composer','__file__':str(path)}
    exec(compile(raw,'<exact-reviewed-composer>','exec'),ns)
    return ns

def programs(folder):
    prior_folder=folder.parent/'producer-orders-second-width-diagnostics-successor'
    driver,base,c3,c4,prior=pinned(prior_folder/'caller.py',C5)['programs'](prior_folder)
    if hashlib.sha256(prior.encode()).hexdigest()!=PRIOR:
        raise ValueError('JOINED_RELOAD_READBACK_PRIOR_MISMATCH')
    stage=(folder/'stage6.py').read_bytes()
    if hashlib.sha256(stage).hexdigest()!=STAGE:
        raise ValueError('JOINED_RELOAD_READBACK_STAGE_MISMATCH')
    # Preserve C5's independently reviewed nested module binding/restoration,
    # and scope C6 build's stage6 import to its exact verified source only.
    previous=sys.modules.get('stage6')
    stage6=ModuleType('stage6')
    stage6.__dict__.update(pinned(folder/'stage6.py',STAGE))
    sys.modules['stage6']=stage6
    try:
        final=pinned(folder/'build.py',BUILD)['derive'](prior,stage.decode())
    finally:
        if previous is None: sys.modules.pop('stage6',None)
        else: sys.modules['stage6']=previous
    if hashlib.sha256(final.encode()).hexdigest()!=FINAL:
        raise ValueError('JOINED_RELOAD_READBACK_FINAL_MISMATCH')
    return driver,base,c3,c4,prior,final

def main():
    driver,_,_,_,_,program=programs(Path(__file__).resolve().parent)
    print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.',flush=True)
    sys.argv=[str(driver)]
    sys.path[0]=str(driver.parent)
    exec(compile(program,str(driver),'exec'),{'__file__':str(driver),'__name__':'__main__','__package__':None})

if __name__=='__main__':
    try: main()
    except Exception:
        print('JOINED_CALLER_FAILED',flush=True)
        sys.exit(1)
