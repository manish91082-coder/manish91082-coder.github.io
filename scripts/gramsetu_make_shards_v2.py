import json, os
from pathlib import Path
src=Path(os.environ.get('GRAMSETU_SOURCE_MANIFEST','gramsetu/parallel-image-factory-v2/MANIFEST.json'))
out=Path('gramsetu/parallel-image-factory-v2/shards'); out.mkdir(parents=True,exist_ok=True)
m=json.loads(src.read_text(encoding='utf-8')); n=int(os.environ.get('GRAMSETU_SHARDS','20')); items=m['items']
for i in range(n):
 part=items[i::n]
 (out/f'shard-{i:02d}.json').write_text(json.dumps({'batch':m['batch']+f'-SHARD-{i:02d}','policy':m['policy'],'items':part},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'requested':len(items),'shards':n,'per_shard_max':max([len(items[i::n]) for i in range(n)] or [0])}))
