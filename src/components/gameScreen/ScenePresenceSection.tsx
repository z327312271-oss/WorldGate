import { Users, UserRound } from "lucide-react";
import { type MouseEvent } from "react";
import { type buildScenePresenceSummary } from "../../lib/scenePresence";

type Character = { id: string; name: string; stateLabel?: string | null; hotspotId?: string };
type Props = {
  scenePresenceSummary: ReturnType<typeof buildScenePresenceSummary>;
  openPresenceCharacterInteraction: (character: Character) => void;
  resolvePresenceCharacterAvatar: (character: Character) => string;
  isPromotableWorldCharacter: (characterId: string | null | undefined) => boolean;
  promotePresenceCharacter: (character: Character, event?: MouseEvent<HTMLButtonElement>) => void;
};

export function ScenePresenceSection({
  scenePresenceSummary, openPresenceCharacterInteraction, resolvePresenceCharacterAvatar,
  isPromotableWorldCharacter, promotePresenceCharacter,
}: Props) {
  const present = scenePresenceSummary.presentCharacters.slice(0, 6);
  const presentIds = new Set(scenePresenceSummary.presentCharacters.map((character) => character.id));
  const nearby = scenePresenceSummary.nearbyCharacters
    .filter((character) => !presentIds.has(character.id))
    .slice(0, 4);
  const fixed = scenePresenceSummary.fixedCharacters
    .filter((character) => !presentIds.has(character.id))
    .slice(0, 4);
  const characterCount = scenePresenceSummary.presentCharacters.length;
  const renderCharacterChip = (
    character: { id: string; name: string; stateLabel?: string | null; hotspotId?: string },
    options: { clickable?: boolean; tone?: "present" | "nearby" | "fixed" } = {},
  ) => {
    const avatar = resolvePresenceCharacterAvatar(character);
    const tone = options.tone || "present";
    const canPromote = isPromotableWorldCharacter(character.id);
    const className =
      tone === "present"
        ? "border-border-gold/18 bg-border-gold/10 text-border-gold/88 hover:border-border-gold/34 hover:bg-border-gold/16"
        : tone === "fixed"
          ? "border-sky-200/15 bg-sky-300/10 text-sky-50/72"
          : "border-white/10 bg-white/[0.035] text-white/52";
    const content = (
      <>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/12 bg-black/22">
          {avatar ? (
            <img
              src={avatar}
              alt={character.name}
              className="h-full w-full object-cover object-top"
              draggable={false}
            />
          ) : (
            <UserRound className="h-3.5 w-3.5 text-white/62" />
          )}
        </span>
        <span className="min-w-0 truncate">{character.name}</span>
      </>
    );
    const promoteButton = canPromote ? (
      <button
        type="button"
        className="shrink-0 rounded-md border border-cyan-200/18 bg-cyan-300/10 px-1.5 py-1 text-[9px] font-semibold text-cyan-100/78 transition hover:border-cyan-100/36 hover:bg-cyan-300/16"
        title={`把${character.name}升格为长期人物`}
        data-testid="scene-presence-promote-character"
        onClick={(event) => promotePresenceCharacter(character, event)}
      >
        升格
      </button>
    ) : null;
    if (options.clickable) {
      return (
        <div key={character.id} className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-md border px-1.5 py-1 text-left text-[10px] transition ${className}`}
            title={`${character.name}${character.stateLabel ? `：${character.stateLabel}` : ""}。点击进入互动。`}
            data-testid="scene-presence-character"
            onClick={() => openPresenceCharacterInteraction(character)}
          >
            {content}
          </button>
          {promoteButton}
        </div>
      );
    }
    return (
      <div key={character.id} className="flex min-w-0 items-center gap-1">
        <span
          key={character.id}
          className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-md border px-1.5 py-1 text-[10px] ${className}`}
          title={`${character.name}${character.stateLabel ? `：${character.stateLabel}` : ""}`}
          data-testid="scene-presence-character-passive"
        >
          {content}
        </span>
        {promoteButton}
      </div>
    );
  };

  return (
    <section
      className="wg-status-group rounded-lg border border-white/9 bg-black/16 p-2.5"
      data-testid="scene-presence-section"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold tracking-[0.18em] text-white/56">
            当前人物
          </div>
          <div className="mt-0.5 truncate text-[10px] text-white/28">
            当前位置与活动范围
          </div>
        </div>
        <div className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-white/42">
          {characterCount} 人
        </div>
      </div>

      <div className="space-y-2">
        <div className="rounded-lg border border-white/10 bg-white/[0.035] p-2">
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-white/46">
            <Users className="h-3.5 w-3.5 text-border-gold/75" />
            在场人物
          </div>
          {present.length > 0 ? (
            <div className="grid grid-cols-2 gap-1.5">
              {present.map((character) => renderCharacterChip(character, { clickable: true, tone: "present" }))}
            </div>
          ) : (
            <div className="text-[11px] leading-relaxed text-white/34">
              目前没有登记为在场的人物。
            </div>
          )}
        </div>

        {nearby.length > 0 && (
          <div className="rounded-lg border border-white/10 bg-white/[0.025] p-2">
            <div className="mb-1.5 text-[10px] font-semibold text-white/38">附近人物</div>
            <div className="grid grid-cols-2 gap-1.5">
              {nearby.map((character) => renderCharacterChip(character, { tone: "nearby" }))}
            </div>
          </div>
        )}

        {fixed.length > 0 && (
          <div className="rounded-lg border border-white/10 bg-white/[0.025] p-2">
            <div className="mb-1.5 text-[10px] font-semibold text-white/38">固定/高概率人物</div>
            <div className="grid grid-cols-2 gap-1.5">
              {fixed.map((character) => renderCharacterChip(character, { tone: "fixed" }))}
            </div>
          </div>
        )}

      </div>
    </section>
  );
}
