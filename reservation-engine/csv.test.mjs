import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const dir=mkdtempSync(join(tmpdir(),'csv-'));
const js=ts.transpileModule(readFileSync(new URL('../src/website/csv.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
writeFileSync(join(dir,'csv.mjs'),js);
const {csvCell,toCsv,minorText}=await import(join(dir,'csv.mjs'));
test('formula-leading cells are neutralised',()=>{
 for(const bad of ['=1+1','+1','-1','@SUM(A1)','\t=1','\r=1'])assert.ok(csvCell(bad).replace(/^"/,'').startsWith("'"),bad);
 assert.equal(csvCell('abc'),'abc');assert.equal(csvCell(5),'5');assert.equal(csvCell(null),'');assert.equal(csvCell(undefined),'');
});
test('RFC 4180 quoting',()=>{
 assert.equal(csvCell('a,b'),'"a,b"');assert.equal(csvCell('say "hi"'),'"say ""hi"""');assert.equal(csvCell('l1\nl2'),'"l1\nl2"');
 assert.equal(toCsv(['a','b'],[[1,'x,y'],['=HYPERLINK("http://e")',2]]),'a,b\r\n1,"x,y"\r\n"\'=HYPERLINK(""http://e"")",2\r\n');
});
test('minor units to text without floating point',()=>{
 assert.equal(minorText(0),'0.00');assert.equal(minorText(5),'0.05');assert.equal(minorText(150000),'1500.00');assert.equal(minorText(-250),'-2.50');
 assert.equal(minorText(Number.MAX_SAFE_INTEGER),'90071992547409.91');
});
