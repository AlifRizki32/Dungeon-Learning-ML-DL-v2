import React, { useEffect, useMemo, useState } from 'react';
import type { ReadingFontPreference } from '../../store/useGameStore';
import {
  ChatTurn,
  CodeToken,
  ParsedListItem,
  parseMarkdownBlocks,
  tokenizeCodeLine,
  tokenizeInlineMarkdown,
} from './chatService';

interface ChatMessageProps {
  message: ChatTurn;
  readingFont?: ReadingFontPreference;
}

type KatexRenderer = {
  renderToString: (
    tex: string,
    options?: {
      displayMode?: boolean;
      throwOnError?: boolean;
      strict?: 'ignore' | 'warn' | 'error' | boolean;
      trust?: boolean;
      maxSize?: number;
      maxExpand?: number;
    }
  ) => string;
};

let cachedKatex: KatexRenderer | null = null;
let katexLoadPromise: Promise<KatexRenderer | null> | null = null;

function loadKatexOnDemand(): Promise<KatexRenderer | null> {
  if (cachedKatex) return Promise.resolve(cachedKatex);
  if (!katexLoadPromise) {
    katexLoadPromise = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ])
      .then(([mod]) => {
        const resolved = (mod.default ?? mod) as KatexRenderer;
        if (resolved && typeof resolved.renderToString === 'function') {
          cachedKatex = resolved;
          return resolved;
        }
        return null;
      })
      .catch(() => {
        katexLoadPromise = null;
        return null;
      });
  }
  return katexLoadPromise;
}

function renderKatexHtml(
  renderer: KatexRenderer,
  latex: string,
  displayMode: boolean
): string | null {
  try {
    return renderer.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      maxSize: 500,
      maxExpand: 1000,
    });
  } catch {
    return null;
  }
}

const MathNode: React.FC<{ latex: string; displayMode?: boolean }> = React.memo(
  ({ latex, displayMode = false }) => {
    const [katexMod, setKatexMod] = useState<KatexRenderer | null>(() => cachedKatex);

    useEffect(() => {
      if (katexMod) return;
      let cancelled = false;
      void loadKatexOnDemand().then((loaded) => {
        if (!cancelled && loaded) {
          setKatexMod(() => loaded);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [katexMod]);

    const html = useMemo(
      () => (katexMod ? renderKatexHtml(katexMod, latex, displayMode) : null),
      [katexMod, latex, displayMode]
    );

    if (!html) {
      if (displayMode) {
        return (
          <div className="my-2 px-3 py-2 bg-[#0d0a1a] border border-[#5c4e99] overflow-x-auto text-center">
            <code className="text-[#4fd1f5] font-mono text-xs sm:text-[13px] whitespace-pre-wrap">
              {latex}
            </code>
          </div>
        );
      }
      return (
        <code className="px-1.5 py-0.5 bg-[#0d0a1a] border border-[#5c4e99] text-[#4fd1f5] font-mono text-xs">
          {latex}
        </code>
      );
    }

    if (displayMode) {
      return (
        <div
          className="my-2 px-3 py-2 bg-[#0d0a1a] border border-[#5c4e99] overflow-x-auto text-center text-[#f4f1ea] [&_.katex-display]:my-0 [&_.katex]:text-[1.05em]"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    return (
      <span
        className="inline-block align-baseline text-[#f4f1ea] [&_.katex]:text-[1.02em]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
);
MathNode.displayName = 'MathNode';

function renderInlineFormatting(text: string, depth = 0): React.ReactNode[] {
  const tokens = tokenizeInlineMarkdown(text);

  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'code':
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 bg-[#0d0a1a] border border-[#5c4e99] text-[#4fd1f5] font-mono text-[0.88em] break-all"
          >
            {token.value}
          </code>
        );
      case 'bold':
        return (
          <strong key={idx} className="text-[#f5b935] font-bold">
            {depth < 1 ? renderInlineFormatting(token.value, depth + 1) : token.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="text-[#4ae374] italic">
            {depth < 1 ? renderInlineFormatting(token.value, depth + 1) : token.value}
          </em>
        );
      case 'math-inline':
        return <MathNode key={idx} latex={token.value} displayMode={false} />;
      case 'math-display':
        return <MathNode key={idx} latex={token.value} displayMode={true} />;
      case 'link':
        return (
          <a
            key={idx}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#4fd1f5] underline decoration-[#4fd1f5]/75 hover:text-[#f5b935] hover:decoration-[#f5b935] transition-colors break-words"
          >
            {token.label}
            <span aria-hidden="true" className="ml-0.5 text-[0.8em]">
              ↗
            </span>
          </a>
        );
      case 'text':
      default:
        return <React.Fragment key={idx}>{token.value}</React.Fragment>;
    }
  });
}

function getCodeTokenClass(type: CodeToken['type']): string {
  switch (type) {
    case 'string':
      return 'text-[#4ae374]';
    case 'keyword':
      return 'text-[#f5b935] font-bold';
    case 'number':
      return 'text-[#4fd1f5]';
    case 'property':
      return 'text-[#7dd3fc]';
    case 'comment':
      return 'text-[#cbc4e6] italic';
    case 'plain':
    default:
      return 'text-[#f4f1ea]';
  }
}

function highlightCodeLine(
  line: string,
  lineIdx: number,
  language?: string
): React.ReactNode {
  const tokens = tokenizeCodeLine(line, language);
  return (
    <div key={lineIdx} className="leading-relaxed whitespace-pre min-h-[1.25em]">
      {tokens.length === 0 ? (
        '\n'
      ) : (
        tokens.map((tok, i) => (
          <span key={i} className={getCodeTokenClass(tok.type)}>
            {tok.value}
          </span>
        ))
      )}
    </div>
  );
}

const CodeBlockWithCopy: React.FC<{ code: string; language?: string }> = ({
  code,
  language = 'python',
}) => {
  const [copied, setCopied] = useState(false);
  const displayLang = (language || 'python').toUpperCase();

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
      } else {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const lines = code.split('\n');

  return (
    <div className="my-2 bg-[#0d0a1a] border-2 border-[#5c4e99] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#120d26] border-b border-[#5c4e99]">
        <span className="font-pixel text-[10px] text-[#4fd1f5] uppercase">{displayLang}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Salin kode ${displayLang} ke papan klip`}
          className="pixel-btn px-2 py-1 bg-[#1f193d] text-[#f5b935] font-pixel text-[10px]"
        >
          {copied ? 'Tersalin ✓' : 'Salin'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto font-mono text-xs sm:text-[13px]">
        <code>{lines.map((line, idx) => highlightCodeLine(line, idx, language))}</code>
      </pre>
    </div>
  );
};

const ChatMessageComponent: React.FC<ChatMessageProps> = ({
  message,
  readingFont = 'comfortable',
}) => {
  const isUser = message.role === 'user';
  const blocks = useMemo(
    () => (isUser ? [] : parseMarkdownBlocks(message.text)),
    [isUser, message.text]
  );

  const isBrowserLocalReply =
    !isUser &&
    (message.fallbackReason === 'static_no_backend' ||
      message.modelUsed === 'offline-browser');
  const isOfflineReply =
    !isUser &&
    (Boolean(message.isFallback) ||
      message.modelUsed === 'offline-mentor' ||
      isBrowserLocalReply);
  const bodyFontClass =
    readingFont === 'comfortable'
      ? 'font-sans text-[14px] sm:text-[15px] leading-relaxed'
      : 'font-vt text-lg sm:text-xl leading-snug';

  return (
    <div
      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
      data-testid={isUser ? 'chat-message-user' : 'chat-message-mentor'}
    >
      <div className="flex flex-wrap items-center gap-1.5 mb-1 px-1">
        <span
          className={`font-pixel text-[10px] ${
            isUser ? 'text-[#f5b935]' : 'text-[#38d864]'
          }`}
        >
          {isUser ? 'PETUALANG' : 'AI MENTOR'}
        </span>
        <span aria-hidden="true" className="text-[#7c6ec4]">
          ·
        </span>
        <span className="font-mono text-[11px] text-[#cbc4e6] tabular-nums">
          {message.timestamp}
        </span>

        {!isUser && isOfflineReply && (
          <span
            data-testid="mentor-offline-badge"
            title={
              isBrowserLocalReply
                ? 'Mode statis tanpa server backend; jawaban diambil langsung dari kurikulum lokal di browser.'
                : message.fallbackReason === 'upstream_unavailable'
                ? 'Server Gemini sedang tidak tersedia; jawaban diambil dari basis kurikulum lokal.'
                : 'Mode offline aktif; jawaban diambil dari basis kurikulum lokal.'
            }
            className="px-1.5 py-0.5 bg-[#2a2010] border border-[#f5b935] text-[#f5b935] font-mono text-[10px] font-semibold leading-none"
          >
            {isBrowserLocalReply ? 'offline-browser' : 'offline-mentor'}
          </span>
        )}

        {!isUser && !isOfflineReply && message.modelUsed && (
          <span className="px-1.5 py-0.5 bg-[#120d26] border border-[#3a306e] text-[#cbc4e6] font-mono text-[10px] leading-none">
            {message.modelUsed}
          </span>
        )}

        {!isUser && message.socraticMode && (
          <span
            data-testid="mentor-socratic-turn-badge"
            className="px-1.5 py-0.5 bg-[#112438] border border-[#4fd1f5] text-[#9be7ff] font-sans text-[10px] font-semibold leading-none"
          >
            🛡 Sokratis
          </span>
        )}
      </div>

      <div
        className={`w-full max-w-[95%] p-3 border-2 ${
          isUser
            ? 'bg-[#241b2f] border-[#f5b935] text-[#f4f1ea]'
            : isOfflineReply
            ? 'bg-[#16112b] border-[#f5b935]/80 text-[#f4f1ea]'
            : 'bg-[#16112b] border-[#38d864] text-[#f4f1ea]'
        }`}
      >
        {isUser ? (
          <p className={`${bodyFontClass} whitespace-pre-wrap break-words`}>{message.text}</p>
        ) : (
          <div className={`space-y-2.5 ${bodyFontClass} break-words`}>
            {blocks.map((block, bIdx) => {
              if (block.type === 'heading') {
                return (
                  <h4
                    key={bIdx}
                    className="font-pixel text-[10px] sm:text-[11px] text-[#f5b935] pt-1 leading-relaxed"
                  >
                    {renderInlineFormatting(block.content)}
                  </h4>
                );
              }

              if (block.type === 'code') {
                return (
                  <CodeBlockWithCopy
                    key={bIdx}
                    code={block.content}
                    language={block.language}
                  />
                );
              }

              if (block.type === 'math') {
                return <MathNode key={bIdx} latex={block.content} displayMode={true} />;
              }

              if (block.type === 'blockquote') {
                const quoteLines = block.content.split('\n');
                return (
                  <blockquote
                    key={bIdx}
                    className="my-1.5 border-l-4 border-[#f5b935] bg-[#120d26] px-3 py-2 text-[#e8e2ff] space-y-1"
                  >
                    {quoteLines.map((qLine, qIdx) => (
                      <p key={qIdx} className="leading-relaxed">
                        {renderInlineFormatting(qLine)}
                      </p>
                    ))}
                  </blockquote>
                );
              }

              if (block.type === 'table' && block.headers) {
                const alignments = block.alignments || [];
                const alignClass = (idx: number) => {
                  const a = alignments[idx];
                  if (a === 'center') return 'text-center';
                  if (a === 'right') return 'text-right';
                  return 'text-left';
                };

                return (
                  <div
                    key={bIdx}
                    className="my-2 overflow-x-auto border-2 border-[#5c4e99] bg-[#0d0a1a]"
                  >
                    <table className="w-full border-collapse text-left text-[13px] sm:text-[14px]">
                      <thead>
                        <tr className="bg-[#1a1436] border-b-2 border-[#5c4e99]">
                          {block.headers.map((header, hIdx) => (
                            <th
                              key={hIdx}
                              className={`px-2.5 py-1.5 font-bold text-[#f5b935] border-r border-[#3a306e] last:border-r-0 ${alignClass(hIdx)}`}
                            >
                              {renderInlineFormatting(header)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(block.rows || []).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={`border-b border-[#2b2352] last:border-b-0 ${
                              rIdx % 2 === 1 ? 'bg-[#130f26]' : ''
                            }`}
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-2.5 py-1.5 text-[#f4f1ea] border-r border-[#2b2352] last:border-r-0 align-top ${alignClass(cIdx)}`}
                              >
                                {renderInlineFormatting(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }

              if (block.type === 'list') {
                const listItems: ParsedListItem[] =
                  block.listItems && block.listItems.length > 0
                    ? block.listItems
                    : (block.items || []).map((t, idx) => ({
                        text: t,
                        indent: 0,
                        ordered: Boolean(block.ordered),
                        marker: block.ordered ? (block.start ?? 1) + idx : undefined,
                      }));

                const ListTag = block.ordered ? 'ol' : 'ul';
                return (
                  <ListTag
                    key={bIdx}
                    start={block.ordered ? block.start ?? 1 : undefined}
                    className="space-y-1.5 pl-1"
                  >
                    {listItems.map((item, iIdx) => {
                      const padRem = item.indent * 1.15;
                      const markerNode = item.ordered ? (
                        <span className="text-[#f5b935] font-bold shrink-0 tabular-nums min-w-[1.5em]">
                          {item.marker ?? iIdx + 1}.
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`${
                            item.indent > 0 ? 'text-[#4fd1f5]' : 'text-[#38d864]'
                          } shrink-0`}
                        >
                          {item.indent > 0 ? '◦' : '▸'}
                        </span>
                      );

                      return (
                        <li
                          key={iIdx}
                          style={padRem > 0 ? { paddingLeft: `${padRem}rem` } : undefined}
                          className="flex items-start gap-2"
                        >
                          {markerNode}
                          <span className="min-w-0 flex-1">
                            {renderInlineFormatting(item.text)}
                          </span>
                        </li>
                      );
                    })}
                  </ListTag>
                );
              }

              return (
                <p key={bIdx} className="leading-relaxed">
                  {renderInlineFormatting(block.content)}
                </p>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ChatMessage = React.memo(ChatMessageComponent);
ChatMessage.displayName = 'ChatMessage';
