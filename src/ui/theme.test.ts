import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';
import { THEME_STORAGE_KEY } from './config.ts';

describe('the theme before the first paint', () => {
  const head = html.slice(0, html.indexOf('</head>'));

  it('is read by index.html from the key the app writes', () => {
    expect(head).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`);
  });

  it('is set by a plain script in the head, which runs before the bundle', () => {
    const script = head.slice(head.indexOf('<script'), head.indexOf('</script>'));
    expect(script).toMatch(/^<script>/);
    expect(script).toContain("classList.toggle('dark'");
  });

  it('tells the browser both themes exist', () => {
    expect(head).toContain('<meta name="color-scheme" content="light dark" />');
  });
});
