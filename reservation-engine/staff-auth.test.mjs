import test from 'node:test';import assert from 'node:assert/strict';import {staffAuth} from './staff-auth.mjs';
const mock=(level,allowed,error=null)=>({auth:{mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:level},error:null})}},rpc:async()=>({data:allowed,error})});
test('aal1 denied',async()=>assert.equal(await staffAuth(mock('aal1',true)).check('dashboard.read'),false));
test('aal2 authorised',async()=>assert.equal(await staffAuth(mock('aal2',true)).check('dashboard.read'),true));
test('role denied',async()=>assert.equal(await staffAuth(mock('aal2',false)).check('dashboard.read'),false));
test('RPC error denied',async()=>assert.equal(await staffAuth(mock('aal2',true,{})).check('dashboard.read'),false));
