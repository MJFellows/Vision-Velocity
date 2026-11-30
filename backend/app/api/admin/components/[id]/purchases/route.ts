/**
 * GET  /api/admin/components/:id/purchases — every recorded price paid, newest first.
 * POST /api/admin/components/:id/purchases — record a price paid (supplier, amount, date).
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseForRequest } from '@/lib/supabase';
import { NotFoundError, ValidationError, handleApiError } from '@/utils/errors';
import { buildCorsHeaders } from '@/utils/cors';
import { getClientIp } from '@/utils/rateLimit';
import { logAdminAction } from '@/lib/audit';
import { PURCHASE_COLUMNS, purchaseSchema } from '@/lib/components';

interface RouteParams {
  params: Promise<{ id: string }>;
}

function parseId(id: string): string {
  if (!z.string().uuid().safeParse(id).success) throw new ValidationError('Invalid component id');
  return id;
}

export async function GET(request: Request, { params }: RouteParams) {
  const cors = buildCorsHeaders(request.headers.get('origin'));
  try {
    const id = parseId((await params).id);
    const { data, error } = await getSupabaseForRequest(request)
      .from('component_purchases')
      .select(PURCHASE_COLUMNS)
      .eq('component_id', id)
      .order('purchased_on', { ascending: false })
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
    const id = parseId((await params).id);
    const body = await request.json().catch(() => null);
    const parsed = purchaseSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        'Invalid price paid',
        Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message]))
      );
    }

    const supabase = getSupabaseForRequest(request);
    const { data: component, error: componentError } = await supabase
      .from('components')
      .select('id, name')
      .eq('id', id)
      .eq('is_deleted', false)
      .maybeSingle();
    if (componentError) throw componentError;
    if (!component) throw new NotFoundError('Component not found');

    const { data, error } = await supabase
      .from('component_purchases')
      .insert({ component_id: id, ...parsed.data })
      .select(PURCHASE_COLUMNS)
      .single();
    if (error) {
      if (error.code === '23503') throw new ValidationError('That supplier was not found');
      throw error;
    }

    await logAdminAction({
      adminUserId,
      userEmail: adminEmail,
      action: 'added_component_purchase',
      description: `Recorded price paid for ${component.name}: $${parsed.data.price_paid_aud.toFixed(2)} on ${parsed.data.purchased_on}`,
      entityType: 'component_purchases',
      entityId: data.id,
      changes: { before: null, after: parsed.data },
      requestParams: parsed.data,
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
