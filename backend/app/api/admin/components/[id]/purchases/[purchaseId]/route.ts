/**
 * PATCH /api/admin/components/:id/purchases/:purchaseId — correct a recorded price paid.
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseForRequest } from '@/lib/supabase';
import { NotFoundError, ValidationError, handleApiError } from '@/utils/errors';
import { buildCorsHeaders } from '@/utils/cors';
import { getClientIp } from '@/utils/rateLimit';
import { logAdminAction, diffChanges } from '@/lib/audit';
import { PURCHASE_COLUMNS, purchaseSchema } from '@/lib/components';

interface RouteParams {
  params: Promise<{ id: string; purchaseId: string }>;
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const cors = buildCorsHeaders(request.headers.get('origin'));
  const adminEmail = request.headers.get('x-user-email') ?? 'unknown';
  const adminUserId = request.headers.get('x-user-id');
  try {
    const { id, purchaseId } = await params;
    if (!z.string().uuid().safeParse(id).success || !z.string().uuid().safeParse(purchaseId).success) {
      throw new ValidationError('Invalid id');
    }
    const body = await request.json().catch(() => null);
    const parsed = purchaseSchema.partial().safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        'Invalid price paid',
        Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message]))
      );
    }
    if (Object.keys(parsed.data).length === 0) throw new ValidationError('No changes to save');

    const supabase = getSupabaseForRequest(request);
    const { data: before, error: beforeError } = await supabase
      .from('component_purchases')
      .select(PURCHASE_COLUMNS)
      .eq('id', purchaseId)
      .eq('component_id', id)
      .maybeSingle();
    if (beforeError) throw beforeError;
    if (!before) throw new NotFoundError('Price paid record not found');

    const { data, error } = await supabase
      .from('component_purchases')
      .update(parsed.data)
      .eq('id', purchaseId)
      .eq('component_id', id)
      .select(PURCHASE_COLUMNS)
      .single();
    if (error) {
      if (error.code === '23503') throw new ValidationError('That supplier was not found');
      throw error;
    }

    await logAdminAction({
      adminUserId,
      userEmail: adminEmail,
      action: 'updated_component_purchase',
      description: `Corrected a price paid for a component: $${data.price_paid_aud.toFixed(2)} on ${data.purchased_on}`,
      entityType: 'component_purchases',
      entityId: purchaseId,
      changes: diffChanges(before, data),
      requestParams: parsed.data,
      recordIds: [purchaseId, id],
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
