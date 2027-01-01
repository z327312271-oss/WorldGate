import type { ScenarioCharacterProfile, ScenarioCharacterRosterEntry } from "../src/types/game";

export function mergeRosterCoreSchedulesIntoProfiles(
  roster: ScenarioCharacterRosterEntry[],
  profiles: ScenarioCharacterProfile[],
) {
  let nextProfiles = [...profiles];
  roster.forEach((entry) => {
    const existing = nextProfiles.find(profile => profile.id === entry.id
      || profile.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase());
    const nextProfile: ScenarioCharacterProfile = {
      ...(existing || {}),
      id: entry.id,
      name: entry.name,
      role: existing?.role || entry.role,
      identity: existing?.identity || entry.role,
      mobilityMode: "mobile",
      importance: existing?.importance || "preset",
      coreSchedule: entry.coreSchedule || [],
    };
    const index = nextProfiles.findIndex((profile) => profile === existing);
    nextProfiles = index >= 0
      ? nextProfiles.map((profile, profileIndex) => profileIndex === index ? nextProfile : profile)
      : [...nextProfiles, nextProfile];
  });
  return nextProfiles;
}

export function buildCreatorDossierRequest(
  entry: ScenarioCharacterRosterEntry,
  currentProfile: ScenarioCharacterProfile | undefined,
  profileFirst: boolean,
  revision: string,
) {
  return {
    request: [
      `请为${entry.name}整理完整人物档案。`,
      entry.role ? `这个人的身份是${entry.role}。` : "",
      profileFirst
        ? "先完成身份、经历、关系、性格和说话方式。presenceRules写有依据的活动偏好与不可替代职责，不锁定具体场景编号；地点和作息由后续全局安排决定。"
        : "活动地点和核心作息已经作为当前人物的结构化资料附在世界中，请据此整理 presenceRules，但不要把地点清单机械抄进性格、经历或关系。",
      "人物要符合已经确认的世界设定，不要安排未来故事。",
    ].filter(Boolean).join(""),
    revision,
    currentProfile: {
      ...(currentProfile || {}),
      id: entry.id,
      name: entry.name,
      role: entry.role || currentProfile?.role,
      identity: currentProfile?.identity || entry.role,
    },
  };
}
