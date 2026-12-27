import React, { useState } from 'react';
import { ChevronLeft, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NavigationShell } from '../components/NavigationShell';
import { NoteCard } from '../components/NoteCard';
import { useNotes } from '../context/NotesContext';
import {
  formatTrashRemainingLabel,
  TRASH_RETENTION_DAYS,
} from '../utils/noteHelpers';

export function TrashScreen() {
  const {
    trashedNotes,
    getFolderById,
    restoreDeletedNote,
    permanentlyDeleteNote,
    emptyTrash,
    goBack,
  } = useNotes();

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);

  return (
    <NavigationShell showMobileTabs>
      <section className="px-5 sm:px-8 pt-5 pb-8 space-y-3">
        {trashedNotes.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {trashedNotes.length} {trashedNotes.length === 1 ? 'note' : 'notes'} · Cleared after {TRASH_RETENTION_DAYS} days
            </p>
            <button
              type="button"
              onClick={() => setEmptyOpen(true)}
              className="min-h-[34px] px-3 rounded-full text-xs font-semibold text-[#E45B5B] bg-[#E45B5B]/10 hover:bg-[#E45B5B]/15 transition-colors cursor-pointer shrink-0"
            >
              Empty Trash
            </button>
          </div>
        )}
        {trashedNotes.length === 0 ? (
          <div className="mt-16 flex flex-col items-center text-center px-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-secondary)]">
              <Trash2 className="h-6 w-6" strokeWidth={1.6} />
            </div>
            <h2 className="mt-4 text-base font-semibold">Trash is empty</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-xs">
              Deleted notes stay here for {TRASH_RETENTION_DAYS} days before being removed forever.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {trashedNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                folder={getFolderById(note.folderId)}
                onClick={() => restoreDeletedNote(note.id)}
                onRestore={() => restoreDeletedNote(note.id)}
                onPermanentDelete={() => setDeleteId(note.id)}
                footerBadge={formatTrashRemainingLabel(note.deletedAt, Date.now())}
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Forever?"
        description="This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleteId) permanentlyDeleteNote(deleteId);
        }}
        onClose={() => setDeleteId(null)}
      />

      <ConfirmDialog
        open={emptyOpen}
        title="Empty Trash?"
        description={`All ${trashedNotes.length} notes in Trash will be permanently deleted. This action cannot be undone.`}
        confirmLabel="Empty Trash"
        onConfirm={emptyTrash}
        onClose={() => setEmptyOpen(false)}
      />
    </NavigationShell>
  );
}
