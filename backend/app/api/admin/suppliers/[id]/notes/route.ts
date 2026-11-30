/**
 * GET  /api/admin/suppliers/:id/notes — conversation notes for a store, newest first.
 * POST /api/admin/suppliers/:id/notes — add a note (recorded with the admin's email).
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseForRequest } from '@/lib/supabase';
import { NotFoundError, ValidationError, handleApiError } from '@/utils/errors';
import { buildCorsHeaders } from '@/utils/cors';
import { getClientIp } from '@/utils/rateLimit';
import { logAdminAction } from '@/lib/audit';
import { NOTE_COLUMNS, noteSchema } from '@/lib/supplier-notes';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, { params }: RouteParams) {
  const cors = buildCorsHeaders(request.headers.get('origin'));
  try {
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) throw new ValidationError('Invalid supplier id');
    const { data, error } = await getSupabaseForRequest(request)
      .from('supplier_notes')
      .select(NOTE_COLUMNS)
      .eq('supplier_id', id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] }, { headers: cors });
  } catch (error) {
    const res = handleApiError(error);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v as string);
    return res;
  }
}

export async function POST(request: Request, { params }: RouteParams) {
  const cors = buildCorsHeaders(request.headers.get('origin'));
  const adminEmail = request.headers.get('x-user-email') ?? 'unknown';
  const adminUserId = request.headers.get('x-user-id');
  try {
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success) throw new ValidationError('Invalid supplier id');
    const body = await request.json().catch(() => null);
    const parsed = noteSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid note');

    const supabase = getSupabaseForRequest(request);
    const { data: supplier, error: supplierError } = await supabase
      .from('suppliers')
      .select('id, store_name')
      .eq('id', id)
      .eq('is_deleted', false)
      .maybeSingle();
    if (supplierError) throw supplierError;
    if (!supplier) throw new NotFoundError('Supplier not found');

    const { data, error } = await supabase
      .from('supplier_notes')
      .insert({ supplier_id: id, note: parsed.data.note, created_by_email: adminEmail })
      .select(NOTE_COLUMNS)
      .single();
    if (error) throw error;

    await logAdminAction({
      adminUserId,
      userEmail: adminEmail,
      action: 'added_supplier_note',
      description: `Added a conversation note for ${supplier.store_name}`,
      entityType: 'supplier_notes',
      entityId: data.id,
      changes: { before: null, after: { supplier_id: id, note: parsed.data.note } },
      requestParams: { supplier_id: id },
      recordIds: [data.id, id],
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });
    return NextResponse.json({ data }, { status: 201, headers: cors });
  } catch (error) {
    const res = handleApiError(error);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v as string);
    return res;
  }
}
