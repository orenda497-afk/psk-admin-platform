import test from 'node:test';import assert from 'node:assert/strict';
import {stagingEnvProblems,assertStagingEnv,LIVE_DASHBOARD_REF} from '../scripts/staging-guard.mjs';
const REF='abcdefghijklmnopqrst';
const jwt=(o)=>'h.'+Buffer.from(JSON.stringify(o)).toString('base64url')+'.s';
const good={VITE_STAGING_PROJECT_REF:REF,VITE_SUPABASE_URL:`https://${REF}.supabase.co`,VITE_SUPABASE_ANON_KEY:jwt({role:'anon',ref:REF}),VITE_WEBSITE_OPERATIONS:'true'};
test('a complete staging environment passes',()=>{assert.deepEqual(stagingEnvProblems(good),[]);assertStagingEnv(good);});
test('publishable keys pass',()=>assert.deepEqual(stagingEnvProblems({...good,VITE_SUPABASE_ANON_KEY:'sb_publishable_abc123'}),[]));
for(const [name,patch,re] of [
 ['missing url',{VITE_SUPABASE_URL:undefined},/URL must be set/],['missing key',{VITE_SUPABASE_ANON_KEY:undefined},/ANON_KEY must be set/],['missing ref',{VITE_STAGING_PROJECT_REF:undefined},/20-letter/],
 ['website flag off',{VITE_WEBSITE_OPERATIONS:'false'},/WEBSITE_OPERATIONS/],['website flag unset',{VITE_WEBSITE_OPERATIONS:undefined},/WEBSITE_OPERATIONS/],
 ['live url',{VITE_SUPABASE_URL:`https://${LIVE_DASHBOARD_REF}.supabase.co`},/LIVE/],['live ref',{VITE_STAGING_PROJECT_REF:LIVE_DASHBOARD_REF},/LIVE/],
 ['url/ref mismatch',{VITE_SUPABASE_URL:'https://zzzzzzzzzzzzzzzzzzzz.supabase.co'},/does not match/],['http url',{VITE_SUPABASE_URL:`http://${REF}.supabase.co`},/https/],
 ['secret key',{VITE_SUPABASE_ANON_KEY:'sb_secret_abcdef'},/secret key/],['service role jwt',{VITE_SUPABASE_ANON_KEY:jwt({role:'service_role',ref:REF})},/not the public/],
 ['key from another project',{VITE_SUPABASE_ANON_KEY:jwt({role:'anon',ref:'zzzzzzzzzzzzzzzzzzzz'})},/different project/],['key from the live project',{VITE_SUPABASE_ANON_KEY:jwt({role:'anon',ref:LIVE_DASHBOARD_REF})},/(LIVE|different project)/],
 ['broken jwt',{VITE_SUPABASE_ANON_KEY:'a.b.c'},/not a valid key/]]){
 test('refuses: '+name,()=>{const p=stagingEnvProblems({...good,...patch});assert.ok(p.length>0,'expected a problem');assert.ok(p.some(x=>re.test(x)),p.join('|'));assert.throws(()=>assertStagingEnv({...good,...patch}),/Refusing/);});
}
test('messages never contain the values',()=>{const p=stagingEnvProblems({...good,VITE_SUPABASE_ANON_KEY:'sb_secret_TOPSECRETVALUE',VITE_SUPABASE_URL:`https://${LIVE_DASHBOARD_REF}.supabase.co`}).join('|');assert.ok(!p.includes('TOPSECRETVALUE'));});
test('an empty environment lists every missing setting',()=>assert.ok(stagingEnvProblems({}).length>=4));
