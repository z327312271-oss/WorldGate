import { Inflate, Zip, ZipPassThrough } from "three/addons/libs/fflate.module.js";
import type { Scenario } from "../types/game";
import { cleanProjectData, projectMediaSlots } from "./creatorProjectMedia";
import {
  animationPortraits, CHARACTER_RUNTIME, decodeAnimationBank, DEFAULT_ANIMATION_SETTINGS, isSupportedCharacterRuntime,
  validateAnimationReport, type CharacterAnimationBinding,
} from "./characterAnimationAssets";

const MB = 1024 ** 2;
// In-memory ZIP has a bounded first-version budget; do not silently truncate larger worlds.
export const PROJECT_LIMITS = { archive: 512 * MB, total: 512 * MB, file: 64 * MB, json: 16 * MB, entries: 4096 };
export type ArchiveBudget = Readonly<{ archive: number; total: number }>;
// Explicit file-backed operations only. ZIP32, per-entry and JSON limits stay unchanged.
export const PROJECT_FILE_BUDGET: ArchiveBudget = Object.freeze({ archive: 3 * 1024 * MB, total: 3 * 1024 * MB });
export const PROJECT_FORMAT = "world-gate.creator-project";
export const ASSET_REF = /^asset:\/\/sha256\/([a-f0-9]{64})$/;
const MIME_EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  "image/avif": "avif", "application/json": "json", "application/gzip": "gz",
  "audio/mpeg": "mp3", "audio/wav": "wav", "audio/ogg": "ogg",
};
export type ProjectAsset = { id: string; path: string; mimeType: string; bytes: number };
export type ArchiveProgress = (message: string) => void;
export type AssetReader = (url: string) => Promise<{ bytes: Uint8Array; mimeType: string }>;
export const PROJECT_IO_CHUNK = 1024 * 1024;
export type ArchiveSource = { size: number; readAt(offset: number, length: number): Promise<Uint8Array> };
export type ArchiveInput = Blob | Uint8Array | ArchiveSource;
export type ArchiveSink = { write(bytes: Uint8Array): Promise<unknown> };
export function creatorArchiveBudget(budget: ArchiveBudget = PROJECT_LIMITS, input?: ArchiveInput): ArchiveBudget {
  assert(budget && [budget.archive, budget.total].every(value =>
    Number.isSafeInteger(value) && value > 0 && value <= PROJECT_FILE_BUDGET.archive), "工程容量预算无效（文件链最多 3GiB）。");
  assert(!(input instanceof Uint8Array) ||
    budget.archive <= PROJECT_LIMITS.archive && budget.total <= PROJECT_LIMITS.total,
  "数组工程接口最多 512MiB；大工程必须使用文件范围读取。");
  return { archive: budget.archive, total: budget.total };
}
export type FileProof = { version: 1; bytes: number; blockSize: number; hashes: string[] };
export type ZipEntry = {
  name: string; method: number; flags: number; crc: number;
  bytes: number; compressedBytes: number; localOffset: number; dataOffset: number; recordEnd: number;
};
export function archiveSource(input: ArchiveInput): ArchiveSource {
  if (input instanceof Uint8Array) return {
    size: input.byteLength,
    readAt: async (offset, length) => input.slice(offset, offset + length),
  };
  if ("readAt" in input) return input;
  return { size: input.size, readAt: async (offset, length) =>
    new Uint8Array(await input.slice(offset, offset + length).arrayBuffer()) };
}
export async function readArchiveRange(input: ArchiveInput, offset: number, length: number, signal?: AbortSignal) {
  const source = archiveSource(input);
  assert(Number.isSafeInteger(source.size) && source.size >= 0 &&
    Number.isSafeInteger(offset) && Number.isSafeInteger(length) && offset >= 0 && length >= 0 &&
    offset + length <= source.size && length <= PROJECT_LIMITS.file, "工程读取范围或大小无效。");
  const bytes = new Uint8Array(length);
  for (let position = 0; position < length; position += PROJECT_IO_CHUNK) {
    signal?.throwIfAborted();
    const count = Math.min(PROJECT_IO_CHUNK, length - position);
    const part = await source.readAt(offset + position, count);
    assert(part instanceof Uint8Array && part.length === count, "工程文件发生变化或读取不完整。");
    bytes.set(part, position);
  }
  signal?.throwIfAborted();
  return bytes;
}
export async function createFileProof(input: ArchiveInput, signal?: AbortSignal, budget: ArchiveBudget = PROJECT_LIMITS): Promise<FileProof> {
  budget = creatorArchiveBudget(budget, input);
  const source = archiveSource(input);
  assert(Number.isSafeInteger(source.size) && source.size >= 0 && source.size <= budget.archive, "工程文件超过大小限制。");
  const proof: FileProof = { version: 1, bytes: source.size, blockSize: PROJECT_IO_CHUNK, hashes: [] };
  for (let offset = 0; offset < source.size; offset += proof.blockSize) {
    proof.hashes.push(await projectDigest(await readArchiveRange(source, offset, Math.min(proof.blockSize, source.size - offset), signal)));
  }
  signal?.throwIfAborted();
  return proof;
}
export function sameFileProof(a: FileProof | undefined, b: FileProof | undefined) {
  return Boolean(a && b && a.version === 1 && b.version === 1 && a.bytes === b.bytes &&
    a.blockSize === PROJECT_IO_CHUNK && b.blockSize === PROJECT_IO_CHUNK &&
    a.hashes.length === Math.ceil(a.bytes / a.blockSize) && a.hashes.length === b.hashes.length &&
    a.hashes.every((hash, i) => /^[a-f0-9]{64}$/.test(hash) && hash === b.hashes[i]));
}
export async function copyArchiveSource(input: ArchiveInput, sink: ArchiveSink, signal?: AbortSignal, budget: ArchiveBudget = PROJECT_LIMITS) {
  budget = creatorArchiveBudget(budget, input);
  const source = archiveSource(input);
  assert(Number.isSafeInteger(source.size) && source.size >= 0 && source.size <= budget.archive, "工程文件超过大小限制。");
  for (let offset = 0; offset < source.size; offset += PROJECT_IO_CHUNK) {
    await sink.write(await readArchiveRange(source, offset, Math.min(PROJECT_IO_CHUNK, source.size - offset), signal));
  }
  signal?.throwIfAborted();
}
export async function projectDigest(bytes: Uint8Array | ArrayBuffer) {
  if (!globalThis.crypto?.subtle) throw new Error("完整工程的校验需要 HTTPS 或 localhost，请在安全连接中打开游戏。");
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function parseJson(bytes: Uint8Array) {
  assert(bytes.length <= PROJECT_LIMITS.json, "工程 JSON 超过 16MiB 限制。");
  return cleanProjectData(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
}
function imageSignature(bytes: Uint8Array, mime: string) {
  const s = new TextDecoder("latin1").decode(bytes.subarray(0, 16));
  return mime === "image/png" ? bytes[0] === 137 && s.slice(1, 4) === "PNG"
    : mime === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216
    : mime === "image/webp" ? s.startsWith("RIFF") && s.slice(8, 12) === "WEBP"
    : mime === "image/gif" ? s.startsWith("GIF8")
    : mime === "image/avif" ? s.slice(4, 8) === "ftyp" && /avif|avis/.test(s)
    : mime === "application/gzip" ? bytes[0] === 31 && bytes[1] === 139
    : mime === "audio/wav" ? s.startsWith("RIFF") && s.slice(8, 12) === "WAVE"
    : mime === "audio/ogg" ? s.startsWith("OggS")
    : mime === "audio/mpeg" ? s.startsWith("ID3") || bytes[0] === 255 && (bytes[1] & 224) === 224
    : mime === "application/json";
}
function validateAsset(bytes: Uint8Array, mime: string) {
  assert(MIME_EXT[mime] && bytes.length > 0 && bytes.length <= PROJECT_LIMITS.file, "素材类型或大小不支持（单文件最多 64MiB）。");
  assert(imageSignature(bytes, mime), `素材真实格式与 ${mime} 不符。`);
  if (mime === "application/json") parseJson(bytes);
}

async function validateBindings(scenario: Scenario, bindings: CharacterAnimationBinding[],
  assets: Map<string, ProjectAsset>, read: (id: string) => ReturnType<AssetReader>) {
  const portraits = animationPortraits(scenario), seen = new Set<string>(), decoded = new Set<string>();
  const get = (ref: string) => {
    const id = typeof ref === "string" && ref.match(ASSET_REF)?.[1];
    assert(id && assets.has(id), `动画素材缺失：${String(ref).slice(0, 100)}`);
    return assets.get(id)!;
  };
  for (const binding of bindings) {
    const key = JSON.stringify([binding.characterId, binding.portraitKind, binding.portraitId]);
    assert(!seen.has(key), "人物动画绑定重复。"); seen.add(key);
    const portrait = portraits.find(p => p.characterId === binding.characterId &&
      p.portraitId === binding.portraitId && p.portraitKind === binding.portraitKind);
    assert(portrait && portrait.source === binding.source, "人物动画源图与立绘版本不一致。");
    assert(isSupportedCharacterRuntime(binding.runtimeVersion), "不支持的人物播放器版本。");
    assert(get(binding.source).mimeType.startsWith("image/"), "人物动画源图不是图片。");
    const reportAsset = get(binding.report);
    assert(reportAsset.mimeType === "application/json", "人物动画报告格式不正确。");
    const report = parseJson((await read(reportAsset.id)).bytes);
    const names = validateAnimationReport(report);
    assert(binding.files && Object.keys(binding.files).length === names.length, "人物动画文件清单不完整。");
    for (const name of names) {
      const asset = get(binding.files[name]);
      assert(asset.mimeType === (name.endsWith(".gz") ? "application/gzip" : "image/webp"), `动画素材格式不正确：${name}`);
    }
    for (const bank of [report.face, report.body]) {
      const asset = get(binding.files[bank.file]);
      assert(asset.bytes === bank.bytes && binding.files[bank.file] === `asset://sha256/${bank.sha256}`, "动画算子与报告摘要不一致。");
      if (!decoded.has(bank.sha256)) {
        await decodeAnimationBank((await read(asset.id)).bytes, bank.decodedBytes);
        decoded.add(bank.sha256);
      }
    }
    const s = binding.settings;
    assert(s && ["eyes", "head", "blink", "breath"].every(k => typeof s[k] === "boolean") &&
      ["eyeStrength", "headStrength", "mouthStrength"].every(k => Number.isFinite(s[k]) && s[k] >= 0 && s[k] <= 1),
    "人物动画参数无效。");
  }
}

// A completed ZIP is not a verified project until openCreatorArchive succeeds.
export async function writeCreatorArchive(input: Scenario, read: AssetReader, sink: ArchiveSink,
  progress: ArchiveProgress = () => {}, signal?: AbortSignal, budget: ArchiveBudget = PROJECT_LIMITS) {
  budget = creatorArchiveBudget(budget);
  const scenario = cleanProjectData(input);
  delete scenario.isBuiltin;
  const portraits = animationPortraits(scenario);
  const animationBindings = (scenario.characterAnimations || []).filter(b => portraits.some(p =>
    p.characterId === b.characterId && p.portraitId === b.portraitId && p.portraitKind === b.portraitKind));
  delete scenario.characterAnimations;
  const assets = new Map<string, ProjectAsset>();
  const manifestAssets: ProjectAsset[] = [], urls = new Map<string, string>();
  let total = 0, written = 0, ended = false, failure: unknown;
  let pending = Promise.resolve();
  const zip = new Zip((error: Error | null, chunk: Uint8Array, final: boolean) => {
    if (error) { failure ||= error; return; }
    if (failure) return;
    written += chunk.length;
    if (written > budget.archive) { failure = new Error("工程包超过本次容量预算，未写入正式文件。"); return; }
    pending = pending.then(async () => {
      if (failure) return;
      signal?.throwIfAborted();
      await sink.write(chunk);
    }).catch(error => { failure ||= error; });
    ended ||= final;
  });
  const drain = async () => {
    await pending;
    if (failure) throw failure;
    signal?.throwIfAborted();
  };
  const append = async (name: string, bytes: Uint8Array) => {
    signal?.throwIfAborted();
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    for (let offset = 0; offset < bytes.length; offset += PROJECT_IO_CHUNK) {
      const end = Math.min(offset + PROJECT_IO_CHUNK, bytes.length);
      entry.push(bytes.subarray(offset, end), end === bytes.length);
      await drain();
    }
    if (!bytes.length) { entry.push(bytes, true); await drain(); }
  };
  const add = async (url: string, label: string) => {
    if (urls.has(url)) return urls.get(url)!;
    try {
      progress(`正在收集素材 ${urls.size + 1}：${label.slice(-100)}`);
      const asset = await read(url);
      asset.mimeType = asset.mimeType.split(";")[0].trim().toLowerCase();
      validateAsset(asset.bytes, asset.mimeType);
      const id = await projectDigest(asset.bytes);
      if (!assets.has(id)) {
        total += asset.bytes.length;
        assert(total <= budget.total && assets.size + 3 <= PROJECT_LIMITS.entries, "工程超过本次容量 / 4096 条目预算，未写入文件。");
        const path = `assets/${id}.${MIME_EXT[asset.mimeType]}`;
        const metadata = { id, path, mimeType: asset.mimeType, bytes: asset.bytes.length };
        assets.set(id, metadata);
        manifestAssets.push(metadata);
        await append(path, asset.bytes);
      }
      const ref = `asset://sha256/${id}`;
      urls.set(url, ref);
      return ref;
    } catch (error) { throw new Error(`素材收集失败：${label}\n${(error as Error).message}`); }
  };
  try {
  for (const slot of projectMediaSlots(scenario)) slot.object[slot.key] = await add(slot.object[slot.key], slot.label);
  for (const b of animationBindings) {
    b.settings = { ...DEFAULT_ANIMATION_SETTINGS, ...b.settings };
    b.source = await add(b.source, `${b.characterId} 动画源图`);
    b.report = await add(b.report, `${b.characterId} 动画报告`);
    for (const [name, url] of Object.entries(b.files)) b.files[name] = await add(url, `${b.characterId} ${name}`);
  }
  const project = new TextEncoder().encode(JSON.stringify({ scenario, animationBindings }));
  assert(project.length <= PROJECT_LIMITS.json, "工程文字超过 16MiB 限制。");
  const manifest = {
    format: PROJECT_FORMAT, version: 1, savedAt: new Date().toISOString(),
    project: "project.json", projectSha256: await projectDigest(project),
    requiredRuntimes: animationBindings.length ? [...new Set(animationBindings.map((b) => b.runtimeVersion))] : [], assets: manifestAssets,
  };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  assert(manifestBytes.length <= PROJECT_LIMITS.json && total + project.length + manifestBytes.length <= budget.total,
    "工程文字或总解包大小超过限制。");
  progress(`正在组包：${assets.size} 份素材，${(total / MB).toFixed(1)} MiB`);
  await append("project.json", project);
  await append("manifest.json", manifestBytes);
  zip.end();
  await drain();
  assert(ended, "工程容器未完成。");
  return { byteLength: written, manifest };
  } catch (error) {
    zip.terminate();
    await pending;
    throw error;
  }
}

function dataView(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
function checkExtra(bytes: Uint8Array) {
  const view = dataView(bytes);
  for (let offset = 0; offset < bytes.length;) {
    assert(offset + 4 <= bytes.length, "ZIP 扩展字段损坏。");
    const id = view.getUint16(offset, true), length = view.getUint16(offset + 2, true);
    assert(id !== 1 && offset + 4 + length <= bytes.length, "不支持 ZIP64 或损坏的扩展字段。");
    offset += 4 + length;
  }
}
export async function inspectCreatorZip(input: ArchiveInput, signal?: AbortSignal, budget: ArchiveBudget = PROJECT_LIMITS) {
  budget = creatorArchiveBudget(budget, input);
  const source = archiveSource(input);
  assert(Number.isSafeInteger(source.size) && source.size >= 22 && source.size <= budget.archive, "工程包超过本次容量预算。");
  const tailOffset = Math.max(0, source.size - 65557);
  const tail = await readArchiveRange(source, tailOffset, source.size - tailOffset, signal), view = dataView(tail);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === tail.length) { end = i; break; }
  }
  assert(end >= 0, "不是完整的 ZIP 工程包。");
  const count = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true), start = view.getUint32(end + 16, true);
  assert(view.getUint16(end + 4, true) === 0 && view.getUint16(end + 6, true) === 0 &&
    view.getUint16(end + 8, true) === count && count >= 2 && count <= PROJECT_LIMITS.entries &&
    size <= 8 * MB && start + size === tailOffset + end, "不支持的分卷、ZIP64 或条目数量。");
  const directory = await readArchiveRange(source, start, size, signal), central = dataView(directory);
  let offset = 0, total = 0;
  const entries = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i++) {
    assert(offset + 46 <= size && central.getUint32(offset, true) === 0x02014b50, "ZIP 目录损坏。");
    const flags = central.getUint16(offset + 8, true), method = central.getUint16(offset + 10, true);
    const crc = central.getUint32(offset + 16, true), compressed = central.getUint32(offset + 20, true), unpacked = central.getUint32(offset + 24, true);
    const n = central.getUint16(offset + 28, true), extra = central.getUint16(offset + 30, true), comment = central.getUint16(offset + 32, true);
    const mode = central.getUint32(offset + 38, true) >>> 16, local = central.getUint32(offset + 42, true);
    assert(offset + 46 + n + extra + comment <= size && central.getUint16(offset + 34, true) === 0, "ZIP 文件名越界或文件跨卷。");
    const name = new TextDecoder("utf-8", { fatal: true }).decode(directory.subarray(offset + 46, offset + 46 + n));
    assert(/^(manifest\.json|project\.json|assets\/[a-f0-9]{64}\.(png|jpg|webp|gif|avif|json|gz|mp3|wav|ogg))$/.test(name) &&
      !entries.has(name.toLowerCase()) && (mode & 0xf000) !== 0xa000, "ZIP 包含非法路径、重复文件或符号链接。");
    assert(!(flags & ~(method === 8 ? 0x080e : 0x0808)) && [0, 8].includes(method) &&
      unpacked <= (name.endsWith(".json") ? PROJECT_LIMITS.json : PROJECT_LIMITS.file) &&
      compressed <= PROJECT_LIMITS.file && (method !== 0 || unpacked === compressed),
    "ZIP 加密、压缩方式或文件大小不支持。");
    checkExtra(directory.subarray(offset + 46 + n, offset + 46 + n + extra));
    total += unpacked;
    assert(total <= budget.total, "ZIP 解包总量超过限制。");
    assert(local + 30 <= start, "ZIP 本地文件头越界。");
    const header = await readArchiveRange(source, local, 30, signal), h = dataView(header);
    assert(h.getUint32(0, true) === 0x04034b50, "ZIP 本地文件头不正确。");
    const localNameSize = h.getUint16(26, true), localExtra = h.getUint16(28, true);
    const dataStart = local + 30 + localNameSize + localExtra;
    assert(dataStart + compressed <= start && h.getUint16(6, true) === flags && h.getUint16(8, true) === method, "ZIP 文件头与目录不一致。");
    const names = await readArchiveRange(source, local + 30, localNameSize + localExtra, signal);
    assert(new TextDecoder("utf-8", { fatal: true }).decode(names.subarray(0, localNameSize)) === name, "ZIP 本地文件名不一致。");
    checkExtra(names.subarray(localNameSize));
    for (const [position, value] of [[14, crc], [18, compressed], [22, unpacked]]) {
      const declared = h.getUint32(position, true);
      assert(declared === value || Boolean(flags & 8) && declared === 0, "ZIP 本地大小或 CRC 不一致。");
    }
    entries.set(name, { name, flags, method, crc, bytes: unpacked, compressedBytes: compressed,
      localOffset: local, dataOffset: dataStart, recordEnd: dataStart + compressed });
    offset += 46 + n + extra + comment;
  }
  assert(offset === size, "ZIP 目录长度不正确。");
  const sorted = [...entries.values()].sort((a, b) => a.localOffset - b.localOffset);
  assert(sorted[0].localOffset === 0, "ZIP 包含未声明的前置内容。");
  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i], boundary = sorted[i + 1]?.localOffset ?? start;
    if (entry.flags & 8) {
      const length = boundary - entry.recordEnd;
      assert(length === 12 || length === 16, "ZIP 数据描述符损坏或范围重叠。");
      const descriptor = dataView(await readArchiveRange(source, entry.recordEnd, length, signal));
      const skip = length === 16 ? 4 : 0;
      assert((!skip || descriptor.getUint32(0, true) === 0x08074b50) &&
        descriptor.getUint32(skip, true) === entry.crc && descriptor.getUint32(skip + 4, true) === entry.compressedBytes &&
        descriptor.getUint32(skip + 8, true) === entry.bytes, "ZIP 数据描述符与目录不一致。");
      entry.recordEnd = boundary;
    }
    assert(entry.recordEnd === boundary, "ZIP 文件范围重叠或存在未声明内容。");
  }
  return entries;
}
async function readZipEntry(source: ArchiveSource, entry: ZipEntry, signal?: AbortSignal) {
  const output = new Uint8Array(entry.bytes);
  let count = 0;
  const crc = new ZipPassThrough(entry.name);
  crc.ondata = () => {};
  const receive = (chunk: Uint8Array, final: boolean) => {
    assert(count + chunk.length <= entry.bytes, `解压超过声明大小：${entry.name}`);
    output.set(chunk, count); count += chunk.length;
    crc.push(chunk, final);
  };
  const inflate = entry.method === 8 ? new Inflate(receive) : undefined;
  const chunkSize = inflate ? 16 * 1024 : PROJECT_IO_CHUNK;
  for (let offset = 0; offset < entry.compressedBytes; offset += chunkSize) {
    const length = Math.min(chunkSize, entry.compressedBytes - offset);
    const chunk = await readArchiveRange(source, entry.dataOffset + offset, length, signal);
    const final = offset + length === entry.compressedBytes;
    if (inflate) inflate.push(chunk, final); else receive(chunk, final);
  }
  if (!entry.compressedBytes) {
    if (inflate) inflate.push(new Uint8Array(), true); else receive(new Uint8Array(), true);
  }
  assert(count === entry.bytes && (crc.crc >>> 0) === entry.crc, `文件长度或 CRC 校验失败：${entry.name}`);
  return output;
}
export async function openCreatorArchive(input: ArchiveInput, progress: ArchiveProgress = () => {}, signal?: AbortSignal,
  budget: ArchiveBudget = PROJECT_LIMITS) {
  budget = creatorArchiveBudget(budget, input);
  const source = archiveSource(input), entries = await inspectCreatorZip(source, signal, budget);
  const read = (name: string) => {
    assert(entries.has(name), `工程缺少文件：${name}`);
    return readZipEntry(source, entries.get(name)!, signal);
  };
  const manifest = parseJson(await read("manifest.json"));
  assert(manifest && manifest.format === PROJECT_FORMAT && manifest.version === 1 && manifest.project === "project.json", "不支持的创作工程版本。");
  assert(Array.isArray(manifest.assets) && Array.isArray(manifest.requiredRuntimes) &&
    manifest.requiredRuntimes.every((v: string) => isSupportedCharacterRuntime(v)), "工程需要不支持的播放器。");
  const projectBytes = await read("project.json");
  assert(await projectDigest(projectBytes) === manifest.projectSha256, "工程文字摘要校验失败。");
  const project = parseJson(projectBytes);
  assert(project && project.scenario && typeof project.scenario.title === "string" && Array.isArray(project.animationBindings), "工程结构不正确。");
  const assets = new Map<string, ProjectAsset>();
  const readAsset = async (id: string) => {
    const item = assets.get(id);
    assert(item, "包内素材不存在。");
    const bytes = await read(item.path);
    validateAsset(bytes, item.mimeType);
    assert(await projectDigest(bytes) === id, `素材摘要校验失败：${item.path}`);
    return { bytes, mimeType: item.mimeType };
  };
  assert(entries.size === manifest.assets.length + 2, "工程中存在清单未声明的文件。");
  for (const item of manifest.assets as ProjectAsset[]) {
    assert(item && /^[a-f0-9]{64}$/.test(item.id) && MIME_EXT[item.mimeType] &&
      item.path === `assets/${item.id}.${MIME_EXT[item.mimeType]}` && !assets.has(item.id) &&
      Number.isSafeInteger(item.bytes) && item.bytes === entries.get(item.path)?.bytes, "资源清单不一致或重复。");
    progress(`正在核验素材 ${assets.size + 1} / ${manifest.assets.length}`);
    assets.set(item.id, item);
    await readAsset(item.id);
  }
  const used = new Set<string>();
  const requireRef = (ref: string, label: string, image = false) => {
    const id = typeof ref === "string" && ref.match(ASSET_REF)?.[1];
    assert(id && assets.has(id), `素材缺失或引用了包外地址：${label}`);
    if (image) assert(assets.get(id)!.mimeType.startsWith("image/") || label.endsWith(".audioUrl") && assets.get(id)!.mimeType.startsWith("audio/"), `显示素材不是图片：${label}`);
    used.add(id);
  };
  for (const slot of projectMediaSlots(project.scenario)) requireRef(slot.object[slot.key], slot.label, true);
  for (const binding of project.animationBindings) {
    requireRef(binding.source, "动画源图"); requireRef(binding.report, "动画报告");
    assert(binding.files && typeof binding.files === "object", "动画文件映射缺失。");
    Object.values(binding.files).forEach(ref => requireRef(ref as string, "动画文件"));
  }
  assert(used.size === assets.size, "工程包含未使用或隐藏的素材。");
  assert(JSON.stringify([...new Set(project.animationBindings.map((b: CharacterAnimationBinding) => b.runtimeVersion))].sort()) ===
    JSON.stringify([...manifest.requiredRuntimes].sort()), "播放器依赖清单不一致。");
  progress("正在核验动画算子");
  await validateBindings(project.scenario, project.animationBindings, assets, readAsset);
  signal?.throwIfAborted();
  return { scenario: project.scenario as Scenario, animationBindings: project.animationBindings as CharacterAnimationBinding[],
    assets, manifest, entries, readAsset };
}

// Compatibility helpers for existing small-array callers; browser file I/O uses the range APIs.
export async function createCreatorArchive(input: Scenario, read: AssetReader, progress: ArchiveProgress = () => {}) {
  const chunks: Uint8Array[] = [];
  const result = await writeCreatorArchive(input, read, { write: async chunk => { chunks.push(chunk.slice()); } }, progress);
  const bytes = new Uint8Array(result.byteLength);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  await openCreatorArchive(bytes);
  return { bytes, manifest: result.manifest };
}
export async function readCreatorArchive(bytes: Uint8Array, progress: ArchiveProgress = () => {}) {
  const opened = await openCreatorArchive(bytes, progress), assets = new Map<string, Awaited<ReturnType<AssetReader>>>();
  for (const id of opened.assets.keys()) assets.set(id, await opened.readAsset(id));
  return { ...opened, assets };
}
