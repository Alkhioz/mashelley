import React from 'react';

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'code'; lang: string; code: string }
  | { type: 'hr' };

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '') {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2] });
      i++;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^[-*+]\s+/.test(cur)) {
          items.push(cur.replace(/^[-*+]\s+/, ''));
          i++;
        } else if (cur !== '' && /^\s{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] += ' ' + cur;
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^\d+\.\s+/.test(cur)) {
          items.push(cur.replace(/^\d+\.\s+/, ''));
          i++;
        } else if (cur !== '' && /^\s{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] += ' ' + cur;
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (collect contiguous non-empty non-block lines)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        next === '' ||
        /^```/.test(next) ||
        /^#{1,4}\s+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^>\s?/.test(next) ||
        /^[-*+]\s+/.test(next) ||
        /^\d+\.\s+/.test(next)
      ) {
        break;
      }
      paraLines.push(next);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|_[^_\n]+_)/g;

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[13px] text-amber-950 border border-stone-200"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('***') && token.endsWith('***')) {
      parts.push(
        <strong key={key++} className="font-semibold italic text-stone-950">
          {renderInline(token.slice(3, -3))}
        </strong>,
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      parts.push(
        <strong key={key++} className="font-semibold text-stone-950">
          {renderInline(token.slice(2, -2))}
        </strong>,
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      parts.push(
        <del key={key++} className="text-stone-500">
          {renderInline(token.slice(2, -2))}
        </del>,
      );
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      parts.push(
        <em key={key++} className="italic text-stone-800">
          {renderInline(token.slice(1, -1))}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function MarkdownContent({ content }: { content: string }) {
  const blocks = parseBlocks(content);

  return (
    <div className="space-y-3 text-sm text-stone-800 leading-relaxed">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h1 key={idx} className="font-serif text-xl font-semibold text-stone-950 pt-2 border-b border-stone-200 pb-1">
                  {renderInline(block.text)}
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2 key={idx} className="font-serif text-lg font-semibold text-stone-900 pt-2">
                  {renderInline(block.text)}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3 key={idx} className="text-sm font-semibold text-stone-900 pt-1">
                  {renderInline(block.text)}
                </h3>
              );
            }
            return (
              <h4 key={idx} className="text-xs font-semibold uppercase tracking-wide text-stone-700 pt-1">
                {renderInline(block.text)}
              </h4>
            );
          }
          case 'paragraph':
            return (
              <p key={idx} className="text-stone-800 leading-relaxed">
                {renderInline(block.text)}
              </p>
            );
          case 'ul':
            return (
              <ul key={idx} className="list-disc pl-5 space-y-1.5 text-stone-800">
                {block.items.map((item, i) => (
                  <li key={i} className="leading-relaxed">
                    {renderInline(item)}
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={idx} className="list-decimal pl-5 space-y-1.5 text-stone-800">
                {block.items.map((item, i) => (
                  <li key={i} className="leading-relaxed">
                    {renderInline(item)}
                  </li>
                ))}
              </ol>
            );
          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-amber-400 bg-amber-50/50 pl-3.5 pr-3 py-2 text-stone-700 italic rounded-r-lg space-y-1"
              >
                {block.lines.map((line, i) => (
                  <p key={i}>{renderInline(line)}</p>
                ))}
              </blockquote>
            );
          case 'code':
            return (
              <pre
                key={idx}
                className="overflow-x-auto rounded-lg border border-stone-200 bg-stone-900 p-3 font-mono text-xs text-stone-100 leading-normal"
              >
                <code>{block.code}</code>
              </pre>
            );
          case 'hr':
            return <hr key={idx} className="border-stone-200 my-3" />;
        }
      })}
    </div>
  );
}
