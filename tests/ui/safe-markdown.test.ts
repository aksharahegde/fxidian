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
  it('leaves fenced content untouched by inline rules', () => {
    const inner = '`$= x` ![a](https://e.com/a.png) <img src=y>';
    expect(sanitizeMarkdown(`\`\`\`js\n${inner}\n\`\`\`\n\`$= y\``)).toBe(`\`\`\`js\n${inner}\n\`\`\`\n\`${Z}$= y\``);
  });
  it('treats a shorter inner fence as content and handles fences in lists', () => {
    expect(sanitizeMarkdown('````text\n```dataviewjs\n````')).toBe('````text\n```dataviewjs\n````');
    expect(sanitizeMarkdown('- ```dataview\n  x\n  ```')).toBe('- ```text\n  x\n  ```');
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
  it('keeps app, data, blob and relative sources', () => {
    const el = html('<img src="app://x/a.png"><img src="data:image/png;base64,AA"><img src="blob:x"><img src="rel/a.png"><audio src="a.mp3"></audio>');
    neutralizeRemote(el);
    expect(el.querySelectorAll('img').length).toBe(4);
    expect(el.querySelector('audio')).not.toBeNull();
  });
});
