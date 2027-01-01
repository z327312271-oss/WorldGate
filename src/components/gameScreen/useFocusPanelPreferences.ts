import { useCallback, useState } from "react";
import { playUiSound } from "../../lib/uiFeedback";
import { FocusPanelSettings, DEFAULT_FOCUS_PANEL_SETTINGS, normalizeFocusPanelSettings, readStoredFocusPanelSettings, saveStoredFocusPanelSettings } from "./focusPanelSettings";

export function useFocusPanelPreferences() {
  const [focusInfoPanel, setFocusInfoPanel] = useState<"inventory" | "character" | null>(null);

  const [dialogueToolsOpen, setDialogueToolsOpen] = useState(false);

  const [breachDrawerOpen, setBreachDrawerOpen] = useState(false);

  const [breachRequestInput, setBreachRequestInput] = useState("");

  const [focusBreachOpen, setFocusBreachOpen] = useState(false);

  const [focusPanelControlsOpen, setFocusPanelControlsOpen] = useState(false);

  const [focusPanelSettings, setFocusPanelSettings] = useState<FocusPanelSettings>(
    readStoredFocusPanelSettings,
  );

  const updateFocusPanelSettings = useCallback((patch: Partial<FocusPanelSettings>) => {
    setFocusPanelSettings((prev) => {
      const next = normalizeFocusPanelSettings({ ...prev, ...patch });
      saveStoredFocusPanelSettings(next);
      return next;
    });
  }, []);

  const resetFocusPanelSettings = useCallback(() => {
    playUiSound("close");
    setFocusPanelSettings(DEFAULT_FOCUS_PANEL_SETTINGS);
    saveStoredFocusPanelSettings(DEFAULT_FOCUS_PANEL_SETTINGS);
  }, []);

  return { focusInfoPanel, setFocusInfoPanel, dialogueToolsOpen, setDialogueToolsOpen, breachDrawerOpen, setBreachDrawerOpen, breachRequestInput, setBreachRequestInput, focusBreachOpen, setFocusBreachOpen, focusPanelControlsOpen, setFocusPanelControlsOpen, focusPanelSettings, updateFocusPanelSettings, resetFocusPanelSettings };
}
