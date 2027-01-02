"""Run the exact reviewed C3 composition with fixed C4 stage diagnostics."""
import hashlib
import sys
from pathlib import Path

C3='e34cb7bdfe70fce501b78a8417978df48369d54b79b00d72d8af3db89aed1710'
STAGE='e0b8ee42314845422bf8c3324d807d1dc15b8a506faf1bc98529c2acdb5b28f6'
BUILD='0fe24d48441363b02c063d7ad052587caa4fa196c7fb850d8e77eb08a737149f'
FINAL='4c3802356c3dff18779669212153629abf098497f771e38789b7274a03abc86d'


def pinned(path, expected):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_COMPOSER_MISMATCH')
    ns={'__name__':'reviewed_composer','__file__':str(path)}
    exec(compile(raw,'<exact-reviewed-composer>','exec'),ns)
    return ns


def programs(folder):
    prior_folder=folder.parent/'producer-orders-diagnostics-successor'
    driver, base, prior=pinned(prior_folder/'caller.py', C3)['programs'](prior_folder)
    stage=(folder/'stage4.py').read_bytes()
    if hashlib.sha256(stage).hexdigest()!=STAGE:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_STAGE_MISMATCH')
    result=pinned(folder/'build.py',BUILD)['derive'](prior,stage.decode())
    if hashlib.sha256(result.encode()).hexdigest()!=FINAL:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_FINAL_MISMATCH')
    return driver,base,prior,result


def main():
    driver,_,_,program=programs(Path(__file__).resolve().parent)
    print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.',flush=True)
    sys.argv=[str(driver)]
    sys.path[0]=str(driver.parent)
    exec(compile(program,str(driver),'exec'),{'__file__':str(driver),'__name__':'__main__','__package__':None})


if __name__=='__main__':
    try: main()
    except Exception:
        print('JOINED_CALLER_FAILED',flush=True)
        sys.exit(1)
