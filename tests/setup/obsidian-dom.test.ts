// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { Component } from '../mocks/obsidian';

test('createDiv applies cls, text, attr', () => {
  const el = document.body.createDiv({ cls: 'a b', text: 'hi', attr: { 'data-x': '1' } });
  expect(el.className).toBe('a b');
  expect(el.textContent).toBe('hi');
  expect(el.dataset.x).toBe('1');
});
test('empty, setText, toggleClass', () => {
  const el = document.body.createDiv();
  el.createSpan({ text: 'x' });
  el.empty();
  expect(el.childNodes.length).toBe(0);
  el.setText('y');
  expect(el.textContent).toBe('y');
  el.toggleClass('on', true);
  expect(el.classList.contains('on')).toBe(true);
});
test('Component unload runs registered callbacks and children', () => {
  const parent = new Component();
  const child = new Component();
  const fn = vi.fn();
  child.register(fn);
  parent.addChild(child);
  parent.load();
  parent.unload();
  expect(fn).toHaveBeenCalledOnce();
});
test('registerDomEvent listener removed on unload', () => {
  const c = new Component();
  const el = document.body.createDiv();
  const fn = vi.fn();
  c.load();
  c.registerDomEvent(el, 'click', fn);
  c.unload();
  el.click();
  expect(fn).not.toHaveBeenCalled();
});
