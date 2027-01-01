function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

function text(value, fallback = "") {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function aiCallLabel(call) {
  if (typeof call === "string") return call;
  const kind = text(call?.kind, "unknown");
  const label = text(call?.label || call?.id, "unnamed");
  const apiPath = text(call?.apiPath);
  return apiPath ? `${kind}: ${label} (${apiPath})` : `${kind}: ${label}`;
}

function technicalLine(details) {
  const apiPaths = normalizeArray(details?.apiPaths).map(text).filter(Boolean);
  const files = normalizeArray(details?.files).map(text).filter(Boolean);
  const functions = normalizeArray(details?.functions).map(text).filter(Boolean);
  const parts = [];
  if (apiPaths.length) parts.push(`api ${apiPaths.join(", ")}`);
  if (files.length) parts.push(`files ${files.map((file) => `\`${file}\``).join(", ")}`);
  if (functions.length) parts.push(`functions ${functions.map((name) => `\`${name}\``).join(", ")}`);
  return parts.join("; ") || "none";
}

export function buildContext(doc) {
  const lines = [];
  lines.push("# AI Workflow Context");
  lines.push("");
  lines.push("Generated from `workflows/project-workflows.json`.");
  lines.push("");
  lines.push("When asked about workflows, explain from the player-action point of view:");
  lines.push("");
  lines.push("`player action -> trigger -> AI/API calls -> system process -> player output`");
  lines.push("");
  lines.push(`Updated at: ${text(doc.updatedAt)}`);
  if (doc.productNote) {
    lines.push("");
    lines.push(`Project note: ${text(doc.productNote)}`);
  }
  if (doc.currentOriginalConnectionPolicyAlignmentNote) {
    lines.push(`Original connection policy alignment: ${text(doc.currentOriginalConnectionPolicyAlignmentNote)}`);
  }
  if (doc.currentCreatorStreamCompletionNote) {
    lines.push(`Creator stream completion: ${text(doc.currentCreatorStreamCompletionNote)}`);
  }
  if (doc.lastImplementationNote || doc.currentImplementationNote) {
    lines.push(`Latest implementation note: ${text(doc.currentImplementationNote || doc.lastImplementationNote)}`);
  }
  if (doc.currentCreatorGeometryRepairNote) {
    lines.push(`Creator geometry repair: ${text(doc.currentCreatorGeometryRepairNote)}`);
  }
  if (doc.currentMapNote || doc.currentMapV3Note) {
    lines.push(`Current map: ${text(doc.currentMapNote || doc.currentMapV3Note)}`);
  }
  if (doc.currentMapImplementationNote) {
    lines.push(`Map implementation addendum: ${text(doc.currentMapImplementationNote)}`);
  }
  if (doc.currentMapInteractionNote) {
    lines.push(`Map interaction addendum: ${text(doc.currentMapInteractionNote)}`);
  }
  if (doc.currentMapDepthReliefFormalNote) {
    lines.push(`Map depth relief: ${text(doc.currentMapDepthReliefFormalNote)}`);
  }
  if (doc.currentMapPromptContractNote) {
    lines.push(`Map prompt contract: ${text(doc.currentMapPromptContractNote)}`);
  }
  if (doc.currentMapPromptLiveTestNote) {
    lines.push(`Map prompt live test: ${text(doc.currentMapPromptLiveTestNote)}`);
  }
  if (doc.currentMapArtGuideTestNote) {
    lines.push(`Map art-guide test: ${text(doc.currentMapArtGuideTestNote)}`);
  }
  if (doc.currentMapAnchorStyleTestNote) {
    lines.push(`Map anchor/style test: ${text(doc.currentMapAnchorStyleTestNote)}`);
  }
  if (doc.currentMapShortPromptTestNote) {
    lines.push(`Map short-prompt test: ${text(doc.currentMapShortPromptTestNote)}`);
  }
  if (doc.currentMapWavefrontTestNote) {
    lines.push(`Map wavefront test: ${text(doc.currentMapWavefrontTestNote)}`);
  }
  if (doc.currentMapDirectionContractNote) {
    lines.push(`Map direction contract: ${text(doc.currentMapDirectionContractNote)}`);
  }
  if (doc.currentMapCenteredWavefrontTestNote) {
    lines.push(`Map centered wavefront test: ${text(doc.currentMapCenteredWavefrontTestNote)}`);
  }
  if (doc.currentMapStitchCorrectionNote) {
    lines.push(`Map stitch correction: ${text(doc.currentMapStitchCorrectionNote)}`);
  }
  if (doc.currentCharacterLocationAndWebSearchNote) {
    lines.push(`Character/location addendum: ${text(doc.currentCharacterLocationAndWebSearchNote)}`);
  }
  if (doc.currentCharacterLocationConcurrencyExperimentNote) {
    lines.push(`Character/location concurrency experiment: ${text(doc.currentCharacterLocationConcurrencyExperimentNote)}`);
  }
  if (doc.currentCharacterCutoutNote) {
    lines.push(`Character cutout addendum: ${text(doc.currentCharacterCutoutNote)}`);
  }
  if (doc.currentCharacterReferenceResearchNote) {
    lines.push(`Character reference research: ${text(doc.currentCharacterReferenceResearchNote)}`);
  }
  if (doc.currentCharacterDesignResearchDefaultNote) {
    lines.push(`Character design research default: ${text(doc.currentCharacterDesignResearchDefaultNote)}`);
  }
  if (doc.currentCharacterDesignExperimentPersistenceNote) {
    lines.push(`Character design experiment persistence: ${text(doc.currentCharacterDesignExperimentPersistenceNote)}`);
  }
  if (doc.currentCharacterPortraitSemanticsNote) {
    lines.push(`Character portrait semantics: ${text(doc.currentCharacterPortraitSemanticsNote)}`);
  }
  if (doc.currentCharacterStateFormalTestNote) {
    lines.push(`Character state formal test: ${text(doc.currentCharacterStateFormalTestNote)}`);
  }
  if (doc.currentCharacterStateDistancePromptNote) {
    lines.push(`Character state distance prompt: ${text(doc.currentCharacterStateDistancePromptNote)}`);
  }
  if (doc.currentCharacterPlacementPointPromptNote) {
    lines.push(`Character placement point prompt: ${text(doc.currentCharacterPlacementPointPromptNote)}`);
  }
  if (doc.currentCharacterRoleFirstActionNote) {
    lines.push(`Character role-first action prompt: ${text(doc.currentCharacterRoleFirstActionNote)}`);
  }
  if (doc.currentCharacterStateDistanceLiveTestNote) {
    lines.push(`Character state distance live test: ${text(doc.currentCharacterStateDistanceLiveTestNote)}`);
  }
  if (doc.currentCharacterSceneBehaviorClassificationTestNote) {
    lines.push(`Character scene behavior classification test: ${text(doc.currentCharacterSceneBehaviorClassificationTestNote)}`);
  }
  if (doc.currentEditingPolicyNote) {
    lines.push(`Editing policy: ${text(doc.currentEditingPolicyNote)}`);
  }
  if (doc.currentAuditNote) {
    lines.push(`Current audit note: ${text(doc.currentAuditNote)}`);
  }
  lines.push("");
  lines.push("流程同步规则：当玩家流程、AI/API 调用、生成图片、地图、热点、对话、保存或世界状态行为改变时，同步更新这份记忆。");
  lines.push("节点类型：普通节点、分支节点、汇合节点、子流程节点。");
  lines.push("Workflow sync rules: update this memory when player flows, AI/API calls, generated images, maps, hotspots, dialogue, saves, or world state behavior changes.");
  lines.push("Node types: normal node, branch node, merge node, subflow node.");
  lines.push("");

  for (const workflow of normalizeArray(doc.workflows)) {
    lines.push(`## ${text(workflow.title || workflow.name || workflow.id, "Untitled workflow")}`);
    lines.push("");
    lines.push(`Type: ${text(workflow.workflowKind, "main")}`);
    lines.push("");
    if (workflow.status) lines.push(`Status: ${text(workflow.status)}`);
    if (workflow.implementationAddendum) {
      lines.push(`Implementation addendum: ${text(workflow.implementationAddendum)}`);
    }
    if (workflow.syncStatus || workflow.syncNotes) {
      lines.push(`Sync: ${text(workflow.syncStatus, "unknown")}${workflow.syncNotes ? `; ${text(workflow.syncNotes)}` : ""}`);
    }
    if (workflow.playerEntry) lines.push(`Player entry: ${text(workflow.playerEntry)}`);
    if (workflow.finalPlayerOutput) lines.push(`Final player output: ${text(workflow.finalPlayerOutput)}`);
    if (workflow.summary) {
      lines.push("");
      lines.push(`Summary: ${text(workflow.summary)}`);
    }

    const connections = normalizeArray(workflow.connections);
    if (connections.length) {
      lines.push("");
      lines.push("Connections:");
      connections.forEach((connection, index) => {
        lines.push(
          `${index + 1}. ${text(connection.from)} -> ${text(connection.to)}${connection.label ? ` (${text(connection.label)})` : ""}`,
        );
      });
    }

    const steps = normalizeArray(workflow.steps);
    if (steps.length) {
      lines.push("");
      lines.push("Core steps:");
      steps.forEach((step, index) => {
        lines.push(`${index + 1}. ${text(step.title || step.id, "Untitled step")}`);
        lines.push(`   - Player action: ${text(step.playerAction, "none")}`);
        lines.push(`   - Trigger: ${text(step.trigger, "none")}`);
        const calls = normalizeArray(step.aiCalls).map(aiCallLabel);
        lines.push(`   - AI/API: ${calls.length ? calls.join("; ") : "none"}`);
        lines.push(`   - System process: ${text(step.systemProcess, "none")}`);
        lines.push(`   - Player output: ${text(step.playerOutput, "none")}`);
        lines.push(`   - Technical details: ${technicalLine(step.technicalDetails)}`);
        if (step.batchConcurrencyAddendum) {
          lines.push(`   - Batch concurrency: ${text(step.batchConcurrencyAddendum)}`);
        }
        if (step.subWorkflowId) lines.push(`   - Subflow: ${text(step.subWorkflowId)}`);
        if (normalizeArray(step.syncTouchedFiles).length) {
          lines.push(`   - Sync touched files: ${normalizeArray(step.syncTouchedFiles).map(text).join(", ")}`);
        }
        if (step.notes) lines.push(`   - Notes: ${text(step.notes)}`);
      });
    }

    lines.push("");
  }

  return `${lines.join("\n").trim()}\n`;
}
