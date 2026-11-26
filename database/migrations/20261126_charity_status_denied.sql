-- Adds the "denied" status for charity applications that are not approved.
-- Run once in the Supabase SQL editor. Safe to re-run (if not exists).
--
-- Status meanings:
--   trial    = awaiting approval (new public signups)
--   active   = approved
--   inactive = switched off (blocks charity portal sign-in)
--   denied   = application not approved (blocks charity portal sign-in)

alter type public.charity_subscription_status add value if not exists 'denied';
