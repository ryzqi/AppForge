import { parse as parseJavaScript } from 'acorn';
import { parse as parseHtml, serializeOuter } from 'parse5';
import postcss from 'postcss';
import sanitizeHtml from 'sanitize-html';
import type { GeneratedFiles, ValidationResult } from '@/lib/types';

const allowedTags = [
  'a', 'article', 'aside', 'b', 'blockquote', 'br', 'button', 'canvas', 'caption', 'code', 'dd', 'del', 'details', 'dialog', 'div',
  'dl', 'dt', 'em', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'hr', 'i', 'img', 'input', 'label', 'legend', 'li', 'main', 'meter', 'nav', 'ol', 'option', 'output', 'p', 'picture',
  'progress', 'section', 'select', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td',
  'textarea', 'tfoot', 'th', 'thead', 'time', 'tr', 'ul',
  // Inline icon vector elements (no <use>/<foreignObject>, so no external references).
  'svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'title',
];

const allowedAttributes: Record<string, string[]> = {
  '*': ['id', 'class', 'title', 'role', 'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-current', 'aria-expanded', 'aria-live', 'aria-hidden', 'data-*', 'tabindex', 'style'],
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height', 'loading'],
  button: ['type', 'disabled', 'name', 'value'],
  input: ['type', 'name', 'value', 'placeholder', 'checked', 'disabled', 'required', 'min', 'max', 'step', 'autocomplete'],
  form: ['id', 'name'],
  label: ['for'],
  select: ['name', 'multiple', 'disabled', 'required'],
  option: ['value', 'selected', 'disabled'],
  textarea: ['name', 'rows', 'placeholder', 'required', 'disabled'],
  th: ['scope', 'colspan'],
  td: ['colspan', 'rowspan'],
  progress: ['value', 'max'],
  meter: ['value', 'min', 'max', 'low', 'high', 'optimum'],
  dialog: ['open'],
  canvas: ['width', 'height'],
  svg: ['viewBox', 'viewbox', 'xmlns', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'aria-hidden', 'focusable', 'class'],
  path: ['d', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule', 'opacity'],
  circle: ['cx', 'cy', 'r', 'fill', 'stroke', 'stroke-width', 'opacity'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'fill', 'stroke', 'stroke-width', 'opacity'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'fill', 'stroke', 'stroke-width', 'opacity'],
  line: ['x1', 'y1', 'x2', 'y2', 'stroke', 'stroke-width', 'stroke-linecap'],
  polyline: ['points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'],
  polygon: ['points', 'fill', 'stroke', 'stroke-width', 'stroke-linejoin'],
  g: ['fill', 'stroke', 'stroke-width', 'opacity', 'transform'],
};

// Inline styles stay, but only for layout values CSS cannot express statically.
// Any value containing url(), expression(), @import or a quote is rejected.
const safeStyleValue = /^(?!.*(?:url\s*\(|expression\s*\(|@import|javascript:))[a-zA-Z0-9#.%,\s()+\-*/!:]*$/i;
const styleLayoutProperties = [
  'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'display', 'gap', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row',
  'flex', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'order',
  'align-items', 'align-content', 'align-self', 'justify-content', 'justify-items', 'justify-self',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'color', 'background', 'background-color', 'opacity', 'visibility', 'overflow', 'overflow-x', 'overflow-y',
  'border', 'border-color', 'border-width', 'border-style', 'border-radius', 'font-size', 'font-weight', 'line-height',
  'text-align', 'text-decoration', 'white-space', 'word-break', 'aspect-ratio', 'object-fit',
  'position', 'inset', 'top', 'right', 'bottom', 'left', 'z-index', 'transform', 'cursor',
];
const allowedStyles = { '*': Object.fromEntries(styleLayoutProperties.map((property) => [property, [safeStyleValue]])) };

function extractBody(html: string) {
  const document = parseHtml(html) as unknown as {
    childNodes: Array<{ tagName?: string; childNodes?: unknown[] }>;
  };
  const htmlNode = document.childNodes.find((node) => node.tagName === 'html');
  const bodyNode = htmlNode?.childNodes?.find((node) => (node as { tagName?: string }).tagName === 'body') as { childNodes?: unknown[] } | undefined;
  // serializeOuter keeps the element itself; plain serialize() would emit only its
  // inner HTML and silently strip the layout wrapper (e.g. <div class="app">).
  return (bodyNode?.childNodes ?? []).map((node) => serializeOuter(node as never)).join('');
}

function inspectJavaScript(source: string) {
  const errors: string[] = [];
  let ast: ReturnType<typeof parseJavaScript>;
  try {
    ast = parseJavaScript(source, { ecmaVersion: 'latest', sourceType: 'script' });
  } catch (error) {
    return [`JavaScript syntax error: ${error instanceof Error ? error.message : 'Unable to parse source'}`];
  }

  const forbiddenIdentifiers = new Set([
    'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'importScripts',
    'localStorage', 'sessionStorage', 'indexedDB', 'caches', 'eval', 'Function', 'process', 'require',
    'parent', 'top', 'opener', 'postMessage', 'MessageChannel', 'BroadcastChannel', 'location', 'open', 'navigator',
  ]);

  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const node = value as Record<string, unknown>;
    if (node.type === 'Identifier' && typeof node.name === 'string' && forbiddenIdentifiers.has(node.name)) {
      errors.push(`Restricted browser or runtime API used: ${node.name}`);
    }
    if (node.type === 'ImportExpression') errors.push('Dynamic import is not allowed.');
    if (node.type === 'CallExpression') {
      const callee = node.callee as Record<string, unknown> | undefined;
      if (callee?.type === 'Import') errors.push('Dynamic import is not allowed.');
    }
    if (node.type === 'MemberExpression') {
      const property = node.property as Record<string, unknown> | undefined;
      const propertyName = property?.type === 'Identifier' ? property.name : property?.value;
      if (forbiddenIdentifiers.has(String(propertyName))) {
        errors.push(`Restricted API property used: ${String(propertyName)}`);
      }
      if (['parent', 'top', 'opener', 'cookie', 'domain', 'location', 'postMessage', 'open'].includes(String(propertyName))) {
        errors.push(`Restricted cross-context or document property used: ${String(propertyName)}`);
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === 'start' || key === 'end' || key === 'loc') continue;
      visit(child);
    }
  };
  visit(ast);
  return [...new Set(errors)];
}

export function validateAndSanitize(files: GeneratedFiles): ValidationResult {
  const errors: ValidationResult['errors'] = [];
  const warnings: ValidationResult['warnings'] = [];
  const maxBytes = Number(process.env.APP_MAX_GENERATED_BYTES || 60_000);
  const totalBytes = Object.values(files).reduce((sum, content) => sum + Buffer.byteLength(content, 'utf8'), 0);
  if (totalBytes > maxBytes) {
    errors.push({ file: 'all', message: `Generated files exceed the ${maxBytes.toLocaleString()} byte limit.`, severity: 'critical' });
  }

  let safeHtml = '';
  let safeCss = '';
  let safeJs = '';

  try {
    safeHtml = sanitizeHtml(files['index.html'], {
      allowedTags,
      allowedAttributes,
      allowedStyles,
      // SVG attribute names are case-sensitive: keep viewBox intact.
      parser: { lowerCaseAttributeNames: false },
      allowedSchemes: ['http', 'https', 'mailto', 'tel'],
      allowedSchemesByTag: { img: ['data'] },
      allowProtocolRelative: false,
      disallowedTagsMode: 'discard',
      transformTags: {
        a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' }),
      },
    });
    safeHtml = extractBody(safeHtml);
    if (!safeHtml.trim()) errors.push({ file: 'index.html', message: 'No usable body content was found.', severity: 'major' });
    if (/<(?:script|style|iframe|object|embed)[\s>]/i.test(safeHtml)) {
      errors.push({ file: 'index.html', message: 'Executable or embedded content remained after sanitization.', severity: 'critical' });
    }
  } catch (error) {
    errors.push({ file: 'index.html', message: `HTML validation failed: ${error instanceof Error ? error.message : 'unknown error'}`, severity: 'critical' });
  }

  try {
    const root = postcss.parse(files['styles.css']);
    root.walkAtRules((rule) => {
      if (rule.name.toLowerCase() === 'import') errors.push({ file: 'styles.css', message: 'External CSS imports are not allowed.', severity: 'critical' });
    });
    root.walkDecls((decl) => {
      if (/url\(\s*['"]?(?!data:|#)/i.test(decl.value)) {
        errors.push({ file: 'styles.css', message: 'External CSS resources are not allowed.', severity: 'critical' });
      }
    });
    safeCss = root.toString();
  } catch (error) {
    errors.push({ file: 'styles.css', message: `CSS syntax error: ${error instanceof Error ? error.message : 'Unable to parse CSS'}`, severity: 'critical' });
  }

  const jsErrors = inspectJavaScript(files['app.js']);
  jsErrors.forEach((message) => errors.push({ file: 'app.js', message, severity: 'critical' }));
  safeJs = files['app.js'];

  if (!/AppForge\.storage\.(get|set)/.test(safeJs)) {
    warnings.push({ file: 'app.js', message: 'The app does not appear to use AppForge.storage. Changes may not persist across reloads.' });
  }
  if (!/<(?:button|form|input|a)\b/i.test(safeHtml)) {
    warnings.push({ file: 'index.html', message: 'No obvious interactive controls were found in the HTML.' });
  }
  const droppedTags = ['svg', 'path', 'circle', 'rect', 'canvas', 'dialog', 'meter', 'template', 'video', 'audio']
    .filter((tag) => new RegExp(`<${tag}[\\s>]`, 'i').test(files['index.html']) && !new RegExp(`<${tag}[\\s>]`, 'i').test(safeHtml));
  if (droppedTags.length > 0) {
    warnings.push({ file: 'index.html', message: `The preview sanitizer removed ${droppedTags.join(', ')} markup, so the rendered app differs from the source. Use supported markup instead.` });
  }
  const rawStyleCount = (files['index.html'].match(/\sstyle=/gi) || []).length;
  const safeStyleCount = (safeHtml.match(/\sstyle=/gi) || []).length;
  if (rawStyleCount > safeStyleCount) {
    warnings.push({ file: 'index.html', message: `${rawStyleCount - safeStyleCount} inline style attribute(s) were dropped; only layout properties are allowed inline.` });
  }

  const valid = errors.length === 0;
  return {
    valid,
    errors,
    warnings,
    sanitized: valid ? { html: safeHtml, css: safeCss, js: safeJs } : null,
  };
}
