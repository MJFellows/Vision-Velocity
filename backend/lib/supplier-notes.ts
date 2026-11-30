/** Shared definitions for conversation notes recorded against a supplier store. */

import { z } from 'zod';

export const NOTE_COLUMNS = 'id, supplier_id, note, created_by_email, created_at, updated_at';

export const noteSchema = z.object({
  note: z.string().trim().min(1, 'Write a note').max(4000, 'Keep notes under 4,000 characters'),
});
