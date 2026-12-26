import React from 'react';
import {
  Bold,
  Camera,
  Check,
  CheckSquare,
  ChevronLeft,
  Code2,
  Heading2,
  Highlighter,
  ImagePlus,
  Italic,
  Languages,
  Link2,
  List,
  ListOrdered,
  Lock,
  Mic,
  Minus,
  Palette,
  PenTool,
  Quote,
  RotateCcw,
  ScanText,
  Sparkles,
  Strikethrough,
  Table2,
  Underline,
} from 'lucide-react';
import { NavigationShell } from '../components/NavigationShell';
import { useNotes } from '../context/NotesContext';
import { MAX_SELECTED_TEXT_TOOLS, TEXT_TOOLS_CATALOG } from '../services/textToolsService';
import { TextToolId } from '../types/notes';

function renderToolIcon(id: TextToolId) {
  const cls = 'h-[18px] w-[18px]';
  switch (id) {
    case 'bold':
      return <Bold className={cls} strokeWidth={2.2} />;
    case 'italic':
      return <Italic className={cls} strokeWidth={1.9} />;
    case 'underline':
      return <Underline className={cls} strokeWidth={1.9} />;
    case 'strikethrough':
      return <Strikethrough className={cls} strokeWidth={1.9} />;
    case 'highlight':
      return <Highlighter className={cls} strokeWidth={1.9} />;
    case 'text_color':
      return <Palette className={cls} strokeWidth={1.9} />;
    case 'bullet_list':
      return <List className={cls} strokeWidth={1.9} />;
    case 'numbered_list':
      return <ListOrdered className={cls} strokeWidth={1.9} />;
    case 'checklist':
      return <CheckSquare className={cls} strokeWidth={1.9} />;
    case 'quote':
      return <Quote className={cls} strokeWidth={1.9} />;
    case 'text_size':
      return <Heading2 className={cls} strokeWidth={1.9} />;
    case 'simple_table':
      return <Table2 className={cls} strokeWidth={1.9} />;
    case 'insert_link':
      return <Link2 className={cls} strokeWidth={1.9} />;
    case 'divider':
      return <Minus className={cls} strokeWidth={1.9} />;
    case 'code_block':
      return <Code2 className={cls} strokeWidth={1.9} />;
    case 'quick_sketch':
      return <PenTool className={cls} strokeWidth={1.9} />;
    case 'add_image':
      return <ImagePlus className={cls} strokeWidth={1.9} />;
    case 'take_photo':
      return <Camera className={cls} strokeWidth={1.9} />;
    case 'ocr_scan':
      return <ScanText className={cls} strokeWidth={1.9} />;
    case 'voice_typing':
      return <Mic className={cls} strokeWidth={1.9} />;
    case 'translate':
      return <Languages className={cls} strokeWidth={1.9} />;
    case 'ai_enhance':
      return <Sparkles className={cls} strokeWidth={1.9} />;
  }
}

export function TextToolsScreen() {
  const {
    textToolsConfig,
    selectedTextTools,
    toggleSelectedTextTool,
    resetSelectedTextTools,
    isPremium,
    goBack,
  } = useNotes();

  const availableTools = TEXT_TOOLS_CATALOG.filter(
    (tool) => textToolsConfig.tools[tool.id]?.enabled !== false
  );

  const selectedCount = availableTools.filter((tool) =>
    selectedTextTools.includes(tool.id)
  ).length;
  const limitReached = selectedCount >= MAX_SELECTED_TEXT_TOOLS;

  return (
    <NavigationShell showMobileTabs={false}>
      <header className="sticky top-0 z-20 ios-glass-header px-4 sm:px-8 pt-5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={goBack}
              aria-label="Back"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2} />
            </button>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] truncate">
              Text Tools
            </h1>
          </div>

          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold tabular-nums shrink-0 ${
              limitReached
                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'bg-[var(--bg-card)] border border-[var(--card-border)] text-[var(--text-secondary)]'
            }`}
          >
            {selectedCount} / {MAX_SELECTED_TEXT_TOOLS}
          </span>
        </div>
      </header>

      <section className="px-5 sm:px-8 pt-2 pb-12 space-y-4">
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-xs text-[var(--text-secondary)]">
            Choose up to {MAX_SELECTED_TEXT_TOOLS} tools for your editor bar.
          </p>
          <button
            type="button"
            onClick={resetSelectedTextTools}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:opacity-80 cursor-pointer shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Reset</span>
          </button>
        </div>

        <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
          {availableTools.map((tool) => {
            const isSelected = selectedTextTools.includes(tool.id);
            const isToolPremium = Boolean(textToolsConfig.tools[tool.id]?.premium);
            const showLock = isToolPremium && !isPremium;
            const dimmed = !isSelected && limitReached;

            return (
              <button
                key={tool.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleSelectedTextTool(tool.id)}
                className={`flex w-full min-h-[60px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--accent-soft)]/35 hover:bg-[var(--accent-soft)]/50'
                    : 'hover:bg-[var(--bg-subtle)]/45'
                } ${dimmed ? 'opacity-55' : ''}`}
              >
                <span className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-primary)] text-white dark:text-[#171717]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {renderToolIcon(tool.id)}
                  </span>

                  <span className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
                      {tool.label}
                    </span>
                    {showLock && (
                      <Lock
                        className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0"
                        strokeWidth={2}
                      />
                    )}
                  </span>
                </span>

                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white dark:text-[#171717]'
                      : 'border-[var(--text-secondary)]/40 bg-transparent'
                  }`}
                >
                  {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={2.75} />}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </NavigationShell>
  );
}
