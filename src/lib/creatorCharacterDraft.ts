import type { ScenarioCharacterProfile, ScenarioCharacterRosterEntry } from "../types/game";
import { confirmCreatorCharacterDesign } from "./creatorCharacterApproval";

type Profile = ScenarioCharacterProfile;
type Member = ScenarioCharacterRosterEntry;

export function studioMemberForProfile(profile: Profile, member?: Member): Member {
  if (member) return { ...member, id: profile.id, name: profile.name };
  return {
    id: profile.id, name: profile.name, role: profile.role || profile.identity || "",
    selectionReason: String(profile.characterSetting || profile.description || profile.name).slice(0, 180),
    primaryLocationId: "", frequentLocationIds: [], coreSchedule: profile.coreSchedule || [],
  };
}

/** Merge only this form's new art and explicit selection into the latest project.
 * A preview is not a selection; a removed or replaced image cannot be approved by a stale form. */
export function saveCreatorCharacterDraft(input: {
  draft: Profile; original?: Profile; profiles: Profile[]; roster: Member[]; approveId?: string;
}) {
  const { draft, original, profiles, roster, approveId } = input;
  const current = original && profiles.find(p => p.id === original.id);
  if (original && !current) throw new Error("这位人物已被移除，请关闭档案后重新打开名单。");
  const baseId = current?.id || draft.id || `character_${Date.now()}`;
  let id = baseId;
  if (!current) {
    const taken = new Set([...profiles, ...roster].map(p => p.id));
    for (let n = 2; taken.has(id); n++) id = `${baseId}_${n}`;
  }
  const known = new Set([...(original?.referenceImages || []), ...(current?.referenceImages || [])].map(ref => ref.id));
  const added = (draft.referenceImages || []).filter(ref => !known.has(ref.id));
  const refs = [...(current?.referenceImages || []), ...added];
  let profile: Profile = {
    ...current, ...draft, id,
    importance: current?.importance || "preset",
    mobilityMode: draft.mobilityMode || current?.mobilityMode || "mobile",
    activityLocations: current?.activityLocations || draft.activityLocations || [],
    designReferenceImages: current?.designReferenceImages || draft.designReferenceImages || [],
    referenceImages: refs,
    portraitVariants: current?.portraitVariants || draft.portraitVariants || [],
    artProfile: { references: [], updatedAt: Date.now(), ...current?.artProfile },
  };
  if (added.length && !current?.referenceImages?.length) profile.artProfile!.selectedReferenceId = added[0].id;
  if (approveId) {
    const chosen = draft.referenceImages?.find(ref => ref.id === approveId);
    if (!chosen?.image || !refs.some(ref => ref.id === approveId && ref.image === chosen.image)) {
      throw new Error("选中的人设图已变更，请重新打开档案查看后再确认。");
    }
    profile = confirmCreatorCharacterDesign(profile, approveId);
  }
  const member = roster.find(row => row.id === id);
  // Don't promote a historical non-roster character just because its text was edited.
  const nextRoster = member ? roster.map(row => row.id === id ? {
    ...studioMemberForProfile(profile, row), role: profile.role || profile.identity || row.role,
    coreSchedule: JSON.stringify(profile.coreSchedule || []) === JSON.stringify(original?.coreSchedule || [])
      ? row.coreSchedule : profile.coreSchedule,
  } : row) : current ? roster : [...roster, studioMemberForProfile(profile)];
  return { id, roster: nextRoster, profiles: current ? profiles.map(row => row.id === id ? profile : row) : [...profiles, profile] };
}
