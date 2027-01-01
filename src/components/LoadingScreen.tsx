import { Home, RefreshCcw, Settings } from "lucide-react";
import { motion } from "motion/react";

type LoadingScreenProps = {
  error?: string | null;
  isRetrying?: boolean;
  onRetry?: () => void | Promise<void>;
  onHome?: () => void;
  onOpenSettings?: () => void;
};

export function LoadingScreen({
  error,
  isRetrying = false,
  onRetry,
  onHome,
  onOpenSettings,
}: LoadingScreenProps) {
  return (
    <div className="wg-shell-bg min-h-screen bg-bg-dark text-white font-sans flex flex-col items-center justify-center p-4">
      {error ? (
        <div className="wg-game-modal-panel w-full max-w-md rounded-2xl border border-red-400/25 bg-red-950/20 p-5 text-center shadow-[0_20px_60px_rgba(0,0,0,0.38)]">
          <div className="text-border-gold text-sm font-semibold tracking-widest">
            场景生成失败
          </div>
          <p className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-black/25 p-3 text-left text-xs leading-relaxed text-red-100/90">
            {error}
          </p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void onRetry?.()}
              disabled={isRetrying || !onRetry}
              className="wg-command-button flex items-center justify-center gap-1.5 rounded-lg border border-border-gold/35 bg-border-gold/10 px-3 py-2 text-xs text-border-gold transition-colors hover:bg-border-gold/15 disabled:opacity-45"
            >
              <RefreshCcw className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`} />
              重试
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="wg-command-button flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/75 transition-colors hover:bg-white/[0.08]"
            >
              <Settings className="h-3.5 w-3.5" />
              设置
            </button>
            <button
              type="button"
              onClick={onHome}
              className="wg-command-button flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/75 transition-colors hover:bg-white/[0.08]"
            >
              <Home className="h-3.5 w-3.5" />
              主页
            </button>
          </div>
        </div>
      ) : (
        <>
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
            className="wg-generation-spinner w-10 h-10 border-2 border-border-gold border-t-transparent rounded-full mb-6"
          />
          <span className="wg-waiting-pill text-border-gold/80 text-sm tracking-widest font-medium">
            正在根据API生成开局剧本...
          </span>
          <span className="text-white/40 text-xs mt-2 text-center max-w-xs">
            如果使用了免费API，部分模型可能会需要较长的排队时间。
          </span>
        </>
      )}
    </div>
  );
}
