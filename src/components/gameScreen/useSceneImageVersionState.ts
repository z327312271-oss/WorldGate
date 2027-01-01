import { useState } from "react";

export function useSceneImageVersionState() {
  const [sceneRefreshComposerOpen, setSceneRefreshComposerOpen] = useState(false);

  const [sceneRefreshInput, setSceneRefreshInput] = useState("");

  const [editingImageVersionId, setEditingImageVersionId] = useState<string | null>(null);

  const [imageVersionNameInput, setImageVersionNameInput] = useState("");

  return { sceneRefreshComposerOpen, setSceneRefreshComposerOpen, sceneRefreshInput, setSceneRefreshInput, editingImageVersionId, setEditingImageVersionId, imageVersionNameInput, setImageVersionNameInput };
}
