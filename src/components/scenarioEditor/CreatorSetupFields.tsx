import React from "react";
import { CREATOR_SIZE_PRESETS, CREATOR_STYLE_PRESETS, type CreatorSetupFields } from "../../../shared/creatorSetupFields";
import { MAX_WORLD_REGION_COUNT } from "../../lib/creativeWorldSize";

// RULES G30 (revised 2026-11-13): three optional fields; leaving one empty lets the AI decide.
export function CreatorSetupFieldsForm({ value, onChange, disabled, emptyHint = "不选＝AI 定", compact = false }: {
  value: CreatorSetupFields; onChange: (next: CreatorSetupFields) => void; disabled?: boolean; emptyHint?: string;
  /** Narrow chat column: labels above the options. */
  compact?: boolean;
}) {
  const set = (patch: Partial<CreatorSetupFields>) => onChange({ ...value, ...patch });
  const chip = (active: boolean, label: React.ReactNode, onClick: () => void, key?: string) =>
    <button key={key} type="button" className="wp-setup-chip" aria-pressed={active} disabled={disabled}
      onClick={onClick}>{label}</button>;
  return <div className={`wp-setup-fields${compact ? " wp-setup-compact" : ""}`} role="group" aria-label="基本设定">
    <div className="wp-setup-row">
      <span className="wp-setup-label">世界与来源</span>
      <div className="wp-setup-options">
        {chip(value.source === "original", "原创", () => set({ source: value.source === "original" ? "" : "original" }))}
        {chip(value.source === "fanwork", "同人", () => set({ source: value.source === "fanwork" ? "" : "fanwork" }))}
        {value.source === "fanwork" && <input aria-label="参考作品名" className="wp-setup-input" maxLength={200}
          placeholder="作品名，例如 东方Project" value={value.sourceName} disabled={disabled}
          onChange={event => set({ sourceName: event.target.value })} />}
        {!value.source && <span className="wp-setup-hint">{emptyHint}</span>}
      </div>
    </div>
    <div className="wp-setup-row">
      <span className="wp-setup-label">画风</span>
      <div className="wp-setup-options">
        {CREATOR_STYLE_PRESETS.map(preset => chip(value.style === preset.id, preset.label,
          () => set({ style: value.style === preset.id ? "" : preset.id }), preset.id))}
        {chip(value.style === "custom", "自己写", () => set({ style: value.style === "custom" ? "" : "custom" }))}
        {!value.style && <span className="wp-setup-hint">{emptyHint}</span>}
      </div>
      {value.style === "custom" && <textarea aria-label="自己写画风" className="wp-setup-input wp-setup-textarea" rows={3} maxLength={800}
        placeholder="写下画风，例如：水彩画风，线条柔和。只写画法，光线和时刻不用写。" value={value.styleText} disabled={disabled}
        onChange={event => set({ styleText: event.target.value })} />}
      {value.style && value.style !== "custom" && <p className="wp-setup-preview">
        {CREATOR_STYLE_PRESETS.find(preset => preset.id === value.style)?.text}</p>}
    </div>
    <div className="wp-setup-row">
      <span className="wp-setup-label">世界大小</span>
      <div className="wp-setup-options">
        {CREATOR_SIZE_PRESETS.map(preset => chip(value.size === preset.id, <>{preset.label}<small>{preset.hint}</small></>,
          () => set({ size: value.size === preset.id ? "" : preset.id }), preset.id))}
        {chip(value.size === "custom", "自己填", () => set({ size: value.size === "custom" ? "" : "custom" }))}
        {value.size === "custom" && <label className="wp-setup-count">
          <input aria-label="区域数" className="wp-setup-input" type="number" min={1} max={MAX_WORLD_REGION_COUNT} step={1}
            inputMode="numeric" value={value.sizeCount} disabled={disabled}
            onChange={event => set({ sizeCount: event.target.value.replace(/[^\d]/g, "").slice(0, 2) })} />个区域</label>}
        {!value.size && <span className="wp-setup-hint">{emptyHint}</span>}
      </div>
    </div>
  </div>;
}
