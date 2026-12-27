import React, { useState } from 'react';
import { Archive, ChevronLeft } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NavigationShell } from '../components/NavigationShell';
import { NoteCard } from '../components/NoteCard';
import { useNotes } from '../context/NotesContext';

export function ArchiveScreen() {
  const {
    archivedNotes,
    getFolderById,
    restoreArchivedNote,
    permanentlyDeleteNote,
    navigate,
    goBack,
  } = useNotes();

  const [deleteId, setDeleteId] = useState<string | null>(null);

  return (
    <NavigationShell showMobileTabs>
      <section className="px-5 sm:px-8 pt-5 pb-8 space-y-3">
        {archivedNotes.length > 0 && (
          <p className="px-1 text-xs text-[var(--text-secondary)] tabular-nums">
            {archivedNotes.length} {archivedNotes.length === 1 ? 'note' : 'notes'}
          </p>
        )}
        {archivedNotes.length === 0 ? (
          <div className="mt-16 flex flex-col items-center text-center px-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-secondary)]">
              <Archive className="h-6 w-6" strokeWidth={1.6} />
            </div>
            <h2 className="mt-4 text-base font-semibold">No archived notes</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-xs">
              Notes you archive stay safe here, away from your main list.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {archivedNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                folder={getFolderById(note.folderId)}
                onClick={() => navigate('note-details', { noteId: note.id })}
                onRestore={() => restoreArchivedNote(note.id)}
                onPermanentDelete={() => setDeleteId(note.id)}
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Forever?"
        description="This can't be undone. This note will be removed permanently."
        confirmLabel="Delete Forever"
        onConfirm={() => {
          if (deleteId) permanentlyDeleteNote(deleteId);
        }}
        onClose={() => setDeleteId(null)}
      />
    </NavigationShell>
  );
}
