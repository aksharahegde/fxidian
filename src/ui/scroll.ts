export function shouldStick(el: HTMLElement, threshold = 40): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= threshold;
}

export interface AutoScroll {
  notifyGrowth(): void;
  scrollToBottom(): void;
  dispose(): void;
}

export function createAutoScroll(scroller: HTMLElement, jump: HTMLElement): AutoScroll {
  let stuck = true;
  let frame: number | null = null;
  const toBottom = (): void => {
    scroller.scrollTop = scroller.scrollHeight;
    stuck = true;
    jump.hidden = true;
  };
  const onScroll = (): void => {
    stuck = shouldStick(scroller);
    if (stuck) jump.hidden = true;
  };
  scroller.addEventListener('scroll', onScroll);
  jump.addEventListener('click', toBottom);
  return {
    notifyGrowth: () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (stuck) toBottom();
        else jump.hidden = false;
      });
    },
    scrollToBottom: toBottom,
    dispose: () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      scroller.removeEventListener('scroll', onScroll);
      jump.removeEventListener('click', toBottom);
    },
  };
}
