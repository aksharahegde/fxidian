import { describe, expect, it } from 'vitest';
import { neutralizeRemote, sanitizeMarkdown } from '../../src/ui/safe-markdown';

const fence = (info: string): string => '```' + info + '\ncode\n```';
const Z = '\u{200B}';

describe('sanitizeMarkdown', () => {
  it('rewrites unknown or processor fences to text', () => {
    expect(sanitizeMarkdown(fence('dataviewjs'))).toBe(fence('text'));
    expect(sanitizeMarkdown(fence('Templater x'))).toBe(fence('text'));
    expect(sanitizeMarkdown('~~~~query\nq\n~~~~')).toBe('~~~~text\nq\n~~~~');
  });
  it('keeps allowlisted languages and bare fences', () => {
    expect(sanitizeMarkdown(fence('python'))).toBe(fence('python'));
    expect(sanitizeMarkdown(fence('JS title="a"'))).toBe(fence('JS title="a"'));
    expect(sanitizeMarkdown(fence(''))).toBe(fence(''));
  });
  it('neutralizes inline query code spans', () => {
    expect(sanitizeMarkdown('see `$= dv.pages()` and `= this.file`')).toBe(`see \`${Z}$= dv.pages()\` and \`${Z}= this.file\``);
    expect(sanitizeMarkdown('`a = b` x')).toBe('`a = b` x');
  });
  it('turns remote images into links and keeps local embeds', () => {
    expect(sanitizeMarkdown('![cat](https://e.com/a.png "t") ![p](//e.com/b.png)')).toBe('[cat](https://e.com/a.png) [p](//e.com/b.png)');
    expect(sanitizeMarkdown('![[x]] ![l](img/a.png)')).toBe('![[x]] ![l](img/a.png)');
  });
  it('escapes risky html tags', () => {
    expect(sanitizeMarkdown('<img src=https://x> <IFRAME src=y></iframe> <b>ok</b>')).toBe(
      '&lt;img src=https://x> &lt;IFRAME src=y>&lt;/iframe> <b>ok</b>',
    );
  });
  it('applies inline rules inside fences too', () => {
    const md = '```js\n![a](https://e.com/a.png) <img src=y>\n```';
    expect(sanitizeMarkdown(md)).toBe('```js\n[a](https://e.com/a.png) &lt;img src=y>\n```');
  });
  it('rewrites every fence opener regardless of nesting, lists and indentation', () => {
    expect(sanitizeMarkdown('````text\n```dataviewjs\n````')).toBe('````text\n```text\n````');
    expect(sanitizeMarkdown('- ```dataview\n  x\n  ```')).toBe('- ```text\n  x\n  ```');
    expect(sanitizeMarkdown('- a\n    ```dataviewjs\n    x')).toBe('- a\n    ```text\n    x');
    expect(sanitizeMarkdown('> ```templater')).toBe('> ```text');
    expect(sanitizeMarkdown('    ```dataviewjs')).toBe('    ```text');
    expect(sanitizeMarkdown('> ```dataviewjs')).toBe('> ```text');
  });
  it('fails closed on backtick openers with a backtick in the info', () => {
    expect(sanitizeMarkdown('```a`b')).toBe('```text');
    expect(sanitizeMarkdown('```')).toBe('```');
  });
  it('neutralizes reviewer bypass inputs', () => {
    const strip = (s: string): string => s.replaceAll(Z, '');
    const bypass1 = sanitizeMarkdown('```a`b\n`$= dv.x` ![i](https://evil/?q=1)');
    expect(bypass1).toContain(`\`${Z}$= dv.x`);
    expect(bypass1).not.toContain('![');
    expect(sanitizeMarkdown('    ```\n`$= dv.x`')).toContain(`\`${Z}$=`);
    const ref = sanitizeMarkdown('![i][r]\n\n[r]: https://evil/?q=1');
    expect(ref).toContain('\\[r]: https://evil');
    expect(sanitizeMarkdown('[r]:\n  <//evil/x>')).toContain('\\[r]:');
    expect(sanitizeMarkdown('[ok]: ./local.md')).toBe('[ok]: ./local.md');
    expect(sanitizeMarkdown('![a](<https://evil>)')).toBe('[a](<https://evil>)');
    const multi = sanitizeMarkdown('`\n$= dv.x`');
    expect(multi).toBe(`\`${Z}\n$= dv.x\``);
    expect(strip(multi)).toBe('`\n$= dv.x`');
  });
});

describe('sanitizeMarkdown html tags', () => {
  it('escapes code, pre, style, link, picture, svg and math tags', () => {
    expect(sanitizeMarkdown('<code>$= x</code>')).toBe('&lt;code>$= x&lt;/code>');
    expect(sanitizeMarkdown('<pre>x</pre><style>a{}</style><link rel=a><picture><svg><math>')).toBe(
      '&lt;pre>x&lt;/pre>&lt;style>a{}&lt;/style>&lt;link rel=a>&lt;picture>&lt;svg>&lt;math>',
    );
  });
});

describe('neutralizeRemote', () => {
  const html = (s: string): HTMLElement => {
    const el = document.createElement('div');
    el.innerHTML = s;
    return el;
  };
  it('replaces remote media with a url span and removes frames', () => {
    const el = html('<img src="https://e.com/a.png"><iframe src="https://e.com"></iframe><embed src="x"><object></object>');
    neutralizeRemote(el);
    expect(el.querySelector('img,iframe,embed,object')).toBeNull();
    expect(el.querySelector('.fxidian-blocked-remote')?.textContent).toBe('https://e.com/a.png');
  });
  it('blocks remote srcset and protocol-relative urls', () => {
    const el = html('<img srcset="a.png 1x, https://e.com/b.png 2x"><img src="//e.com/c.png">');
    neutralizeRemote(el);
    expect(el.querySelectorAll('img').length).toBe(0);
    expect(el.querySelectorAll('.fxidian-blocked-remote').length).toBe(2);
  });
  it('strips remote style urls and link hrefs', () => {
    const el = document.createElement('div');
    el.innerHTML = '<p style="background:url(https://e.com/x)">a</p><p style="color:red">b</p><link href="https://e.com/s.css">';
    neutralizeRemote(el);
    expect(el.querySelectorAll('p')[0]?.hasAttribute('style')).toBe(false);
    expect(el.querySelectorAll('p')[1]?.getAttribute('style')).toBe('color:red');
    expect(el.querySelector('link')?.hasAttribute('href')).toBe(false);
  });
  it('keeps app, data, blob and relative sources', () => {
    const el = html('<img src="app://x/a.png"><img src="data:image/png;base64,AA"><img src="blob:x"><img src="rel/a.png"><audio src="a.mp3"></audio>');
    neutralizeRemote(el);
    expect(el.querySelectorAll('img').length).toBe(4);
    expect(el.querySelector('audio')).not.toBeNull();
  });
});
