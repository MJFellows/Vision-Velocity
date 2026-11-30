/**
 * PATCH /api/admin/suppliers/:id/notes/:noteId — correct the text of a conversation note.
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseForRequest } from '@/lib/supabase';
import { NotFoundError, ValidationError, handleApiError } from '@/utils/errors';
import { buildCorsHeaders } from '@/utils/cors';
import { getClientIp } from '@/utils/rateLimit';
import { logAdminAction, diffChanges } from '@/lib/audit';
import { NOTE_COLUMNS, noteSchema } from '@/lib/supplier-notes';

interface RouteParams {
  params: Promise<{ id: string; noteId: string }>;
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const cors = buildCorsHeaders(request.headers.get('origin'));
  const adminEmail = request.headers.get('x-user-email') ?? 'unknown';
  const adminUserId = request.headers.get('x-user-id');
  try {
    const { id, noteId } = await params;
    if (!z.string().uuid().safeParse(id).success || !z.string().uuid().safeParse(noteId).success) {
      throw new ValidationError('Invalid id');
    }
    const body = await request.json().catch(() => null);
    const parsed = noteSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid note');

    const supabase = getSupabaseForRequest(request);
    const { data: before, error: beforeError } = await supabase
      .from('supplier_notes')
      .select(NOTE_COLUMNS)
      .eq('id', noteId)
      .eq('supplier_id', id)
      .maybeSingle();
    if (beforeError) throw beforeError;
    if (!before) throw new NotFoundError('Note not found');

    const { data, error } = await supabase
      .from('supplier_notes')
      .update({ note: parsed.data.note, updated_at: new Date().toISOString() })
      .eq('id', noteId)
      .eq('supplier_id', id)
      .select(NOTE_COLUMNS)
      .single();
    if (error) throw error;

    await logAdminAction({
      adminUserId,
      userEmail: adminEmail,
      action: 'updated_supplier_note',
      description: 'Corrected a conversation note',
      entityType: 'supplier_notes',
      entityId: noteId,
      changes: diffChanges(before, data),
      requestParams: { note: parsed.data.note },
      recordIds: [noteId, id],
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });
    return NextResponse.json({ data }, { headers: cors });
  } catch (error) {
    const res = handleApiError(error);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v as string);
    return res;
  }
}
