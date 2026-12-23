import { TestBed } from '@angular/core/testing';
import { MarkdownService } from './markdown.service';

describe('MarkdownService', () => {
  let service: MarkdownService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(MarkdownService);
  });

  it('transforms wikilinks outside code into clickable chips', () => {
    const html = service.toRawHtml(
      'Ver [[sistema_combate]] y [[nivel_01|La Forja]]. No transformar `[[literal]]`.',
    );
    expect(html).toContain('data-wikilink="sistema_combate"');
    expect(html).toContain('data-wikilink="nivel_01"');
    expect(html).toContain('>La Forja</button>');
    expect(html).toContain('<code>[[literal]]</code>');
  });

  it('adds indexed interactive checkboxes and toggles them cleanly in markdown source', () => {
    const md = '- [ ] Primero\n- [x] Segundo\n- [ ] Tercero';
    const html = service.toRawHtml(md);
    expect(html).toContain('data-checkbox-index="0"');
    expect(html).toContain('data-checkbox-index="1" checked');
    expect(html).toContain('data-checkbox-index="2"');

    const toggled = service.toggleCheckboxAtIndex(md, 0);
    expect(toggled).toBe('- [x] Primero\n- [x] Segundo\n- [ ] Tercero');

    const untoggled = service.toggleCheckboxAtIndex(toggled, 1);
    expect(untoggled).toBe('- [x] Primero\n- [ ] Segundo\n- [ ] Tercero');
  });

  it('adds quote-to-task button to blockquotes', () => {
    const html = service.toRawHtml('> Nota: Ajustar hitstop de 110ms.');
    expect(html).toContain('class="quote-to-task-btn"');
    expect(html).toContain('data-quote-text="Ajustar hitstop de 110ms."');
  });

  it('sanitizes dangerous HTML when rendering into a DOM container', async () => {
    const el = document.createElement('div');
    await service.renderInto(el, 'Hola <script>alert(1)</script><img src="x" onerror="alert(2)">');
    expect(el.innerHTML).toContain('Hola');
    expect(el.querySelector('script')).toBeNull();
    expect(el.querySelector('img')).toBeNull();
  });
});
