import { motion } from "motion/react";
import { Play } from "lucide-react";

type OpeningPerformanceGateProps = {
  id: string;
  title: string;
  preview: string;
  onStart: () => void;
};

export function OpeningPerformanceGate({ id, title, preview, onStart }: OpeningPerformanceGateProps) {
  return (
    <motion.div
      key={id}
      data-testid="opening-performance-gate"
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.98 }}
      transition={{ duration: 0.22 }}
      className="wg-design-surface wg-opening-gate-v2 pointer-events-auto absolute left-1/2 top-1/2 z-[58] -translate-x-1/2 -translate-y-1/2 text-left"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="wg-opening-gate-v2__body">
        <div className="wg-design-eyebrow">World Opening</div>
        <div className="wg-design-title wg-opening-gate-v2__title">{title}</div>
        <div className="wg-design-copy wg-opening-gate-v2__copy">{preview}</div>
        <div className="wg-opening-gate-v2__footer">
          <span className="wg-opening-gate-v2__hint">场景已经就绪，点击后开始开场演出</span>
          <button type="button" onClick={onStart} className="wg-design-button-primary">
            <Play className="h-3.5 w-3.5" />
            开始探索
          </button>
        </div>
      </div>
    </motion.div>
  );
}
