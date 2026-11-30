'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ApiRequestError } from '@/lib/api';
import {
  addSupplierNote,
  listSupplierNotes,
  updateSupplier,
  updateSupplierNote,
  type UpdateSupplierInput,
} from '@/lib/adminApi';
import type { Supplier, SupplierNote, SupplierPermission } from '@/lib/types';

export const PERMISSION_LABELS: Record<SupplierPermission, string> = {
  unknown: 'Not yet known',
  yes: 'Yes',
  no: 'No',
};

const PERMISSION_OPTIONS = (['unknown', 'yes', 'no'] as const).map((value) => ({ value, label: PERMISSION_LABELS[value] }));

function errorText(err: unknown): string {
  if (err instanceof ApiRequestError) return err.message;
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Event permissions and the main contact's position for one store. */
export function SupplierPermissionsCard({ supplier, onSaved }: { supplier: Supplier; onSaved: (s: Supplier) => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({ sausage: 'unknown', events: 'unknown', position: '' });

  const start = () => {
    setError(null);
    setDraft({
      sausage: supplier.sausage_sizzle_permission,
      events: supplier.event_permission,
      position: supplier.main_contact_position ?? '',
    });
    setEditing(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload: UpdateSupplierInput = {
      sausage_sizzle_permission: draft.sausage as SupplierPermission,
      event_permission: draft.events as SupplierPermission,
      main_contact_position: draft.position.trim() || null,
    };
    try {
      const { data } = await updateSupplier(supplier.id, payload);
      onSaved(data);
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Permissions and contact</CardTitle>
      </CardHeader>
      {editing ? (
        <form onSubmit={save} className="space-y-4">
          <Select label="Sausage sizzles permitted" value={draft.sausage} onChange={(e) => setDraft({ ...draft, sausage: e.target.value })} options={PERMISSION_OPTIONS} />
          <Select label="Other events permitted" value={draft.events} onChange={(e) => setDraft({ ...draft, events: e.target.value })} options={PERMISSION_OPTIONS} />
          <Input label="Main contact position" value={draft.position} onChange={(e) => setDraft({ ...draft, position: e.target.value })} placeholder="e.g. Store manager" maxLength={150} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" isLoading={busy}>
              Save
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-charcoal/70">Sausage sizzles permitted</dt>
              <dd>{PERMISSION_LABELS[supplier.sausage_sizzle_permission]}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-charcoal/70">Other events permitted</dt>
              <dd>{PERMISSION_LABELS[supplier.event_permission]}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-charcoal/70">Main contact position</dt>
              <dd>{supplier.main_contact_position || '—'}</dd>
            </div>
          </dl>
          <div className="mt-4">
            <Button variant="outline" onClick={start}>
              Edit
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

/** Dated conversation notes for one store. Notes can be added and corrected. */
export function SupplierNotesCard({ supplierId }: { supplierId: string }) {
  const [notes, setNotes] = useState<SupplierNote[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const load = async () => {
    try {
      setNotes((await listSupplierNotes(supplierId)).data);
    } catch (err) {
      setNotes([]);
      setError(errorText(err));
    }
  };

  useEffect(() => {
    load();
    // Reload when the store changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplierId]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await addSupplierNote(supplierId, text.trim());
      setText('');
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (noteId: string) => {
    setBusy(true);
    setError(null);
    try {
      await updateSupplierNote(supplierId, noteId, editText.trim());
      setEditingId(null);
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Conversation notes</CardTitle>
      </CardHeader>
      {notes === null && <p className="text-sm text-charcoal/70">Loading…</p>}
      {notes?.length === 0 && <p className="mb-4 text-sm text-charcoal/70">No notes yet.</p>}
      {notes && notes.length > 0 && (
        <ul className="mb-4 divide-y divide-grey">
          {notes.map((n) => (
            <li key={n.id} className="py-3 text-sm">
              {editingId === n.id ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    aria-label="Edit note"
                    className="w-full rounded-card border border-grey px-3 py-2 text-sm text-charcoal focus-ring"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button onClick={() => saveEdit(n.id)} isLoading={busy} disabled={!editText.trim()}>
                      Save
                    </Button>
                    <Button variant="outline" onClick={() => setEditingId(null)} disabled={busy}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="whitespace-pre-wrap text-charcoal">{n.note}</p>
                  <div className="mt-1 flex items-center justify-between gap-3 text-xs text-charcoal/70">
                    <span>
                      {fmtDateTime(n.created_at)}
                      {n.created_by_email ? ` · ${n.created_by_email}` : ''}
                      {n.updated_at !== n.created_at ? ' · corrected' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setEditText(n.note);
                        setEditingId(n.id);
                      }}
                      className="underline"
                    >
                      Edit
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="space-y-2">
        <textarea
          rows={3}
          aria-label="New note"
          placeholder="Record what was discussed, who you spoke to, and any follow-up"
          className="w-full rounded-card border border-grey px-3 py-2 text-sm text-charcoal focus-ring"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" isLoading={busy} disabled={!text.trim()}>
          Add note
        </Button>
      </form>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </Card>
  );
}
