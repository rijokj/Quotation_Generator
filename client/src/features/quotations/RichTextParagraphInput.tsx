import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Eraser,
  Italic,
  List,
  ListOrdered,
  Strikethrough,
  Underline,
} from 'lucide-react';
import { richTextToEditorHtml, sanitizeRichTextHtml } from '@phoenix/document-template';

interface RichTextParagraphInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  minHeightPx?: number;
  ariaLabel?: string;
}

const COLOR_SWATCHES = [
  { hex: '#000000', label: 'Black' },
  { hex: '#17365D', label: 'Phoenix Navy' },
  { hex: '#475569', label: 'Slate Gray' },
  { hex: '#047857', label: 'Emerald' },
  { hex: '#B91C1C', label: 'Crimson' },
];

export function RichTextParagraphInput({
  value,
  onChange,
  placeholder = 'Write paragraph text...',
  minHeightPx = 88,
  ariaLabel,
}: RichTextParagraphInputProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastCommittedRef = useRef<string>(sanitizeRichTextHtml(value || ''));
  const [formats, setFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    ul: false,
    ol: false,
  });
  const [focused, setFocused] = useState(false);

  // Sync DOM only when external value changes (e.g. form reset, preset switch, load quotation)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const normalized = sanitizeRichTextHtml(value || '');
    if (normalized !== lastCommittedRef.current || el.innerHTML === '') {
      const targetHtml = richTextToEditorHtml(normalized);
      if (el.innerHTML !== targetHtml) {
        el.innerHTML = targetHtml;
      }
      lastCommittedRef.current = normalized;
    }
  }, [value]);

  const refreshCommandStates = () => {
    try {
      setFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'),
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      // Ignore if selection is outside document
    }
  };

  useEffect(() => {
    const handler = () => {
      if (document.activeElement === editorRef.current) {
        refreshCommandStates();
      }
    };
    document.addEventListener('selectionchange', handler);
    return () => document.removeEventListener('selectionchange', handler);
  }, []);

  const commitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeRichTextHtml(el.innerHTML);
    lastCommittedRef.current = cleaned;
    onChange(cleaned);
  };

  const applyFormat = (
    command:
      | 'bold'
      | 'italic'
      | 'underline'
      | 'strikeThrough'
      | 'insertUnorderedList'
      | 'insertOrderedList'
      | 'removeFormat',
  ) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false);
    commitChange();
    refreshCommandStates();
  };

  const applyColor = (hex: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('foreColor', false, hex);
    commitChange();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const htmlData = e.clipboardData.getData('text/html');
    const plainData = e.clipboardData.getData('text/plain');
    if (htmlData) {
      const cleanHtml = richTextToEditorHtml(sanitizeRichTextHtml(htmlData));
      document.execCommand('insertHTML', false, cleanHtml);
    } else if (plainData) {
      document.execCommand('insertText', false, plainData);
    }
    commitChange();
  };

  const isEmpty = !sanitizeRichTextHtml(value || '').trim();

  const btnClass = (active: boolean) =>
    `w-7 h-7 rounded flex items-center justify-center text-xs transition-colors cursor-pointer ${
      active ? 'bg-[#17365D] text-white' : 'text-slate-700 hover:bg-slate-200/70'
    }`;

  return (
    <div
      className={`rounded-lg border bg-white overflow-hidden transition-colors ${
        focused ? 'border-[#17365D] ring-1 ring-[#17365D]/20' : 'border-slate-300'
      }`}
    >
      {/* Formatting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1.5 bg-slate-50 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Bold (Ctrl+B)"
            aria-label="Bold"
            aria-pressed={formats.bold}
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('bold');
            }}
            className={btnClass(formats.bold)}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title="Italic (Ctrl+I)"
            aria-label="Italic"
            aria-pressed={formats.italic}
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('italic');
            }}
            className={btnClass(formats.italic)}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title="Underline (Ctrl+U)"
            aria-label="Underline"
            aria-pressed={formats.underline}
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('underline');
            }}
            className={btnClass(formats.underline)}
          >
            <Underline className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title="Strikethrough"
            aria-label="Strikethrough"
            aria-pressed={formats.strikeThrough}
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('strikeThrough');
            }}
            className={btnClass(formats.strikeThrough)}
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-300 mx-0.5" />

          <button
            type="button"
            title="Bullet List"
            aria-label="Bullet List"
            aria-pressed={formats.ul}
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('insertUnorderedList');
            }}
            className={btnClass(formats.ul)}
          >
            <List className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title="Numbered List"
            aria-label="Numbered List"
            aria-pressed={formats.ol}
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('insertOrderedList');
            }}
            className={btnClass(formats.ol)}
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-300 mx-0.5" />

          <div className="flex items-center gap-1 px-1" title="Text color">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch.hex}
                type="button"
                title={`Color: ${swatch.label}`}
                aria-label={`Set text color ${swatch.label}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyColor(swatch.hex);
                }}
                className="w-4 h-4 rounded-full border border-slate-300 hover:scale-110 transition-transform cursor-pointer"
                style={{ backgroundColor: swatch.hex }}
              />
            ))}
          </div>

          <span className="w-px h-4 bg-slate-300 mx-0.5" />

          <button
            type="button"
            title="Clear formatting on selection"
            aria-label="Clear formatting"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('removeFormat');
            }}
            className="w-7 h-7 rounded flex items-center justify-center text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="text-[10px] text-slate-400 pr-1 hidden sm:inline">
          Select text &amp; format
        </span>
      </div>

      {/* Editable Content Area */}
      <div className="relative">
        {isEmpty ? (
          <div className="pointer-events-none absolute top-2 left-3 text-sm text-slate-400">
            {placeholder}
          </div>
        ) : null}
        <div
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          contentEditable
          suppressContentEditableWarning
          onFocus={() => {
            setFocused(true);
            refreshCommandStates();
          }}
          onBlur={() => {
            setFocused(false);
            commitChange();
          }}
          onInput={commitChange}
          onKeyUp={refreshCommandStates}
          onMouseUp={refreshCommandStates}
          onPaste={handlePaste}
          style={{ minHeight: `${minHeightPx}px` }}
          className="px-3 py-2 text-sm text-slate-900 focus:outline-none whitespace-pre-wrap leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
        />
      </div>
    </div>
  );
}
