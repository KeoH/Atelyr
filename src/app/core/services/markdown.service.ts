import { Injectable } from '@angular/core';
import { marked } from 'marked';

const ALLOWED_ELEMENTS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'code',
  'pre',
  'blockquote',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'input',
  'button',
  'span',
];

const ALLOWED_ATTRIBUTES = [
  'class',
  'href',
  'title',
  'target',
  'rel',
  'type',
  'checked',
  'data-wikilink',
  'data-checkbox-index',
  'data-quote-text',
];

function escapeAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

@Injectable({ providedIn: 'root' })
export class MarkdownService {
  private domPurifyPromise: Promise<typeof import('dompurify')['default']> | null = null;

  /**
   * Converts Markdown with `[[wikilinks]]`, interactive checkboxes and quote-to-task buttons
   * into HTML ready for safe sanitization.
   */
  toRawHtml(markdown: string): string {
    const source = markdown ?? '';
    let checkboxIdx = 0;

    // Parse Markdown with marked (GFM enabled by default).
    const parsed = marked.parse(source, { gfm: true, breaks: false, async: false }) as string;

    // Replace task list checkboxes with interactive numbered checkboxes.
    const withCheckboxes = parsed.replace(
      /<li>\s*<input\s+([^>]*?)type="checkbox"([^>]*)>/gi,
      (_match, before: string, after: string) => {
        const isChecked = /\bchecked\b/i.test(before + after);
        const idx = checkboxIdx++;
        const checkedAttr = isChecked ? ' checked' : '';
        return `<li class="md-task-item"><input type="checkbox" class="md-checkbox" data-checkbox-index="${idx}"${checkedAttr}>`;
      },
    );

    // Replace `[[doc_id]]` / `[[doc_id|Label]]` outside of <code> tags.
    const withWikilinks = this.replaceWikilinksOutsideCode(withCheckboxes);

    // Add "Convertir en tarea" button at the end of blockquotes.
    return withWikilinks.replace(
      /<blockquote>([\s\S]*?)<\/blockquote>/gi,
      (_match, inner: string) => {
        const plain = inner
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/^Nota:\s*/i, '');
        if (!plain) {
          return `<blockquote>${inner}</blockquote>`;
        }
        const short = plain.slice(0, 220);
        return `<blockquote>${inner}<button type="button" class="quote-to-task-btn" data-quote-text="${escapeAttr(short)}">+ Convertir en tarea</button></blockquote>`;
      },
    );
  }

  /**
   * Safely sanitizes and inserts rendered Markdown using the native Sanitizer API (`setHTML`)
   * with a code-split DOMPurify fallback (Modern Web Guidance `sanitize-untrusted-html`).
   */
  async renderInto(container: HTMLElement, markdown: string): Promise<void> {
    const rawHtml = this.toRawHtml(markdown);
    const maybeSanitizerEl = container as HTMLElement & {
      setHTML?: (input: string, options?: { sanitizer?: { elements: string[]; attributes: string[] } }) => void;
    };

    if ('setHTML' in Element.prototype && typeof maybeSanitizerEl.setHTML === 'function') {
      maybeSanitizerEl.setHTML(rawHtml, {
        sanitizer: {
          elements: ALLOWED_ELEMENTS,
          attributes: ALLOWED_ATTRIBUTES,
        },
      });
      return;
    }

    const DOMPurify = await this.loadDomPurify();
    container.innerHTML = DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
      ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
    });
  }

  /**
   * Toggles the N-th Markdown task checkbox (`- [ ]` <-> `- [x]`) in raw source text.
   */
  toggleCheckboxAtIndex(markdown: string, targetIndex: number): string {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    let currentIndex = 0;
    let inFence = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;

      const match = line.match(/^(\s*[-*+]\s+\[)([ xX])(\]\s*.*)$/);
      if (match) {
        if (currentIndex === targetIndex) {
          const nextMark = match[2] === ' ' ? 'x' : ' ';
          lines[i] = `${match[1]}${nextMark}${match[3]}`;
          break;
        }
        currentIndex++;
      }
    }
    return lines.join('\n');
  }

  private replaceWikilinksOutsideCode(html: string): string {
    const segments = html.split(/(<code[\s\S]*?<\/code>|<pre[\s\S]*?<\/pre>)/gi);
    return segments
      .map((seg, index) => {
        // Odd indexes are <code>/<pre> blocks — leave them untouched.
        if (index % 2 === 1) return seg;
        return seg.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_m, rawId: string, rawLabel?: string) => {
          const id = rawId.trim();
          const label = (rawLabel ?? id).trim();
          if (!id) return _m;
          return `<button type="button" class="wikilink-chip" data-wikilink="${escapeAttr(id)}">${escapeHtml(label)}</button>`;
        });
      })
      .join('');
  }

  private loadDomPurify(): Promise<typeof import('dompurify')['default']> {
    this.domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? (mod as unknown as typeof import('dompurify')['default']));
    return this.domPurifyPromise;
  }
}
