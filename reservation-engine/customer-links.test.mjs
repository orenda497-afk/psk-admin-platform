import {test} from 'node:test';import assert from 'node:assert/strict';import {createToken,digestToken} from './customer-links.mjs';
test('random links have matching digest and distinct values',()=>{const a=createToken(),b=createToken();assert.equal(a.digest,digestToken(a.token));assert.notEqual(a.token,b.token);assert.equal(a.digest.length,64);});
test('malformed token denied',()=>assert.throws(()=>digestToken('short')));
