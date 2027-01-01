import type { WorldSaveData, WorldSaveSummary } from '../types/game';
import type { SaveReceipt, WriteLocalWorldSaveParams } from './localWorldSaveWrite';
import { normalizeSave } from './localWorldSaveStore';

// Deliberately never use the configurable API base or public snapshot endpoint.
export function localDiskEnabled() {
  return !!import.meta.env?.DEV && typeof location !== 'undefined' && location.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
    (location.pathname === '/' || location.pathname === '/index.html');
}
export function isDiskId(id: string | null | undefined) {
  return !!id && /^disk_[0-9a-f]{32}$/.test(id);
}
export function writeToDisk(id?: string | null) {
  return localDiskEnabled() && (!id || isDiskId(id));
}
export async function diskRequest<T>(action: string, data: object): Promise<T> {
  if (!import.meta.env?.DEV || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol !== 'http:') {
    throw new Error('文件存档仅限本机开发服务。');
  }
  const res = await fetch(`/api/local-player-saves/${action}`, {
    method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
    headers: {'Content-Type':'application/json','X-World-Gate-Local':'1'},
    body: JSON.stringify(data), signal: AbortSignal.timeout(30000),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result) throw new Error(result?.error || '无法连接本机文件存档，请检查本地游戏服务。');
  return result;
}
export async function diskRows() {
  return (await diskRequest<{rows: WorldSaveSummary[]}>('list', {})).rows;
}
export async function diskSave(action: 'read' | 'duplicate' | 'rename', id: string, name?: string) {
  const {save} = await diskRequest<{save:WorldSaveData}>(action, {id,name});
  return normalizeSave(save).data;
}
export function commitDiskSave(params: WriteLocalWorldSaveParams, receiptOnly: true): Promise<SaveReceipt>;
export function commitDiskSave(params: WriteLocalWorldSaveParams, receiptOnly: false): Promise<WorldSaveData>;
export async function commitDiskSave(params: WriteLocalWorldSaveParams, receiptOnly: boolean) {
  const result = await diskRequest<{save:WorldSaveData; receipt:SaveReceipt}>('write', {
    ...params, expectedUpdatedAt: params.session.lastWorldSavedAt, receiptOnly,
  });
  return receiptOnly ? result.receipt : result.save;
}
