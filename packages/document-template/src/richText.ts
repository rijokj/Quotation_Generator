export type RichTextNode =
  | { type: 'text'; text: string }
  | { type: 'br' }
  | { type: 'tag'; tag: 'strong' | 'em' | 'u' | 's' | 'ul' | 'ol' | 'li'; children: RichTextNode[] }
  | { type: 'color'; color: string; children: RichTextNode[] };

const ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
};

function decodeBasicEntities(text: string): string {
  return text.replace(/&(nbsp|amp|lt|gt|quot|#39|#x27);/gi, (match) => {
    return ENTITY_MAP[match.toLowerCase()] ?? match;
  });
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeHexColor(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const hexMatch = trimmed.match(/^#([0-9a-fA-F]{6})$/);
  if (hexMatch) return `#${hexMatch[1].toUpperCase()}`;

  const shortHex = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (shortHex) {
    const [r, g, b] = shortHex[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgbMatch) {
    const clampHex = (n: string) =>
      Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0').toUpperCase();
    return `#${clampHex(rgbMatch[1])}${clampHex(rgbMatch[2])}${clampHex(rgbMatch[3])}`;
  }
  return null;
}

function extractSpanFormats(rawTag: string): {
  formats: Array<'strong' | 'em' | 'u' | 's'>;
  color: string | null;
} {
  const styleMatch = rawTag.match(/style\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (!styleMatch) return { formats: [], color: null };
  const style = styleMatch[1] ?? styleMatch[2] ?? '';
  const lower = style.toLowerCase();
  const formats: Array<'strong' | 'em' | 'u' | 's'> = [];
  if (/font-weight\s*:\s*(bold|[6-9]00)\b/.test(lower)) {
    formats.push('strong');
  }
  if (/font-style\s*:\s*italic\b/.test(lower)) {
    formats.push('em');
  }
  if (/text-decoration(?:-line)?\s*:[^;]*underline/.test(lower)) {
    formats.push('u');
  }
  if (/text-decoration(?:-line)?\s*:[^;]*line-through/.test(lower)) {
    formats.push('s');
  }
  const colorMatch = style.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
  const color = normalizeHexColor(colorMatch?.[1]);
  return { formats, color };
}

function extractFontTagColor(rawTag: string): string | null {
  const attrMatch = rawTag.match(/color\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  return normalizeHexColor(attrMatch?.[1] ?? attrMatch?.[2] ?? attrMatch?.[3]);
}

type OpenStackEntry = {
  source: string;
  closeTags: string[];
};

function findLastOpen(stack: OpenStackEntry[], sources: string[]): number {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (sources.includes(stack[i].source)) {
      return i;
    }
  }
  return -1;
}

/**
 * Normalizes and sanitizes rich paragraph HTML to a strict allowlist:
 * <strong>, <em>, <u>, <s>, <ul>, <ol>, <li>, <span style="color:#RRGGBB">, and line breaks (\n).
 * Works identically in browser and Node without DOM dependencies.
 */
export function sanitizeRichTextHtml(rawInput: string): string {
  if (!rawInput) return '';

  const stripped = rawInput
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/\r\n/g, '\n');

  const tagPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)(?:\s+[^>]*)?\s*(\/?)>/g;
  const openTagStack: OpenStackEntry[] = [];
  const out: string[] = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let blockHasContent = false;
  let justOpenedEmptyBlock = false;

  const insideList = () => openTagStack.some((e) => e.source === 'ul' || e.source === 'ol');

  const pushText = (chunk: string) => {
    if (!chunk) return;
    const decoded = decodeBasicEntities(chunk);
    if (decoded) {
      out.push(escapeHtmlText(decoded));
      blockHasContent = true;
      justOpenedEmptyBlock = false;
    }
  };

  while ((match = tagPattern.exec(stripped)) !== null) {
    if (match.index > lastIndex) {
      pushText(stripped.slice(lastIndex, match.index));
    }
    lastIndex = tagPattern.lastIndex;

    const isClosing = match[1] === '/';
    const tagName = match[2].toLowerCase();
    const rawTag = match[0];

    if (tagName === 'br') {
      if (justOpenedEmptyBlock) {
        justOpenedEmptyBlock = false;
      } else {
        out.push('\n');
        blockHasContent = true;
      }
      continue;
    }

    if (tagName === 'ul' || tagName === 'ol') {
      if (!isClosing) {
        out.push(`<${tagName}>`);
        openTagStack.push({ source: tagName, closeTags: [`</${tagName}>`] });
        justOpenedEmptyBlock = false;
      } else {
        const idx = findLastOpen(openTagStack, [tagName]);
        if (idx !== -1) {
          const [entry] = openTagStack.splice(idx, 1);
          out.push(...entry.closeTags);
        }
      }
      continue;
    }

    if (tagName === 'li') {
      if (insideList()) {
        if (!isClosing) {
          out.push('<li>');
          openTagStack.push({ source: 'li', closeTags: ['</li>'] });
          justOpenedEmptyBlock = true;
          blockHasContent = false;
        } else {
          const idx = findLastOpen(openTagStack, ['li']);
          if (idx !== -1) {
            const [entry] = openTagStack.splice(idx, 1);
            out.push(...entry.closeTags);
          }
          justOpenedEmptyBlock = false;
        }
      } else if (!isClosing && (blockHasContent || out.length > 0)) {
        out.push('\n• ');
        blockHasContent = true;
      }
      continue;
    }

    if (tagName === 'div' || tagName === 'p') {
      if (!isClosing) {
        if (!insideList() && (blockHasContent || out.length > 0)) {
          out.push('\n');
        }
        justOpenedEmptyBlock = true;
        blockHasContent = false;
      } else {
        justOpenedEmptyBlock = false;
      }
      continue;
    }

    if (tagName === 'b' || tagName === 'strong') {
      if (!isClosing) {
        out.push('<strong>');
        openTagStack.push({ source: tagName, closeTags: ['</strong>'] });
      } else {
        const idx = findLastOpen(openTagStack, ['b', 'strong']);
        if (idx !== -1) {
          openTagStack.splice(idx, 1);
          out.push('</strong>');
        }
      }
      continue;
    }

    if (tagName === 'i' || tagName === 'em') {
      if (!isClosing) {
        out.push('<em>');
        openTagStack.push({ source: tagName, closeTags: ['</em>'] });
      } else {
        const idx = findLastOpen(openTagStack, ['i', 'em']);
        if (idx !== -1) {
          openTagStack.splice(idx, 1);
          out.push('</em>');
        }
      }
      continue;
    }

    if (tagName === 'u') {
      if (!isClosing) {
        out.push('<u>');
        openTagStack.push({ source: 'u', closeTags: ['</u>'] });
      } else {
        const idx = findLastOpen(openTagStack, ['u']);
        if (idx !== -1) {
          openTagStack.splice(idx, 1);
          out.push('</u>');
        }
      }
      continue;
    }

    if (tagName === 's' || tagName === 'strike' || tagName === 'del') {
      if (!isClosing) {
        out.push('<s>');
        openTagStack.push({ source: tagName, closeTags: ['</s>'] });
      } else {
        const idx = findLastOpen(openTagStack, ['s', 'strike', 'del']);
        if (idx !== -1) {
          openTagStack.splice(idx, 1);
          out.push('</s>');
        }
      }
      continue;
    }

    if (tagName === 'span') {
      if (!isClosing) {
        const { formats, color } = extractSpanFormats(rawTag);
        const closeTags: string[] = [];
        if (color) {
          out.push(`<span style="color:${color}">`);
          closeTags.unshift('</span>');
        }
        for (const f of formats) {
          out.push(`<${f}>`);
          closeTags.unshift(`</${f}>`);
        }
        openTagStack.push({ source: 'span', closeTags });
      } else {
        const idx = findLastOpen(openTagStack, ['span']);
        if (idx !== -1) {
          const [entry] = openTagStack.splice(idx, 1);
          out.push(...entry.closeTags);
        }
      }
      continue;
    }

    if (tagName === 'font') {
      if (!isClosing) {
        const color = extractFontTagColor(rawTag);
        const closeTags: string[] = [];
        if (color) {
          out.push(`<span style="color:${color}">`);
          closeTags.unshift('</span>');
        }
        openTagStack.push({ source: 'font', closeTags });
      } else {
        const idx = findLastOpen(openTagStack, ['font']);
        if (idx !== -1) {
          const [entry] = openTagStack.splice(idx, 1);
          out.push(...entry.closeTags);
        }
      }
      continue;
    }
  }

  if (lastIndex < stripped.length) {
    pushText(stripped.slice(lastIndex));
  }

  for (let i = openTagStack.length - 1; i >= 0; i--) {
    out.push(...openTagStack[i].closeTags);
  }

  const result = out
    .join('')
    .replace(/<(strong|em|u|s)><\/\1>/g, '')
    .replace(/\u200B/g, '');

  const visibleText = result.replace(/<[^>]+>/g, '').trim();
  if (!visibleText) {
    return '';
  }
  return result;
}

/**
 * Converts sanitized HTML or plain text into safe React-renderable AST nodes.
 * Never uses dangerouslySetInnerHTML.
 */
export function parseRichTextNodes(input: string): RichTextNode[] {
  const normalized = sanitizeRichTextHtml(input);
  if (!normalized) return [];

  const tokenRegex = /<(\/?)(strong|em|u|s|ul|ol|li)>|<span style="color:(#[0-9A-F]{6})">|<\/span>|\n/g;
  const root: RichTextNode[] = [];
  type Frame =
    | { kind: 'tag'; tag: 'strong' | 'em' | 'u' | 's' | 'ul' | 'ol' | 'li'; children: RichTextNode[] }
    | { kind: 'color'; color: string; children: RichTextNode[] };
  const stack: Frame[] = [];

  const appendNode = (node: RichTextNode) => {
    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node);
    } else {
      root.push(node);
    }
  };

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      const text = decodeBasicEntities(normalized.slice(lastIndex, match.index));
      if (text) appendNode({ type: 'text', text });
    }
    lastIndex = tokenRegex.lastIndex;

    if (match[0] === '\n') {
      appendNode({ type: 'br' });
      continue;
    }

    if (match[3]) {
      stack.push({ kind: 'color', color: match[3], children: [] });
      continue;
    }

    if (match[0] === '</span>') {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].kind === 'color') {
          const closed = stack.splice(i, 1)[0] as Extract<Frame, { kind: 'color' }>;
          appendNode({ type: 'color', color: closed.color, children: closed.children });
          break;
        }
      }
      continue;
    }

    const isClosing = match[1] === '/';
    const tag = match[2] as 'strong' | 'em' | 'u' | 's' | 'ul' | 'ol' | 'li';

    if (!isClosing) {
      stack.push({ kind: 'tag', tag, children: [] });
    } else {
      for (let i = stack.length - 1; i >= 0; i--) {
        const frame = stack[i];
        if (frame.kind === 'tag' && frame.tag === tag) {
          const closed = stack.splice(i, 1)[0] as Extract<Frame, { kind: 'tag' }>;
          appendNode({ type: 'tag', tag: closed.tag, children: closed.children });
          break;
        }
      }
    }
  }

  if (lastIndex < normalized.length) {
    const text = decodeBasicEntities(normalized.slice(lastIndex));
    if (text) appendNode({ type: 'text', text });
  }

  while (stack.length > 0) {
    const unclosed = stack.pop()!;
    if (unclosed.kind === 'color') {
      appendNode({ type: 'color', color: unclosed.color, children: unclosed.children });
    } else {
      appendNode({ type: 'tag', tag: unclosed.tag, children: unclosed.children });
    }
  }

  return root;
}

export function richTextToEditorHtml(input: string): string {
  const safe = sanitizeRichTextHtml(input);
  return safe.replace(/\n/g, '<br>');
}
