import { readFileSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import { parseScenarioSnapshot } from "./scenarioSnapshot.js";

const snapshot = parseScenarioSnapshot(readFileSync(workerData, "utf8"));
parentPort.postMessage(snapshot, snapshot.cards?.map(card => card.bytes.buffer) ?? []);
