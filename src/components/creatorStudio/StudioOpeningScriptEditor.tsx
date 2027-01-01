import React from "react";
import { Sparkles, Trash2 } from "lucide-react";
import type { StudioOpeningScriptControls } from "./studioTypes";

export function StudioOpeningScriptEditor({
  controls,
}: {
  controls: StudioOpeningScriptControls;
}) {
  const [idea, setIdea] = React.useState("");
  const script = controls.script;
  const [preferredCharacterId, setPreferredCharacterId] = React.useState(
    () => script?.characterId || "",
  );
  React.useEffect(() => {
    if (script?.characterId) {
      setPreferredCharacterId(script.characterId);
    } else if (!script) {
      setPreferredCharacterId("");
    }
  }, [script?.characterId, script]);
  const selectedCharacterId = script?.characterId || preferredCharacterId;
  const narration = script?.narration || "";
  const characterOpening = script?.characterOpening || "";
  const portraitMood = script?.portraitMood || "";

  const updateFields = (patch: {
    characterId?: string;
    characterName?: string;
    narration?: string;
    characterOpening?: string;
    portraitMood?: string;
  }) => {
    const nextCharId =
      patch.characterId !== undefined ? patch.characterId : selectedCharacterId;
    const matchedChar = controls.characters.find((c) => c.id === nextCharId);
    const nextCharName =
      patch.characterName !== undefined
        ? patch.characterName
        : matchedChar?.name || (nextCharId ? script?.characterName : undefined);
    const nextNarration = patch.narration !== undefined ? patch.narration : narration;
    const nextOpening =
      patch.characterOpening !== undefined ? patch.characterOpening : characterOpening;
    const nextMood = patch.portraitMood !== undefined ? patch.portraitMood : portraitMood;
    if (!nextNarration.trim() && !nextOpening.trim()) {
      controls.onChange(undefined);
      return;
    }
    controls.onChange({
      ...(nextCharId ? { characterId: nextCharId } : {}),
      ...(nextCharName ? { characterName: nextCharName } : {}),
      ...(nextNarration.trim() ? { narration: nextNarration } : {}),
      characterOpening: nextOpening,
      ...(nextMood.trim() ? { portraitMood: nextMood.trim() } : {}),
      updatedAt: Date.now(),
    });
  };

  return (
    <section
      data-testid="studio-opening-script-panel"
      className="mb-8 rounded-xl border border-white/10 bg-[#0d1016] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white/92">
            开局第一幕（旁白 + 角色开场白）
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-white/50">
            首次进入此世界时，由该角色在出生点直接演出来；留空则安静进入全景画面。
          </p>
        </div>
        {(narration.trim() || characterOpening.trim()) && (
          <button
            type="button"
            disabled={controls.generating}
            onClick={() => controls.onChange(undefined)}
            data-testid="studio-opening-clear"
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-white/50 transition hover:border-red-400/35 hover:text-red-200 disabled:opacity-40"
          >
            <Trash2 size={12} />
            清空
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,220px)_1fr]">
        <label className="flex flex-col gap-1.5 text-xs text-white/65">
          <span>开场角色</span>
          <select
            data-testid="studio-opening-character"
            value={selectedCharacterId}
            disabled={controls.generating}
            onChange={(event) => {
              const id = event.target.value;
              setPreferredCharacterId(id);
              const picked = controls.characters.find((c) => c.id === id);
              updateFields({
                characterId: id || undefined,
                characterName: picked?.name || undefined,
              });
            }}
            className="h-9 rounded-md border border-white/12 bg-[#07080a] px-2.5 text-xs text-white/90 outline-none focus:border-border-gold/55"
          >
            <option value="">自动（出生点第一位角色）</option>
            {controls.characters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
                {ch.atStartingScene ? " · 出生点" : ""}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-col gap-1.5 text-xs text-white/65">
          <span>一句话开局灵感（可选）</span>
          <div className="flex gap-2">
            <input
              type="text"
              data-testid="studio-opening-idea"
              value={idea}
              disabled={controls.generating}
              onChange={(event) => setIdea(event.target.value)}
              placeholder="例如：100天内让20人告白，开局砸烂赛钱箱（留空则顺世界设定自动起势）"
              className="h-9 min-w-0 flex-1 rounded-md border border-white/12 bg-[#07080a] px-3 text-xs text-white/90 placeholder:text-white/30 outline-none focus:border-border-gold/55"
            />
            <button
              type="button"
              data-testid="studio-opening-generate"
              disabled={controls.generating || controls.characters.length === 0}
              onClick={() =>
                controls.onGenerate({
                  characterId: selectedCharacterId || undefined,
                  userIdea: idea.trim() || undefined,
                })
              }
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border-gold/50 bg-border-gold/16 px-3 text-xs font-medium text-border-gold transition hover:bg-border-gold/26 disabled:opacity-40"
            >
              <Sparkles size={13} />
              <span>{controls.generating ? "正在编写…" : "AI 生成开场白"}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        <label className="flex flex-col gap-1.5 text-xs text-white/65">
          <span>开局旁白（你的视角、如何来到这里或眼前处境，可选）</span>
          <textarea
            data-testid="studio-opening-narration"
            rows={3}
            value={narration}
            disabled={controls.generating}
            onChange={(event) => updateFields({ narration: event.target.value })}
            placeholder="例如：耳边那句「一百天，二十个」的余音还没散干净，你整个人就已经砸进了博丽神社的赛钱箱里……"
            className="w-full resize-y rounded-md border border-white/12 bg-[#07080a] px-3 py-2 text-xs leading-6 text-white/90 placeholder:text-white/28 outline-none focus:border-border-gold/55"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs text-white/65">
          <span>角色开场白（对方开口说的第一段话，可直接手改）</span>
          <textarea
            data-testid="studio-opening-speech"
            rows={5}
            value={characterOpening}
            disabled={controls.generating}
            onChange={(event) => updateFields({ characterOpening: event.target.value })}
            placeholder="支持像酒馆角色卡一样直接手写：微动作单独成行，台词用「……」。"
            className="w-full resize-y rounded-md border border-white/12 bg-[#07080a] px-3 py-2 text-xs leading-6 text-white/90 placeholder:text-white/28 outline-none focus:border-border-gold/55"
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          {controls.errorMessage ? (
            <span className="text-red-300">{controls.errorMessage}</span>
          ) : controls.statusMessage ? (
            <span className="text-border-gold/85">{controls.statusMessage}</span>
          ) : (
            <span className="text-white/38">
              修改后点击「保存到世界」或直接点右上角「开始游玩」即刻生效。
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid="studio-opening-save"
          disabled={controls.generating}
          onClick={() => controls.onSave()}
          className="rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white/85 transition hover:border-border-gold/45 hover:text-border-gold disabled:opacity-40"
        >
          保存到世界
        </button>
      </div>
    </section>
  );
}
