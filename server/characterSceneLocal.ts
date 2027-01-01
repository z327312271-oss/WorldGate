import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { mergeSceneIslandOutlines } from "./characterSceneIsland";
import type {
  SceneIslandCandidate,
  SceneIslandPlannedState,
} from "./characterSceneIsland";

const ROOT = process.cwd();
const MODEL_PATH = path.resolve(
  process.env.CHARACTER_SCENE_LOCAL_MODEL ||
    ".local/person-segmentation/yolo26/yolo26s-dynamic.onnx",
);
const WORKER_PATH = path.resolve("server/character-scene-island-worker.py");
let queue: Promise<unknown> = Promise.resolve();

type LocalWorkerCandidate = {
  personIndex: number;
  bodyBox: [number, number, number, number];
  polygon: number[][];
  acceptedRegionIds: number[];
  neighborFallback: number[];
  touchesImageEdge: boolean;
};

export type LocalSceneIslandReport = {
  model: string;
  analysisSize: [number, number];
  // The worker returns body boxes at analysisSize but polygons at its input size.
  sourceSize: [number, number];
  detectionMs: number;
  comparisonMs: number;
  people: Array<{ box: [number, number, number, number]; score: number }>;
  objects: Array<{ box: [number, number, number, number]; score: number; label: string }>;
  candidates: LocalWorkerCandidate[];
  regions: Array<Record<string, unknown>>;
  regionCount?: number;
  acceptedRegionCount?: number;
  rejectedReasonCounts?: Record<string, number>;
  regionsTruncated?: boolean;
  parameters: Record<string, unknown>;
  change: Record<string, unknown>;
};

function pythonPath() {
  const bundled = path.join(
    os.homedir(),
    ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe",
  );
  return (
    process.env.CHARACTER_SCENE_LOCAL_PYTHON ||
    (process.platform === "win32" && existsSync(bundled) ? bundled : "python3")
  );
}

function runWorker(input: object): Promise<LocalSceneIslandReport> {
  const run = () =>
    new Promise<LocalSceneIslandReport>((resolve, reject) => {
      const child = spawn(pythonPath(), [WORKER_PATH], {
        cwd: ROOT,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          PYTHONIOENCODING: "utf-8",
        },
      });
      let output = "";
      let errors = "";
      const timeout = setTimeout(() => {
        child.kill();
        reject(new Error("人物场景岛本地检测超时。"));
      }, 120000);
      child.stdout.on("data", (data) => {
        output += data.toString();
        if (output.length > 4_000_000) {
          child.kill();
          reject(new Error("人物场景岛本地检测响应过大。"));
        }
      });
      child.stderr.on("data", (data) => {
        errors = (errors + data.toString()).slice(-6000);
      });
      child.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.once("close", (code) => {
        clearTimeout(timeout);
        if (code !== 0) {
          reject(new Error(errors || "人物场景岛本地检测失败。"));
          return;
        }
        try {
          resolve(JSON.parse(output) as LocalSceneIslandReport);
        } catch {
          reject(new Error("人物场景岛本地检测结果无效。"));
        }
      });
      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify(input));
    });
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}

function scalePoint(
  point: number[],
  source: { width: number; height: number },
  target: { width: number; height: number },
) {
  return {
    x: Math.round((Number(point[0]) / source.width) * target.width),
    y: Math.round((Number(point[1]) / source.height) * target.height),
  };
}

function scaleBox(
  box: [number, number, number, number],
  source: { width: number; height: number },
  target: { width: number; height: number },
) {
  return {
    left: Math.round((box[0] / source.width) * target.width),
    top: Math.round((box[1] / source.height) * target.height),
    right: Math.round((box[2] / source.width) * target.width),
    bottom: Math.round((box[3] / source.height) * target.height),
  };
}

function center(box: { left: number; top: number; right: number; bottom: number }) {
  return {
    x: (box.left + box.right) / 2,
    y: (box.top + box.bottom) / 2,
  };
}

function containsWithMargin(
  outer: { left: number; top: number; right: number; bottom: number },
  inner: { left: number; top: number; right: number; bottom: number },
  marginRatio = 0.2,
) {
  const width = Math.max(1, outer.right - outer.left);
  const height = Math.max(1, outer.bottom - outer.top);
  return (
    inner.left >= outer.left - width * marginRatio &&
    inner.top >= outer.top - height * marginRatio &&
    inner.right <= outer.right + width * marginRatio &&
    inner.bottom <= outer.bottom + height * marginRatio
  );
}

type Rect = SceneIslandCandidate["subjectRect"];

function intersects(a: Rect, b: Rect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

// A wide sleeve or a narrow prop may be outside the body box. Require a
// substantial shared body in both directions, not just adjacent outlines.
function isStrongMatch(
  a: Rect, b: Rect, candidate: LocalWorkerCandidate, report: LocalSceneIslandReport,
  sourceSize: { width: number; height: number },
) {
  const overlap = (Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const area = (r: Rect) => (r.right - r.left) * (r.bottom - r.top);
  if (!intersects(a, b) || overlap <= 0) return false;
  const larger = Math.max(area(a), area(b));
  if (overlap >= 0.55 * larger) return true;
  // An asymmetric pose (e.g. a tail on one side, pet on the other) can
  // shift the two boxes apart. Only bridge a borderline match when a
  // substantial, uniquely owned change spans BOTH centres on the same image.
  if (overlap < 0.5 * larger) return false;
  const [width, height] = report.analysisSize;
  const centres = [center(a), center(b)].map(p => ({
    x: p.x * width / sourceSize.width, y: p.y * height / sourceSize.height,
  }));
  const [x, y, right, bottom] = candidate.bodyBox;
  return report.regions?.some(region => {
    const box = region.box;
    if (region.owner !== candidate.personIndex || !candidate.acceptedRegionIds.includes(Number(region.id)) ||
        !Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite) ||
        typeof region.area !== "number" || region.area < (right - x) * (bottom - y) / 3) return false;
    return centres.every(p => p.x >= box[0] && p.x < box[2] && p.y >= box[1] && p.y < box[3]);
  }) ?? false;
}

function alignCandidates(
  report: LocalSceneIslandReport,
  llmCandidates: SceneIslandCandidate[],
  plannedStates: SceneIslandPlannedState[],
  sourceSize: { width: number; height: number },
) {
  if (plannedStates.length !== llmCandidates.length || new Set(llmCandidates.map(c => c.plannedIndex)).size !== plannedStates.length) {
    throw new Error(
      `本地人物检测到 ${report.candidates.length} 人，规划人物为 ${llmCandidates.length} 人。`,
    );
  }
  const local = report.candidates
    .map((candidate) => ({
      candidate,
      body: scaleBox(
        candidate.bodyBox,
        { width: report.analysisSize[0], height: report.analysisSize[1] },
        sourceSize,
      ),
    }))
    .sort((a, b) => center(a.body).x - center(b.body).x);
  const vision = [...llmCandidates].sort(
    (a, b) => center(a.subjectRect).x - center(b.subjectRect).x,
  );
  if (local.length !== vision.length || local.some(({ body }, i) => !containsWithMargin(vision[i].subjectRect, body))) {
    // One spurious detection (e.g. a tail) must not discard a different
    // character's paired-image evidence. Never guess which of two boxes is real.
    const candidates = plannedStates.map(state => {
      const verified = vision.find(v => v.plannedIndex === state.plannedIndex && v.characterName === state.characterName);
      if (!verified) throw new Error(`本地人物检测与核验身份不一致：${state.characterName}。`);
      const overlaps = local.filter(({ body }) => intersects(body, verified.subjectRect));
      const match = overlaps.length === 1 ? overlaps[0] : undefined;
      if (!match || match.candidate.neighborFallback.length || match.candidate.touchesImageEdge ||
          !match.candidate.acceptedRegionIds?.length ||
          !isStrongMatch(verified.subjectRect, match.body, match.candidate, report, sourceSize) ||
          vision.some(v => v !== verified && intersects(v.subjectRect, match.body))) {
        return { vision: verified, body: verified.subjectRect, local: null };
      }
      return { vision: verified, body: match.body, local: match.candidate };
    });
    if (!candidates.some(c => c.local)) throw new Error(`本地人物检测到 ${local.length} 人，规划人物为 ${vision.length} 人，无法唯一匹配。`);
    return { matched: candidates, guards: [...local.map(x => x.body), ...vision.map(x => x.subjectRect)] };
  }
  const matched = local.map((item, index) => {
    const expected = vision[index];
    return { local: item.candidate, vision: expected, body: item.body };
  });
  // Geometry is matched in screen order. Package ids, dialogue and crops are
  // consumed in the original plan order, which need not be left to right.
  const byIndex = new Map(matched.map(item => [item.vision.plannedIndex, item]));
  const ordered = plannedStates.map(state => {
    const item = byIndex.get(state.plannedIndex);
    if (!item || item.vision.characterName !== state.characterName) {
      throw new Error(`本地人物检测与核验身份不一致：${state.characterName}。`);
    }
    return item;
  });
  return { matched: ordered, guards: null };
}

export async function detectLocalSceneIslands(options: {
  emptyBuffer: Buffer;
  fullBuffer: Buffer;
  sourceSize: { width: number; height: number };
  plannedStates: SceneIslandPlannedState[];
  llmCandidates: SceneIslandCandidate[];
}): Promise<{
  candidates: SceneIslandCandidate[];
  report: LocalSceneIslandReport;
}> {
  if (!existsSync(MODEL_PATH)) {
    throw new Error(`缺少本地 YOLO26s 模型：${MODEL_PATH}`);
  }
  const temporaryDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), "world-gate-scene-island-"),
  );
  try {
    const emptyPath = path.join(temporaryDirectory, "empty.jpg");
    const fullPath = path.join(temporaryDirectory, "full.jpg");
    await Promise.all([
      fs.writeFile(emptyPath, options.emptyBuffer),
      fs.writeFile(fullPath, options.fullBuffer),
    ]);
    const report = await runWorker({
      emptyPath,
      fullPath,
      modelPath: MODEL_PATH,
    });
    const candidates = localSceneIslandCandidates(report, options);
    return { candidates, report };
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

export function localSceneIslandCandidates(report: LocalSceneIslandReport, options: {
  sourceSize: { width: number; height: number };
  plannedStates: SceneIslandPlannedState[];
  llmCandidates: SceneIslandCandidate[];
}) {
  const { matched, guards } = alignCandidates(
    report,
    options.llmCandidates,
    options.plannedStates,
    options.sourceSize,
  );
  const polygonSize = {
    width: report.sourceSize[0],
    height: report.sourceSize[1],
  };
  const bodies = matched.map(item => item.body);
  return matched.map(({ local, vision, body }, index): SceneIslandCandidate => {
    const fallback = () => ({ ...vision, visionFallback: true, notes: `保留双图核验轮廓。${vision.notes}` });
    if (!local) return fallback();
    const localPolygon = local.polygon.map((point) =>
      scalePoint(point, polygonSize, options.sourceSize),
    );
    const neighbors = guards ? guards.filter(rect => rect !== vision.subjectRect) : bodies;
    const polygon = mergeSceneIslandOutlines(localPolygon, vision, body, neighbors);
    if (guards && polygon === localPolygon) return fallback();
    return {
      ...options.plannedStates[index],
      coordinateWidth: options.sourceSize.width,
      coordinateHeight: options.sourceSize.height,
      rawPolygon: local.polygon,
      polygon,
      rawSubjectRect: [
        local.bodyBox[0],
        local.bodyBox[1],
        local.bodyBox[2],
        local.bodyBox[3],
      ],
      subjectRect: body,
      includedObjectIds: vision.includedObjectIds,
      notes: [
        polygon === localPolygon ? "采用本地紧凑场景岛。" : "合并本地人物范围与双图核对轮廓。",
        local.neighborFallback.length
          ? `检测到与其他人物范围冲突，已回退人物本体范围：${local.neighborFallback.join(",")}`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    };
  });
}
