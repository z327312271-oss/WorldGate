import { useEffect, useState } from "react";
import type { GameSettings } from "../config/defaultSettings";
import { generateLoaderTexts } from "../lib/api";
import type { Scenario } from "../types/game";

type LoaderText = {
  title: string;
  desc: string;
};

const fallbackByScenario = (scenario?: Scenario): LoaderText => {
  if (!scenario) {
    return {
      title: "正在准备世界...",
      desc: "正在整理场景、角色和可探索内容，请稍候",
    };
  }

  const combinedStr = [
    scenario.id,
    scenario.title,
    scenario.description,
  ]
    .join(" ")
    .toLowerCase();

  if (
    combinedStr.includes("cyber") ||
    combinedStr.includes("neon") ||
    combinedStr.includes("黑客") ||
    combinedStr.includes("赛博") ||
    combinedStr.includes("科技") ||
    combinedStr.includes("科幻") ||
    combinedStr.includes("未来") ||
    combinedStr.includes("ai")
  ) {
    return {
      title: "正在连接场景...",
      desc: "正在加载地点、线索和可探索内容",
    };
  }

  if (
    combinedStr.includes("dungeon") ||
    combinedStr.includes("地牢") ||
    combinedStr.includes("恶魔") ||
    combinedStr.includes("骑士") ||
    combinedStr.includes("奇幻") ||
    combinedStr.includes("剑") ||
    combinedStr.includes("魔术") ||
    combinedStr.includes("魔法") ||
    combinedStr.includes("冒险") ||
    combinedStr.includes("史诗") ||
    combinedStr.includes("转生")
  ) {
    return {
      title: "正在生成场景...",
      desc: "正在整理地点、角色和可探索内容",
    };
  }

  if (
    combinedStr.includes("悬疑") ||
    combinedStr.includes("推理") ||
    combinedStr.includes("侦探") ||
    combinedStr.includes("恐怖") ||
    combinedStr.includes("解谜") ||
    combinedStr.includes("密室")
  ) {
    return {
      title: "正在整理现场...",
      desc: "正在准备线索和下一段场景",
    };
  }

  if (
    combinedStr.includes("恋爱") ||
    combinedStr.includes("日常") ||
    combinedStr.includes("校园") ||
    combinedStr.includes("治愈") ||
    combinedStr.includes("甜") ||
    combinedStr.includes("喜剧")
  ) {
    return {
      title: "正在准备下一幕...",
      desc: "正在整理对话、关系和场景变化",
    };
  }

  return {
    title: "正在准备下一幕...",
    desc: "正在整理场景、角色和可探索内容，请稍候",
  };
};

export function useLoaderTexts(
  scenarios: Scenario[],
  selectedScenarioId: string,
  settings: GameSettings,
  enabled = true,
) {
  const [dynamicLoaderTexts, setDynamicLoaderTexts] = useState<
    Record<string, LoaderText>
  >({});

  const activeScenario =
    scenarios.find((scenario) => scenario.id === selectedScenarioId) ||
    scenarios[0];

  useEffect(() => {
    // A prepared desktop journey should not spend an API call on a loading caption.
    if (import.meta.env?.VITE_LOCAL_PLAYTEST === "yes") return;
    if (!enabled || !activeScenario?.id || dynamicLoaderTexts[activeScenario.id]) return;

    const fetchLoaderTexts = async () => {
      try {
        const data = await generateLoaderTexts(activeScenario, settings);
        if (!data) return;

        setDynamicLoaderTexts((prev) => ({
          ...prev,
          [activeScenario.id]: {
            title: data.title || "正在准备下一幕...",
            desc:
              data.desc ||
              "正在整理场景、角色和可探索内容，请稍候",
          },
        }));
      } catch (err) {
        console.error("Failed to load scenario loader text:", err);
      }
    };

    fetchLoaderTexts();
  }, [activeScenario, dynamicLoaderTexts, settings, enabled]);

  const getLoaderTexts = () => {
    if (activeScenario?.id && dynamicLoaderTexts[activeScenario.id]) {
      return dynamicLoaderTexts[activeScenario.id];
    }
    return fallbackByScenario(activeScenario);
  };

  return { getLoaderTexts };
}
