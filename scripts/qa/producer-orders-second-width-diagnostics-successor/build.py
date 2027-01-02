"""Exact C5 source proposal only."""
from hashlib import sha256
from stage5 import transform_stage5
HELPER='6c433a5b8b9a20e88d2cb3d9dd6007e7b6b9e815604c8cb36bfe8c2322ddd5d8'
FINAL='37479810d9abb05d91dd819099292d225279e8ff1e1fbf6103ae27777451c57e'
def derive(base,helper):
    if sha256(helper.encode()).hexdigest()!=HELPER:
        raise ValueError('JOINED_SECOND_WIDTH_HELPER_MISMATCH')
    result=transform_stage5(base,helper)
    if sha256(result.encode()).hexdigest()!=FINAL:
        raise ValueError('JOINED_SECOND_WIDTH_FINAL_MISMATCH')
    return result
