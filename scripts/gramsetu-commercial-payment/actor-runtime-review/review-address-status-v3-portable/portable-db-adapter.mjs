import {createRequire} from 'node:module';if(!process.env.GS_REVIEW_PGLITE_ROOT)throw Error('explicit PGlite dependency root required');const require=createRequire(process.env.GS_REVIEW_PGLITE_ROOT+'/package.json');const {PGlite}=require('@electric-sql/pglite'),{pgcrypto}=require('@electric-sql/pglite/contrib/pgcrypto');import {createInterface} from 'node:readline';
import {realpath,stat} from 'node:fs/promises';import {dirname,basename,resolve} from 'node:path';import {tmpdir} from 'node:os';
const dir=process.env.GS_LOCAL_DB_DIR;
if(!dir||process.env.GS_REVIEW_TEMP_ROOT!==tmpdir()||dirname(resolve(dir))!==resolve(tmpdir())||!/^gs-0212-review-[A-Za-z0-9]+$/.test(basename(dir))||await realpath(dir)!==resolve(dir)||!(await stat(dir)).isDirectory())throw Error('Strict isolated local database only');
const d=await PGlite.create(dir,{database:'gramsetu_stock_test_918273645abc',extensions:{pgcrypto}});
process.stdout.write(JSON.stringify({ready:true})+'\n');const rl=createInterface({input:process.stdin});
for await(const line of rl){const {sql,params}=JSON.parse(line);try{const r=await d.query(sql,params,{rowMode:'array'});process.stdout.write(JSON.stringify({rows:r.rows,fields:r.fields})+'\n')}catch(e){process.stdout.write(JSON.stringify({code:e.code,message:e.message})+'\n')}}
await d.close();
