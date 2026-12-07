import type { Token, Tokens } from 'marked';
import { appendExternalLink, appendTextWithWikilinks, unescapeHtml } from './links';

const text = (parent: HTMLElement, s: string): void => {
  parent.appendChild(document.createTextNode(s));
};

function wrap(parent: HTMLElement, tag: 'strong' | 'em' | 'del', tokens: Token[]): void {
  renderInline(tokens, parent.createEl(tag));
}

function link(parent: HTMLElement, t: Tokens.Link): void {
  if (!appendExternalLink(parent, t.href, (a) => { renderInline(t.tokens, a); })) renderInline(t.tokens, parent);
}

function image(parent: HTMLElement, t: Tokens.Image): void {
  const alt = unescapeHtml(t.text);
  const label = alt === '' ? unescapeHtml(t.href) : alt;
  if (!appendExternalLink(parent, t.href, (a) => { text(a, label); })) text(parent, alt);
}

export function renderInline(tokens: readonly Token[], parent: HTMLElement): void {
  for (const t of tokens) {
    switch (t.type) {
      case 'text':
      case 'escape': {
        const inner = (t as Tokens.Text).tokens;
        if (inner && inner.length > 0) renderInline(inner, parent);
        else appendTextWithWikilinks(parent, unescapeHtml((t as Tokens.Text).text));
        break;
      }
      case 'codespan':
        parent.createEl('code', { text: unescapeHtml((t as Tokens.Codespan).text) });
        break;
      case 'strong':
      case 'em':
      case 'del':
        wrap(parent, t.type, (t as Tokens.Strong).tokens);
        break;
      case 'br':
        parent.createEl('br');
        break;
      case 'link':
        link(parent, t as Tokens.Link);
        break;
      case 'image':
        image(parent, t as Tokens.Image);
        break;
      default:
        text(parent, t.raw);
    }
  }
}
