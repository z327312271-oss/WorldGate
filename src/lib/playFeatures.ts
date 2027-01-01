// G22 (2026-10-25): play shows only the scene, its doors, the people present and dialogue.
// Status numbers, world records, quests, function objects, renewable pickups, director
// discovery cards and revisit events stay in code and saves; this switch only stops
// showing and scheduling them. Authored dialogue-gameplay cards keep their rule actions.
export const PLAY_EXTRAS_ENABLED: boolean = false;
