import { Keymap, type App, type Component, type HoverParent } from 'obsidian';

function linkOf(evt: Event): { el: HTMLElement; href: string } | null {
  const el = (evt.target as HTMLElement | null)?.closest<HTMLElement>('a.internal-link');
  const href = el?.getAttribute('data-href');
  return el && href ? { el, href } : null;
}

export function bindInternalLinks(owner: Component, root: HTMLElement, app: App, sourcePath: string, hoverParent: HoverParent): void {
  const open = (evt: MouseEvent): void => {
    if (evt.type === 'auxclick' && evt.button !== 1) return;
    const link = linkOf(evt);
    if (!link) return;
    evt.preventDefault();
    void app.workspace.openLinkText(link.href, sourcePath, Keymap.isModEvent(evt));
  };
  owner.registerDomEvent(root, 'click', open);
  owner.registerDomEvent(root, 'auxclick', open);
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
