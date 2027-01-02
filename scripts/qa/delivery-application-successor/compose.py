from hashlib import sha256
from pathlib import Path

def compose(program):
    addition = Path(__file__).with_name("insertion.txt").read_bytes()
    if sha256(program.encode()).hexdigest() != BASE or sha256(addition).hexdigest() != BLOCK:
        raise ValueError("delivery observation source mismatch")
    anchor = '    files["browser.cjs"] = browser\n'
    receipt = '    print(json.dumps(dict(ops_published='
    if program.count(anchor) != 1 or program.count(receipt) != 1:
        raise ValueError("delivery observation site mismatch")
    check = """    delivery_prefix = 'PASS original partner delivery application readback '
    delivery = [line for line in lines if line.startswith(delivery_prefix)]
    require(delivery == [delivery_prefix + str(width) for width in (390, 1440)], 'delivery application receipts incomplete')
"""
    return program.replace(anchor,addition.decode()+anchor).replace(receipt,check+'    print(json.dumps(dict(delivery_application=delivery, ops_published=')

BASE = 'b5ff7b65c005512cf82b50fde75707029bdd6cf5f82f6949d8b5e3eb0d9384d5'
BLOCK = '545685f6293576e7024fc8c49e791f5498fcaeda9add51634a408c2e1c1b2b3c'
