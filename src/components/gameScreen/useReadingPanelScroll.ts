import { useEffect } from "react";
import type { SceneSnapshot } from "../../types/game";
import { GameScreenProps } from "./GameScreen.types";
import type { RefObject } from "react";

type Inputs = Pick<GameScreenProps, "isGenerating"> & {
  streamScrollRef: RefObject<HTMLDivElement | null>;
  streamShouldStickToBottomRef: RefObject<boolean>;
  streamPage: SceneSnapshot;
  streamPageText: string;
};

export function useReadingPanelScroll({ streamScrollRef, streamShouldStickToBottomRef, isGenerating, streamPage, streamPageText }: Inputs) {
  const handleStreamScroll = () => {
    const element = streamScrollRef.current;
    if (!element) return;
    const distanceFromBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    streamShouldStickToBottomRef.current = distanceFromBottom < 80;
  };

  useEffect(() => {
    if (!streamScrollRef.current) return;
    if (!streamShouldStickToBottomRef.current) return;
    streamScrollRef.current.scrollTop = streamScrollRef.current.scrollHeight;
  }, [isGenerating, streamPage.id, streamPageText]);

  useEffect(() => {
    streamShouldStickToBottomRef.current = true;
  }, [streamPage.id]);

  return { handleStreamScroll };
}
