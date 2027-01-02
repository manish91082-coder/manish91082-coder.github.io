"""Exact source proposal only, no composed driver execution."""
from hashlib import sha256
from pathlib import Path
from stage4 import transform_stage4
HELPER='e0b8ee42314845422bf8c3324d807d1dc15b8a506faf1bc98529c2acdb5b28f6'
FINAL='4c3802356c3dff18779669212153629abf098497f771e38789b7274a03abc86d'

def derive(base,helper):
    if sha256(helper.encode()).hexdigest()!=HELPER:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_HELPER_MISMATCH')
    result=transform_stage4(base,helper)
    if sha256(result.encode()).hexdigest()!=FINAL:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_FINAL_MISMATCH')
    return result
