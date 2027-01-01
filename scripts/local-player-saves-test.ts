import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { registerLocalPlayerSaves } from '../server/routes/localPlayerSaves';
import { hydrateSessionSnapshot, readSessionSnapshot, writeSessionSnapshot } from '../src/hooks/sceneSession/sessionStorageBlocks';
import type { WorldSaveSession } from '../src/types/game';

const tmp = await mkdtemp(join(tmpdir(), 'wg-local-save-'));
async function open() {
  const app = express();
  app.use(express.json({limit:'50mb'}));
  registerLocalPlayerSaves(app,tmp);
  const server = app.listen(0, '127.0.0.1');
  await once(server,'listening');
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error();
  const base = `http://127.0.0.1:${addr.port}`;
  return {
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
    async run(action:string, data:any = {}, status = 200, origin = base) {
      const res = await fetch(`${base}/api/local-player-saves/${action}`, {
        method:'POST', headers:{ Origin:origin, 'Content-Type':'application/json','X-World-Gate-Local':'1' }, body:JSON.stringify(data),
      });
      assert.equal(res.status, status, action);
      return res.json();
    },
  };
}
const world = process.argv[2] ? JSON.parse(await readFile(process.argv[2],'utf8')) : null;
const o = world?.openingScenes[0];
const scenes = o ? [o.scene, ...o.scenes] : Array.from({length:174}, (_,i) => ({id:`s${i}`,title:`场景${i}`,notes:'a'.repeat(36000)}));
const scenarioId = world?.id || 'sample';
const session = {version:1,gameState:'playing',selectedScenarioId:scenarioId,currentSceneId:scenes[0].id,
  sceneOrder:scenes.map((s:any) => s.id), scenesById:Object.fromEntries(scenes.map((s:any)=>[s.id,s])),
  worldCharacters:o?.worldCharacters,worldExtensions:o?.worldExtensions,sceneMapNodes:o?.mapNodes,sceneMapEdges:o?.mapEdges};
const body = {scenarioId,scenarioTitle:'测试',session,name:'独立测试档'};
let client = await open();
try {
  await client.run('list',{},403,'https://other.invalid');
  await client.run('read',{id:'../file'},400);
  const {save} = await client.run('write',body);
  const {id} = save;
  assert.equal((await client.run('list')).rows[0].sceneCount,174);
  const changed = {...body,id,expectedUpdatedAt:save.updatedAt,session:{...session,currentSceneId:scenes[1].id}};
  const {receipt} = await client.run('write',{...changed,receiptOnly:true});
  await client.run('write',changed,409);
  await client.run('write',{...changed,expectedUpdatedAt:receipt.updatedAt,session:{...session,scenesById:{}}},400);
  await client.close();
  client = await open();
  const updated = (await client.run('read',{id})).save;
  assert.equal(updated.session.currentSceneId,scenes[1].id);
  assert.deepEqual(updated.session.scenesById,session.scenesById);
  assert.deepEqual(updated.session.worldCharacters,session.worldCharacters);
  const data = new Map<string,string>();
  Object.defineProperty(globalThis,'sessionStorage',{value:{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{assert(v.length<1024);data.set(k,v)}}});
  writeSessionSnapshot('a',updated.session as WorldSaveSession);
  const header = data.get('a')!;
  data.set('fresh',header);
  await hydrateSessionSnapshot('fresh',scenarioId,async id=> (await client.run('read',{id})).save);
  assert.deepEqual(readSessionSnapshot('fresh',header),updated.session);
  const copy = (await client.run('duplicate',{id})).save;
  assert.notEqual(copy.id,id);
  assert.equal((await client.run('rename',{id:copy.id,name:'改名'})).save.name,'改名');
  await client.run('delete',{id:copy.id});
  await client.run('read',{id:copy.id},404);
  await writeFile(join(tmp,`${id}.json`),'{');
  const backup = await client.run('read',{id});
  assert.equal(backup.recovered,true);
  assert.deepEqual(backup.save,save);
  await client.run('write',changed);
  assert.deepEqual(JSON.parse(await readFile(join(tmp,`${id}.previous.json`),'utf8')),save);
  console.log({scenes:scenes.length,people:Object.keys(session.worldCharacters||{}).length,bytes:Buffer.byteLength(JSON.stringify(updated)),pointer:header.length,closedAndReopened:true,backupVerified:true});
} finally {
  await client.close();
  await rm(tmp,{recursive:true,force:true});
}
