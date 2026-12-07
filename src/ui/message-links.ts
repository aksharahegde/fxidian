import { Keymap, type App, type Component } from 'obsidian';

function linkOf(evt: Event): { el: HTMLElement; href: string } | null {
  const el = (evt.target as HTMLElement | null)?.closest<HTMLElement>('a.internal-link');
  const href = el?.getAttribute('data-href') ?? el?.getAttribute('href');
  return el && href ? { el, href } : null;
}

export function bindInternalLinks(owner: Component, root: HTMLElement, app: App, sourcePath: string): void {
  const hoverParent = { hoverPopover: null };
  owner.registerDomEvent(root, 'click', (evt) => {
    const link = linkOf(evt);
    if (!link) return;
    evt.preventDefault();
    void app.workspace.openLinkText(link.href, sourcePath, Keymap.isModEvent(evt));
  });
  owner.registerDomEvent(root, 'mouseover', (evt) => {
    const link = linkOf(evt);
    if (!link) return;
    app.workspace.trigger('hover-link', {
      event: evt,
      source: 'fxidian',
      hoverParent,
      targetEl: link.el,
      linktext: link.href,
      sourcePath,
    });
  });
}
