import type { Express } from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeAtomically, replaceFileAtomically } from '../atomicProjectFile';
import { summarizeSave } from '../../src/lib/localWorldSaveStore';
import type { WorldSaveData, WorldSaveSummary } from '../../src/types/game';

const idPattern = /^disk_[0-9a-f]{32}$/;
const newId = () => `disk_${randomUUID().replaceAll('-', '')}`;
const prefix = '/api/local-player-saves';
class SaveError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
function valid(save: WorldSaveData, id: string) {
  const s = save?.session;
  return save?.version === 1 && save.id === id && save.storage === 'local' && !!save.scenarioId &&
    Number.isFinite(Date.parse(save.updatedAt)) && s?.activeWorldSaveId === id && s.activeWorldSaveStorage === 'local' &&
    s.selectedScenarioId === save.scenarioId && !!s.currentSceneId && !!s.scenesById?.[s.currentSceneId] &&
    Object.hasOwn(s.scenesById, s.currentSceneId) && Array.isArray(s.sceneOrder) && s.sceneOrder.includes(s.currentSceneId) &&
    s.sceneOrder.every(key => Object.hasOwn(s.scenesById, key) && !!s.scenesById[key]);
}

// Outside both Vite's project root and the public world snapshot directory.
export function registerLocalPlayerSaves(app: Express, root = path.join(os.homedir(), '.world-gate', 'saves')) {
  if (process.env.NODE_ENV === 'production') return;
  const file = (id: string) => path.join(root, `${id}.json`);
  const previous = (id: string) => path.join(root, `${id}.previous.json`);
  const cache = new Map<string, {stamp: string; row: WorldSaveSummary}>();
  let tail = Promise.resolve();
  async function read(id: string) {
    let corrupt = false;
    for (const target of [file(id), previous(id)]) {
      let text: string;
      try { text = await fs.readFile(target, 'utf8'); }
      catch (e: any) { if (e.code === 'ENOENT') continue; throw e; }
      try {
        const save: WorldSaveData = JSON.parse(text);
        if (valid(save, id)) return {save, recovered: target !== file(id)};
      } catch { /* Try the previous complete revision. */ }
      corrupt = true;
    }
    if (corrupt) throw new SaveError(422, '存档和备份都无法读取，已保留原文件。');
    return null;
  }
  async function list() {
    await fs.mkdir(root, { recursive: true });
    const names = await fs.readdir(root);
    const ids = new Set(names.filter(n => /^disk_[0-9a-f]{32}(?:\.previous)?\.json$/.test(n)).map(n => n.split('.')[0]));
    const rows: WorldSaveSummary[] = [];
    for (const id of ids) {
      const info = await fs.stat(file(id), {bigint:true}).catch((e) => { if (e.code !== 'ENOENT') throw e; });
      const stamp = info ? `${info.ino}:${info.mtimeNs}:${info.size}` : '';
      const hit = cache.get(id);
      if (stamp && hit?.stamp === stamp) { rows.push(hit.row); continue; }
      try {
        const result = await read(id);
        if (!result) continue;
        const row = summarizeSave(result.save);
        if (result.recovered) row.name += '（上一版备份）';
        else cache.set(id, {stamp, row});
        rows.push(row);
      } catch (e) { if (!(e instanceof SaveError)) throw e; console.warn('[local-player-saves]', id, e.message); }
    }
    return rows;
  }
  async function run(action: string, body: any) {
    if (action === 'list') return { rows: await list() };
    const id = body?.id;
    if (!(action === 'write' && id == null) && (typeof id !== 'string' || !idPattern.test(id))) throw new SaveError(400, '存档编号无效。');
    const found = id ? await read(id) : null;
    const old = found?.save;
    if (id && !old) throw new SaveError(404, '未找到本机文件存档。');
    if (action === 'read') return found;
    if (action === 'delete') {
      await fs.rm(previous(id), {force:true});
      await fs.rm(file(id), {force:true});
      cache.delete(id);
      return {ok:true};
    }
    if (!['write','duplicate','rename'].includes(action)) throw new SaveError(400, '未知操作。');
    const incoming = action === 'write' ? body : old;
    if (old && action === 'write' && (body.expectedUpdatedAt !== old.updatedAt || old.scenarioId !== body.scenarioId)) {
      throw new SaveError(409, '存档已在别处更新。请重新读档，以免覆盖新进度。');
    }
    const dest = action === 'duplicate' || !old ? newId() : id;
    const now = new Date(Math.max(Date.now(), old ? Date.parse(old.updatedAt) + 1 : 0)).toISOString();
    const name = String(body.name || (action === 'duplicate' ? `${old!.name} 副本` : old?.name || '未命名世界')).trim().slice(0,60);
    const save: WorldSaveData = {
      version: 1, storage:'local', id:dest, name, scenarioId:incoming.scenarioId, scenarioTitle:incoming.scenarioTitle,
      createdAt: dest === id ? old!.createdAt : now, updatedAt:now,
      thumbnailUrl: incoming.thumbnailDataUrl || old?.thumbnailUrl || incoming.thumbnailUrl,
      session:{...incoming.session, activeWorldSaveId:dest, activeWorldSaveName:name, activeWorldSaveStorage:'local', lastWorldSavedAt:now},
    };
    if (!valid(save,dest)) throw new SaveError(400,'存档不完整，未替换原文件。');
    // Never rotate a broken primary over the only readable backup.
    if (dest === id && found?.recovered) await replaceFileAtomically(file(dest), JSON.stringify(save));
    else await writeAtomically(file(dest), JSON.stringify(save), previous(dest));
    cache.delete(dest);
    return action === 'write' && body.receiptOnly ? {receipt:{id:dest,name,updatedAt:now}} : {save};
  }
  app.post(`${prefix}/:action`, async (req, res) => {
    res.setHeader('Cache-Control','no-store');
    const host = req.get('host') || '';
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '') ||
        !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) || req.get('origin') !== `http://${host}` ||
        !req.is('application/json') || req.get('X-World-Gate-Local') !== '1') {
      res.status(403).json({error:'仅限本机游戏页面。'}); return;
    }
    const work = tail.then(() => run(req.params.action, req.body));
    tail = work.then(() => {}, () => {});
    try { res.json(await work); }
    catch (error) {
      if (error instanceof SaveError) res.status(error.status).json({error:error.message});
      else res.status(500).json({error:'本机存档文件读写失败，请检查硬盘空间和文件权限。'});
    }
  });
}
