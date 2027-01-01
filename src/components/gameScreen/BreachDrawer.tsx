import { X, EyeOff, Sparkles, WandSparkles, Check, Code2, Send, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { type useFocusPanelPreferences } from "./useFocusPanelPreferences";
import { type WorldExtensionBase } from "../../types/game";

type Props = Pick<ReturnType<typeof useFocusPanelPreferences>,
  "breachDrawerOpen" | "setBreachDrawerOpen" | "breachRequestInput" | "setBreachRequestInput"
> & {
  manageableBreachExtensions: WorldExtensionBase[];
  submitBreachRequest: () => void;
  setBreachExtensionEnabled: (extensionId: string, enabled: boolean) => void;
  deleteBreachExtension: (extensionId: string) => void;
};

export function BreachDrawer({
  breachDrawerOpen, setBreachDrawerOpen, breachRequestInput, setBreachRequestInput,
  manageableBreachExtensions, submitBreachRequest, setBreachExtensionEnabled,
  deleteBreachExtension,
}: Props) {
  return (
    <AnimatePresence>
      {breachDrawerOpen && (
        <motion.div
          key="breach-drawer"
          data-testid="breach-drawer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 z-[57] flex items-center justify-center bg-black/58 p-4 backdrop-blur-sm"
          onClick={() => setBreachDrawerOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="w-[min(620px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-cyan-200/18 bg-[#080b10]/88 text-left text-stone-100 shadow-[0_26px_80px_rgba(0,0,0,0.68)] backdrop-blur-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 px-4 py-4 sm:px-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.18em] text-cyan-100/74">
                  <Code2 className="h-4 w-4" />
                  越界管理
                </div>
                <div className="mt-1 text-[15px] font-semibold text-stone-50">
                  插件开关与后台记录
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBreachDrawerOpen(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/48 transition hover:text-white"
                title="关闭"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="stream-scroll max-h-[66vh] overflow-y-auto px-4 py-4 sm:px-5">
              <div className="mb-4 rounded-lg border border-cyan-200/16 bg-cyan-300/[0.055] p-3">
                <div className="mb-2 text-[12px] leading-relaxed text-stone-100/72">
                  这里只收纳当前存档的新规则、面板和小程序请求。玩家真正使用的功能会显示在右侧功能台。
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
                  <input
                    value={breachRequestInput}
                    onChange={(event) => setBreachRequestInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        submitBreachRequest();
                      }
                    }}
                    placeholder="输入想让当前存档长出的功能，例如：角色关系面板 / 电脑小游戏"
                    className="min-w-0 flex-1 bg-transparent px-1 text-[12px] text-stone-100 outline-none placeholder:text-stone-200/32"
                  />
                  <button
                    type="button"
                    onClick={submitBreachRequest}
                    disabled={!breachRequestInput.trim()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-cyan-100 transition hover:bg-cyan-300/10 disabled:text-white/24"
                    title="写入越界扩展"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {manageableBreachExtensions.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-white/[0.035] px-3 py-4 text-center text-[12px] text-white/42">
                    还没有规则、面板或小程序记录。
                  </div>
                ) : (
                  manageableBreachExtensions.map((extension) => {
                    const label =
                      extension.kind === "mini_app"
                        ? "小程序"
                        : extension.kind === "rule"
                          ? "规则"
                          : extension.kind === "visual_override"
                            ? "视觉"
                            : "面板";
                    return (
                      <div
                        key={extension.id}
                        className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.035] px-3 py-3"
                      >
                        <div className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-cyan-200/16 bg-cyan-300/10 text-cyan-100/78">
                          {extension.kind === "visual_override" ? (
                            <WandSparkles className="h-4 w-4" />
                          ) : extension.kind === "mini_app" ? (
                            <Code2 className="h-4 w-4" />
                          ) : (
                            <Sparkles className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[9px] text-white/44">
                              {label}
                            </span>
                            <span className="truncate text-[13px] font-semibold text-stone-50">
                              {extension.title}
                            </span>
                          </div>
                          {extension.description && (
                            <div className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/48">
                              {extension.description}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setBreachExtensionEnabled(extension.id, !extension.enabled)}
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition ${
                              extension.enabled
                                ? "border-cyan-200/25 bg-cyan-300/12 text-cyan-100"
                                : "border-white/10 bg-white/[0.035] text-white/34"
                            }`}
                            title={extension.enabled ? "停用" : "启用"}
                          >
                            {extension.enabled ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteBreachExtension(extension.id)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.035] text-white/34 transition hover:text-red-100"
                            title="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
