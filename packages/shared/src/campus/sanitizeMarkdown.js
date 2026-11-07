/**
 * Minimal markdown render for campus lesson bodies. Raw HTML in source is escaped.
 */

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineMarkdown(escaped) {
  let out = escaped;
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label, href) => {
    const safe = String(href);
    if (!/^(https?:|mailto:)/i.test(safe)) return label;
    const trimmed = safe.length > 2048 ? safe.slice(0, 2048) : safe;
    return `<a href="${trimmed}" rel="noopener noreferrer">${label}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

/**
 * @param {string} markdown
 * @returns {{ html: string, escapedRaw: boolean }}
 */
export function renderSanitizedMarkdown(markdown) {
  if (markdown == null) return { html: '', escapedRaw: true };
  const lines = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const chunks = [];
  let inCode = false;
  let codeLines = [];
  let listOpen = null;

  const flushList = () => {
    if (!listOpen) return;
    chunks.push(`</${listOpen}>`);
    listOpen = null;
  };

  const flushCode = () => {
    if (!inCode) return;
    chunks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
    codeLines = [];
    inCode = false;
  };

  for (const raw of lines) {
    if (raw.trim().startsWith('```')) {
      flushList();
      if (inCode) flushCode();
      else inCode = true;
      continue;
    }
    if (inCode) {
      codeLines.push(raw);
      continue;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushList();
      const level = heading[1].length;
      chunks.push(`<h${level}>${inlineMarkdown(escapeHtml(heading[2]))}</h${level}>`);
      continue;
    }
    const ul = /^[-*]\s+(.*)$/.exec(trimmed);
    if (ul) {
      if (listOpen !== 'ul') {
        flushList();
        listOpen = 'ul';
        chunks.push('<ul>');
      }
      chunks.push(`<li>${inlineMarkdown(escapeHtml(ul[1]))}</li>`);
      continue;
    }
    const ol = /^\d+\.\s+(.*)$/.exec(trimmed);
    if (ol) {
      if (listOpen !== 'ol') {
        flushList();
        listOpen = 'ol';
        chunks.push('<ol>');
      }
      chunks.push(`<li>${inlineMarkdown(escapeHtml(ol[1]))}</li>`);
      continue;
    }
    flushList();
    chunks.push(`<p>${inlineMarkdown(escapeHtml(trimmed))}</p>`);
  }
  flushList();
  flushCode();
  return { html: chunks.join('\n'), escapedRaw: true };
}
