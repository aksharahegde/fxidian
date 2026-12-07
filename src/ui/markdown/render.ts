import { marked, type Token, type Tokens } from 'marked';
import { renderInline } from './inline';
import { unescapeHtml } from './links';

const LANG = /^[a-z0-9+#-]{1,20}$/i;

function renderCode(parent: HTMLElement, t: Tokens.Code): void {
  const lang = (t.lang ?? '').trim().split(/\s+/)[0] ?? '';
  const code = parent.createEl('pre').createEl('code', { text: unescapeHtml(t.text) });
  if (LANG.test(lang)) code.addClass(`language-${lang.toLowerCase()}`);
}

function renderList(parent: HTMLElement, t: Tokens.List): void {
  const list = parent.createEl(t.ordered ? 'ol' : 'ul');
  if (t.ordered && typeof t.start === 'number' && t.start !== 1) list.setAttribute('start', String(t.start));
  for (const item of t.items) renderBlocks(item.tokens, list.createEl('li'));
}

function renderTable(parent: HTMLElement, t: Tokens.Table): void {
  const table = parent.createEl('table');
  const fill = (row: HTMLElement, cells: Tokens.TableCell[], tag: 'th' | 'td'): void => {
    for (const cell of cells) {
      const el = row.createEl(tag);
      if (cell.align) el.addClass(`fxidian-align-${cell.align}`);
      renderInline(cell.tokens, el);
    }
  };
  fill(table.createEl('thead').createEl('tr'), t.header, 'th');
  const body = table.createEl('tbody');
  for (const row of t.rows) fill(body.createEl('tr'), row, 'td');
}

function renderBlock(t: Token, parent: HTMLElement): void {
  switch (t.type) {
    case 'paragraph':
      renderInline((t as Tokens.Paragraph).tokens, parent.createEl('p'));
      break;
    case 'text': {
      const inner = (t as Tokens.Text).tokens;
      if (inner) renderInline(inner, parent);
      else renderInline([t], parent);
      break;
    }
    case 'heading': {
      const h = t as Tokens.Heading;
      renderInline(h.tokens, parent.createEl(`h${String(Math.min(6, Math.max(1, h.depth)))}` as 'h1'));
      break;
    }
    case 'blockquote':
      renderBlocks((t as Tokens.Blockquote).tokens, parent.createEl('blockquote'));
      break;
    case 'code':
      renderCode(parent, t as Tokens.Code);
      break;
    case 'list':
      renderList(parent, t as Tokens.List);
      break;
    case 'table':
      renderTable(parent, t as Tokens.Table);
      break;
    case 'hr':
      parent.createEl('hr');
      break;
    case 'checkbox': {
      const box = parent.createEl('input', { attr: { type: 'checkbox', disabled: '' } });
      box.checked = (t as Tokens.Checkbox).checked;
      break;
    }
    case 'space':
    case 'def':
      break;
    default:
      parent.createEl('p', { text: t.raw });
  }
}

function renderBlocks(tokens: readonly Token[], parent: HTMLElement): void {
  for (const t of tokens) renderBlock(t, parent);
}

export function renderMarkdown(md: string, el: HTMLElement): void {
  el.addClass('markdown-rendered');
  try {
    renderBlocks(marked.lexer(md, { gfm: true }), el);
  } catch (err) {
    console.error('fxidian: markdown render failed', err);
    el.empty();
    el.appendChild(document.createTextNode(md));
  }
}
