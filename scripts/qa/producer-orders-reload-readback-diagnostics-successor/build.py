"""Exact C6 source proposal only."""
from hashlib import sha256
from stage6 import transform_stage6
HELPER='74ae354c323a83ed213b355fe87245b9a3dd3be294177771c4d7ae44a51aaf68'
FINAL='9baa5733d34b68d52636c24cade7f4fbd96377ad825887be877d45d3314a4ffd'
def derive(base,helper):
    if sha256(helper.encode()).hexdigest()!=HELPER:
        raise ValueError('JOINED_RELOAD_READBACK_HELPER_MISMATCH')
    result=transform_stage6(base,helper)
    if sha256(result.encode()).hexdigest()!=FINAL:
        raise ValueError('JOINED_RELOAD_READBACK_FINAL_MISMATCH')
    return result
