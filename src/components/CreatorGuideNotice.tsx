import { Copy, Download, FileText, Check } from 'lucide-react';
import { useState } from 'react';
import guideUrl from '../../desktop/original/世界创作助手.md?url';

const guideName = '世界创作助手.md';
const invitation = '请读《世界创作助手.md》，带我在这里创建世界。先问我想去哪里，直接在对话里展示画风、路线和人物。我说想改哪里，就在这里给我看改后的样子。先不联网、不调用游戏模型、不画图。';

export function CreatorGuideNotice() {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(invitation);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }
  const button = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-[#e1c48e]/30 bg-[#e1c48e]/5 px-3 text-[13px] text-[#fff3d1] transition hover:border-[#e1c48e]/65 hover:bg-[#e1c48e]/10';
  return (
    <section aria-labelledby="creator-guide-title" className="mb-5 border-b border-[#e1c48e]/20 pb-5">
      <h3 id="creator-guide-title" className="mb-1.5 font-serif text-base tracking-wide text-[#f5ddac]">建议先用外部 AI 构思世界</h3>
      <p className="text-[13px] leading-6 text-[#f4ece0]/80">
        游戏内的创作功能还不完善。把下面这份文件发给 DeepSeek Harness、Codex 或反重力，它会问你想去哪里，帮你设计世界，并告诉你下一步怎么做。
      </p>
      <div className="my-3 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-[#e1c48e]/20 bg-black/20 p-3">
        <div className="flex grow items-center gap-3">
          <FileText aria-hidden className="h-6 w-6 shrink-0 text-[#e1c48e]" />
          <div>
            <div className="select-text text-[15px] font-medium text-[#fff3d1]">{guideName}</div>
            <div className="mt-1 text-xs leading-5 text-[#f4ece0]/70">在游戏解压目录，与「世界之门.exe」同级</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className={button} href={guideUrl} download={guideName}><Download aria-hidden size={14} />下载说明文件</a>
          <button type="button" className={button} onClick={copyInvitation} aria-live="polite">
            {copy === 'copied' ? <><Check aria-hidden size={14} />已复制开场白</> : <><Copy aria-hidden size={14} />复制开场白</>}
          </button>
        </div>
      </div>
      {copy !== 'idle' && <label className="mb-3 block text-xs text-[#f5ddac]">
        {copy === 'manual' ? '未能自动复制，请选中下方文字手动复制：' : '把这段话和文件一起发给助手，也可以选中文字手动复制：'}
        <textarea readOnly onFocus={event => event.target.select()} value={invitation} rows={3}
          className="mt-2 w-full resize-y rounded-md border border-[#e1c48e]/30 bg-black/30 p-2 text-[13px] leading-5 text-[#f4ece0]" />
      </label>}
      <p className="text-[13px] leading-5 text-[#f4ece0]/75">直接在对话里看图、读规划、说修改意见。也可以在游戏里新建。</p>
    </section>
  );
}
