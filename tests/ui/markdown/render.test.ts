import { describe, expect, it, vi } from 'vitest';
import { MarkdownRenderer } from '../../mocks/obsidian';
import { renderMarkdown } from '../../../src/ui/markdown/render';

const render = vi.spyOn(MarkdownRenderer, 'render');

function out(md: string): HTMLElement {
  const el = document.createElement('div');
  renderMarkdown(md, el);
  return el;
}

const LOADING = '[src],[srcset],[style],[poster],[background]';
const BANNED = 'img,iframe,video,audio,object,embed,picture,svg,link,style,input[type=image],source';

describe('renderMarkdown remote loading', () => {
  const inputs = [
    '![a](https://evil/x)',
    '![a](https&#58;//evil)',
    '![i][r]\n\n[r]: https://evil/?q=1',
    '![a](<https://evil>)',
    '<img src=https://x>',
    '<image src=https://x>',
    '<input type=image src=https://x>',
    '<iframe src=https://x></iframe>',
    '<p style="background:url(https://x)">x</p>',
    '<video poster=https://x src=https://x></video>',
    '- a\n  > `\u{a0}= x\n  > ![a](https://evil)',
  ];
  it.each(inputs)('creates no loading element or attribute for %j', (md) => {
    const el = out(md);
    expect(el.querySelectorAll(LOADING).length).toBe(0);
    expect(el.querySelectorAll(BANNED).length).toBe(0);
  });
  it('renders remote images as plain external links', () => {
    const a = out('![alt text](https://evil/x)').querySelector('a');
    expect(a?.textContent).toBe('alt text');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a?.getAttribute('target')).toBe('_blank');
  });
  it('renders raw html as text', () => {
    expect(out('<iframe src=x></iframe>').textContent).toContain('<iframe src=x></iframe>');
  });
});

describe('renderMarkdown inert content', () => {
  it('renders fences as pre>code text without calling any processor', () => {
    const el = out('```dataviewjs\ndv.x()\n```');
    expect(el.querySelector('pre > code')?.textContent).toBe('dv.x()');
    expect(render).not.toHaveBeenCalled();
  });
  it('sanitizes the language class', () => {
    expect(out('```js\nx\n```').querySelector('code')?.className).toBe('language-js');
    expect(out('```bad"onload=x\nx\n```').querySelector('code')?.className).toBe('');
    expect(out('```averyveryverylonglanguagename\nx\n```').querySelector('code')?.className).toBe('');
  });
  it('renders inline query code as text', () => {
    expect(out('`$= dv.x`').querySelector('code')?.textContent).toBe('$= dv.x');
  });
  it('unescapes code text exactly once', () => {
    expect(out('`<a> & b`').querySelector('code')?.textContent).toBe('<a> & b');
    expect(out('```\n<a> & b\n```').querySelector('code')?.textContent).toBe('<a> & b');
  });
  it('drops anchors for unsafe schemes and relative links', () => {
    for (const href of ['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', './rel', 'obsidian://open', 'JaVaScRiPt:x']) {
      const el = out(`[click](${href})`);
      expect(el.querySelector('a')).toBeNull();
      expect(el.textContent).toBe('click');
    }
  });
  it('keeps http, https and mailto links', () => {
    expect(out('[a](https://e.com/p?q=1&r=2)').querySelector('a')?.getAttribute('href')).toBe('https://e.com/p?q=1&r=2');
    expect(out('[a](mailto:x@y.z)').querySelector('a.external-link')).not.toBeNull();
  });
  it('renders wikilinks and embeds as internal links', () => {
    const a = out('see [[Note|alias]] and ![[Other#h]]').querySelectorAll('a.internal-link');
    expect(a[0]?.getAttribute('data-href')).toBe('Note');
    expect(a[0]?.textContent).toBe('alias');
    expect(a[1]?.getAttribute('data-href')).toBe('Other');
    expect(a[1]?.textContent).toBe('Other');
  });
  it('marks the root for theme styling', () => {
    expect(out('x').classList.contains('markdown-rendered')).toBe(true);
  });
});

describe('renderMarkdown structure', () => {
  it('renders headings, emphasis and breaks', () => {
    const el = out('# T\n\n###### S\n\n**b** *i* ~~d~~ a\\*b');
    expect(el.querySelector('h1')?.textContent).toBe('T');
    expect(el.querySelector('h6')?.textContent).toBe('S');
    expect(el.querySelector('strong')?.textContent).toBe('b');
    expect(el.querySelector('em')?.textContent).toBe('i');
    expect(el.querySelector('del')?.textContent).toBe('d');
    expect(el.textContent).toContain('a*b');
  });
  it('renders lists with start and disabled task checkboxes', () => {
    const el = out('3. a\n4. b\n\n- [x] done\n- [ ] todo');
    expect(el.querySelector('ol')?.getAttribute('start')).toBe('3');
    expect(el.querySelectorAll('ol li').length).toBe(2);
    const boxes = el.querySelectorAll<HTMLInputElement>('ul input');
    expect(boxes.length).toBe(2);
    expect([...boxes].map((b) => [b.type, b.disabled, b.checked])).toEqual([['checkbox', true, true], ['checkbox', true, false]]);
  });
  it('renders loose task lists with disabled checkboxes', () => {
    const boxes = out('- [x] a\n\n- [ ] b').querySelectorAll<HTMLInputElement>('li input');
    expect([...boxes].map((b) => [b.type, b.disabled, b.checked])).toEqual([['checkbox', true, true], ['checkbox', true, false]]);
  });
  it('shows html entity text literally in code and text', () => {
    expect(out('`&lt;`').querySelector('code')?.textContent).toBe('&lt;');
    expect(out('x &amp; y').textContent).toContain('x &amp; y');
  });
  it('does not put the wikilink target in href', () => {
    const a = out('[[javascript:x]]').querySelector('a.internal-link');
    expect(a?.getAttribute('href')).toBe('#');
    expect(a?.getAttribute('data-href')).toBe('javascript:x');
  });
  it('renders tables with alignment classes and no style attributes', () => {
    const el = out('|a|b|c|\n|:-|:-:|-:|\n|1|2|3|');
    expect(el.querySelectorAll('thead th').length).toBe(3);
    expect(el.querySelector('th.fxidian-align-left')).not.toBeNull();
    expect(el.querySelector('td.fxidian-align-center')).not.toBeNull();
    expect(el.querySelector('td.fxidian-align-right')?.textContent).toBe('3');
    expect(el.querySelectorAll('[style]').length).toBe(0);
  });
  it('renders blockquotes, rules and entities in text', () => {
    const el = out('> q\n\n---\n\na & b <c>');
    expect(el.querySelector('blockquote p')?.textContent).toBe('q');
    expect(el.querySelector('hr')).not.toBeNull();
    expect(el.textContent).toContain('a & b <c>');
  });
});
