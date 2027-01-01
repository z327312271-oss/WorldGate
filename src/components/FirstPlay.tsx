import { HelpCircle } from "lucide-react";
import type { GameSettings } from "../config/defaultSettings";
import { playUiSound } from "../lib/uiFeedback";
import { PlayManual, Welcome } from "./PlayGuide";

export function FirstPlay({ settings, configure, open, setOpen, hidden, settingsOpen, onPlay, onCreate }: {
  settings: GameSettings;
  configure: (tab: "text" | "image") => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  hidden: boolean;
  settingsOpen: boolean;
  onPlay: () => void;
  onCreate: () => void;
}) {
  if (hidden) return null;
  return <>
    <button type="button" aria-label="游玩说明" title="游玩说明"
      onMouseEnter={() => playUiSound("hover")}
      onClick={() => { playUiSound("open"); setOpen(true); }}
      className="fixed right-6 top-6 z-[25] inline-flex h-9 items-center gap-2 rounded-full border border-[#f3ede2]/15 bg-[#0a0c10]/75 px-3.5 text-[13px] text-[#f3ede2]/85 backdrop-blur-md hover:border-[#e1c48e]/50 sm:right-12 sm:top-7">
      <HelpCircle className="h-4 w-4 text-[#e1c48e]" />游玩说明
    </button>
    {open ? <PlayManual settings={settings} configure={configure} close={() => setOpen(false)} />
      : <Welcome settings={settings} configure={configure} settingsOpen={settingsOpen} onPlay={onPlay} onCreate={onCreate} />}
  </>;
}
