import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync, inflateRawSync } from 'node:zlib';
import { initialMode, route, link } from '../public/navigation.mjs';
import { unpack } from '../public/assets.mjs';
import { collect, standalone } from '../scripts/release.mjs';
import { zip } from '../scripts/zip.mjs';
import { serve } from '../server.mjs';

test('a fresh launch starts untimed, while existing deep links keep their mode', () => {
  const root='https://example.org/next-read/';
  for (const suffix of ['', '?mode=3x3','?mode=bad','#mode=play']) {
    assert.equal(initialMode(route(root+suffix)),'3x3');
  }
  for (const mode of ['play','practice','compare','3x3','1x1','21']) {
    const url=root+'?mode='+mode+'&view=players';
    assert.equal(initialMode(route(url)),mode);
    assert.equal(link(route(url),root),url);
  }
});

test('the offline game can switch modes without changing the file path or query', () => {
  for (const file of ['file:///Next%20Read.html','file:///C:/Example/Game.html?ref=demo']) {
    let path=file;
    for (const mode of ['compare','practice','play','1x1','21','3x3']) {
      const url=route(path);
      url.searchParams.set('mode',mode);
      if (mode==='3x3') url.searchParams.set('view','players');
      path=link(url,path);
      assert.equal(path.split('#')[0],file);
      assert.equal(route(path).href,url.href);
      assert.equal(initialMode(route(path)),mode);
    }
  }
});

test('read either a raw gzip file on a static host or the server-decoded mesh', async () => {
  const mesh=Buffer.from('court');
  const bytes=new Uint8Array(mesh);
  assert.equal(await unpack(bytes),bytes.buffer);
  for (const data of [mesh,gzipSync(mesh),Buffer.from('acourtb').subarray(1,6)]) {
    assert.deepEqual(Buffer.from(await unpack(data)),mesh);
  }
});

test('the game server serves only exact public paths and handles static index links', async () => {
  const server=serve();
  // Exercise the HTTP handler without binding a port during npm test.
  const request = (url,method='GET') => new Promise(resolve => {
    server.emit('request',{url,method},{
      writeHead(status,headers) {
        return {end(body) { resolve({status,headers,body}); }};
      },
    });
  });
  const first=await request('/?mode=play');
  assert.equal(first.status,200);
  assert.equal(first.headers['Content-Type'],'text/html; charset=utf-8');
  assert.ok(first.body.equals((await request('/index.html')).body));
  assert.equal((await request('/sunset.bin.gz','HEAD')).headers['Content-Encoding'],'gzip');
  assert.equal((await request('/','POST')).status,404);
  for (const url of ['/README.md','/.git/config','/../server.mjs','/%2e%2e/test','/rig.json/','//app.mjs']) {
    assert.equal((await request(url)).status,404);
  }
});

test('every public asset is served, and the offline release has no external dependencies', async () => {
  const files=await collect();
  const names=(await readdir(new URL('../public/',import.meta.url))).filter(name=>!name.startsWith('.'));
  assert.deepEqual([...files.keys()].sort(),names.sort());
  const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url)));
  const html=standalone(files).toString('utf8');
  assert.ok(html.includes('name="application-version" content="'+version+'"'));
  const refs=[...html.matchAll(/\b(?:src|href)="([^"]*)"/g)];
  for (const [,value] of refs) {
    assert.ok(value.startsWith('#') || value.startsWith('data:'),'Unexpected URL '+value.slice(0,40));
  }
  for (const name of ['heads.jpg','lettering.png','sunset.bin.gz','rig.json']) {
    assert.ok(html.includes('id="packed-'+name+'"'),name);
  }
  const {imports}=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  for (const name of files.keys()) {
    if (!name.endsWith('.mjs')) continue;
    const url=imports['game/'+name];
    const source=Buffer.from(url.split(',')[1],'base64').toString('utf8');
    assert.doesNotMatch(source,/\bimport\s*(?:[^;]*?\bfrom\s*)?['"]\.\//);
    for (const [,dep] of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
      assert.ok(Object.hasOwn(imports,dep),name+' requires '+dep);
    }
  }
  for (const name of ['app','viewer']) assert.ok(html.includes('import "game/'+name+'.mjs"'));
  files.delete('solver.mjs');
  assert.throws(()=>standalone(files),/needs solver.mjs/);
});

test('ZIP has reproducible checksums, a consistent index and only plain filenames', () => {
  const data=Buffer.from('123456789');
  const entries=new Map([['Next Read.html',data],['How to play.txt',Buffer.from('3×3')]]);
  const b=zip(entries);
  assert.deepEqual(zip(entries),b);
  assert.equal(b.readUInt32LE(14),0xcbf43926); // Standard CRC-32 check value.
  const end=b.length-22;
  assert.equal(b.readUInt32LE(end),0x06054b50);
  assert.equal(b.readUInt16LE(end+10),entries.size);
  let offset=0, index=b.readUInt32LE(end+16);
  for (const [name,value] of entries) {
    assert.equal(b.readUInt32LE(index),0x02014b50);
    assert.equal(b.readUInt32LE(index+42),offset);
    assert.equal(b.readUInt32LE(offset),0x04034b50);
    assert.equal(b.readUInt16LE(offset+8),8);
    assert.equal(b.readUInt32LE(offset+22),value.length);
    assert.equal(b.readUInt32LE(index+16),b.readUInt32LE(offset+14));
    const size=b.readUInt32LE(offset+18);
    const start=offset+30+b.readUInt16LE(offset+26);
    assert.equal(b.toString('utf8',offset+30,start),name);
    assert.deepEqual(inflateRawSync(b.subarray(start,start+size)),value);
    offset=start+size;
    index+=46+b.readUInt16LE(index+28);
  }
  assert.equal(offset,b.readUInt32LE(end+16));
  assert.equal(index,end);
  assert.throws(()=>zip(new Map([['../README.md',data]])),/Invalid ZIP entry/);
});
