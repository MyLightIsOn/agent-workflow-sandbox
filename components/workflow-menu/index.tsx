'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { useWorkflowStore } from '@/lib/store/workflow-store';
import { getWorkflowPersistence } from '@/lib/store/persistence-instance';
import type { SavedWorkflowSummary } from '@/lib/storage/workflow-db';
import { relativeTime } from '@/lib/format/relative-time';

const iconButton =
  'inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60';

/** The workflows saved in this browser: switch, create, rename, delete. */
export function WorkflowMenu() {
  const workflowId = useWorkflowStore(s => s.workflowId);
  const [open, setOpen] = useState(false);
  /** undefined: loading. null: the browser's storage could not be read */
  const [workflows, setWorkflows] = useState<SavedWorkflowSummary[] | null | undefined>(undefined);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /** A switch that was held back because the open workflow could not be saved */
  const [heldBack, setHeldBack] = useState<{ openId: string | null } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    const persistence = getWorkflowPersistence();
    // So the list shows the workflow on the canvas as it is now
    await persistence.flush();
    setWorkflows(await persistence.list());
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setRenaming(null);
    setDeletingId(null);
    setHeldBack(null);
  }, []);

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    setOpen(true);
    void reload();
  };

  const commitRename = async () => {
    if (!renaming) return;
    const name = renaming.name.trim();
    setRenaming(null);
    if (!name) return;
    await getWorkflowPersistence().rename(renaming.id, name);
    await reload();
  };
  // The document listener below needs the rename as it is now, not as it was when the menu opened
  const commitRenameRef = useRef(commitRename);
  useEffect(() => {
    commitRenameRef.current = commitRename;
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current?.contains(event.target as Node)) return;
      // Closing unmounts the rename field before it can blur: keep what was typed
      void commitRenameRef.current();
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  /** `openId` null: a new workflow. Held back, with a question, if the open workflow could not be saved */
  const switchTo = async (openId: string | null, evenIfUnsaved = false) => {
    const persistence = getWorkflowPersistence();
    const switched = openId === null
      ? await persistence.createNew({ evenIfUnsaved })
      : (await persistence.open(openId, { evenIfUnsaved })) !== 'unsaved';
    if (switched) close();
    else setHeldBack({ openId });
  };

  const handleNew = () => switchTo(null);

  const handleOpen = (id: string) => {
    if (id === workflowId) close();
    else void switchTo(id);
  };

  const handleDelete = async (id: string) => {
    setDeletingId(null);
    await getWorkflowPersistence().remove(id);
    await reload();
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label="Saved workflows"
        aria-haspopup="true"
        aria-expanded={open}
        title="Saved workflows"
        className={`inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground ${open ? 'bg-accent text-foreground' : ''}`}
      >
        <ChevronsUpDown className="size-4" aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-80 rounded-md border border-border bg-popover text-popover-foreground shadow-lg">
          <button
            type="button"
            onClick={handleNew}
            className="flex w-full items-center gap-2 rounded-t-md px-3 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Plus className="size-4 text-muted-foreground" aria-hidden="true" />
            New workflow
          </button>

          {heldBack && (
            <div role="alert" className="border-t border-border bg-warning/10 px-3 py-2">
              <p className="text-[12px] text-foreground">
                This workflow could not be saved in the browser. If you switch now, its latest changes may be lost. Export JSON keeps a copy.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => switchTo(heldBack.openId, true)}
                  className="inline-flex h-6 items-center rounded bg-warning/15 px-2 text-[12px] font-medium text-warning transition-colors hover:bg-warning/25"
                >
                  Switch anyway
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setHeldBack(null)}
                  className="inline-flex h-6 items-center rounded px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
                >
                  Stay here
                </button>
              </div>
            </div>
          )}

          <div className="border-t border-border px-3 pb-1 pt-2">
            <span className="eyebrow">Saved in this browser</span>
          </div>

          {workflows === undefined ? (
            <p className="px-3 pb-3 pt-1 text-[12px] text-muted-foreground">Loading…</p>
          ) : workflows === null ? (
            <p className="px-3 pb-3 pt-1 text-[12px] text-warning">
              Saved workflows could not be read from this browser. The console says why.
            </p>
          ) : workflows.length === 0 ? (
            <p className="px-3 pb-3 pt-1 text-[12px] text-muted-foreground">
              No saved workflows yet. A workflow is saved once it has a node.
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto pb-1">
              {workflows.map((workflow) => {
                const isCurrent = workflow.id === workflowId;
                const detail = `${workflow.nodeCount} ${workflow.nodeCount === 1 ? 'node' : 'nodes'} · ${relativeTime(workflow.updatedAt)}`;

                if (renaming?.id === workflow.id) {
                  return (
                    <li key={workflow.id} className="px-3 py-1.5">
                      <input
                        autoFocus
                        value={renaming.name}
                        onChange={(e) => setRenaming({ id: workflow.id, name: e.target.value })}
                        onFocus={(e) => e.target.select()}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename();
                          if (e.key === 'Escape') {
                            // Cancels the rename, not the whole menu
                            e.stopPropagation();
                            e.nativeEvent.stopImmediatePropagation();
                            setRenaming(null);
                          }
                        }}
                        aria-label={`New name for ${workflow.name}`}
                        className="field h-7 w-full text-[13px]"
                      />
                    </li>
                  );
                }

                if (deletingId === workflow.id) {
                  return (
                    <li key={workflow.id} className="flex items-center gap-2 px-3 py-1.5">
                      <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
                        Delete “{workflow.name}”?
                      </span>
                      <button
                        type="button"
                        autoFocus
                        onClick={() => handleDelete(workflow.id)}
                        className="inline-flex h-6 items-center rounded bg-destructive/15 px-2 text-[12px] font-medium text-destructive transition-colors hover:bg-destructive/25"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingId(null)}
                        className="inline-flex h-6 items-center rounded px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
                      >
                        Cancel
                      </button>
                    </li>
                  );
                }

                return (
                  <li key={workflow.id} className="group flex items-center gap-1 pr-2 transition-colors hover:bg-accent">
                    <button
                      type="button"
                      onClick={() => handleOpen(workflow.id)}
                      aria-current={isCurrent ? 'true' : undefined}
                      className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-3 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/60"
                    >
                      <Check
                        className={`size-3.5 shrink-0 text-primary ${isCurrent ? '' : 'invisible'}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-foreground">{workflow.name || 'Untitled'}</span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">{detail}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDeletingId(null); setRenaming({ id: workflow.id, name: workflow.name }); }}
                      aria-label={`Rename ${workflow.name}`}
                      title="Rename"
                      className={`${iconButton} opacity-0 focus-visible:opacity-100 group-hover:opacity-100`}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRenaming(null); setDeletingId(workflow.id); }}
                      aria-label={`Delete ${workflow.name}`}
                      title="Delete"
                      className={`${iconButton} opacity-0 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100`}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
