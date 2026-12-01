-- =============================================================================
-- Migration 015: Durable Shared-Trip Passcode Rate Limiting
-- Stores failed passcode verification attempts across Edge Function isolates
-- and exposes an atomic RPC for checking, incrementing, and clearing limits.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.shared_trip_rate_limits (
  rate_key text PRIMARY KEY,
  failed_count integer NOT NULL DEFAULT 0,
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shared_trip_rate_limits_reset_at
  ON public.shared_trip_rate_limits (reset_at);

ALTER TABLE public.shared_trip_rate_limits ENABLE ROW LEVEL SECURITY;

-- Rate-limit ledger is strictly server/service-role managed; never directly readable/writable by clients.
REVOKE ALL ON TABLE public.shared_trip_rate_limits FROM anon, authenticated;

DROP FUNCTION IF EXISTS public.check_and_record_trip_auth_attempt(text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.check_and_record_trip_auth_attempt(
  p_rate_key text,
  p_mode text DEFAULT 'check',
  p_max_attempts integer DEFAULT 5,
  p_window_seconds integer DEFAULT 600
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_row public.shared_trip_rate_limits%ROWTYPE;
  v_retry_after integer := 0;
BEGIN
  IF p_rate_key IS NULL OR btrim(p_rate_key) = '' THEN
    RETURN jsonb_build_object('limited', false, 'retryAfterSec', 0, 'failedCount', 0);
  END IF;

  IF p_mode = 'reset' THEN
    DELETE FROM public.shared_trip_rate_limits WHERE rate_key = p_rate_key;
    RETURN jsonb_build_object('limited', false, 'retryAfterSec', 0, 'failedCount', 0);
  END IF;

  IF p_mode = 'fail' THEN
    INSERT INTO public.shared_trip_rate_limits (rate_key, failed_count, reset_at, updated_at)
    VALUES (
      p_rate_key,
      1,
      v_now + make_interval(secs => GREATEST(1, p_window_seconds)),
      v_now
    )
    ON CONFLICT (rate_key) DO UPDATE SET
      failed_count = CASE
        WHEN shared_trip_rate_limits.reset_at <= v_now THEN 1
        ELSE shared_trip_rate_limits.failed_count + 1
      END,
      reset_at = CASE
        WHEN shared_trip_rate_limits.reset_at <= v_now THEN v_now + make_interval(secs => GREATEST(1, p_window_seconds))
        ELSE shared_trip_rate_limits.reset_at
      END,
      updated_at = v_now
    RETURNING * INTO v_row;

    v_retry_after := GREATEST(0, ceil(extract(epoch FROM (v_row.reset_at - v_now)))::integer);
    RETURN jsonb_build_object(
      'limited', (v_row.failed_count >= GREATEST(1, p_max_attempts)),
      'retryAfterSec', CASE WHEN v_row.failed_count >= GREATEST(1, p_max_attempts) THEN GREATEST(1, v_retry_after) ELSE 0 END,
      'failedCount', v_row.failed_count
    );
  END IF;

  -- Default: 'check'
  SELECT * INTO v_row
  FROM public.shared_trip_rate_limits
  WHERE rate_key = p_rate_key;

  IF NOT FOUND OR v_row.reset_at <= v_now THEN
    IF FOUND AND v_row.reset_at <= v_now THEN
      DELETE FROM public.shared_trip_rate_limits WHERE rate_key = p_rate_key;
    END IF;
    RETURN jsonb_build_object('limited', false, 'retryAfterSec', 0, 'failedCount', 0);
  END IF;

  IF v_row.failed_count >= GREATEST(1, p_max_attempts) THEN
    v_retry_after := GREATEST(1, ceil(extract(epoch FROM (v_row.reset_at - v_now)))::integer);
    RETURN jsonb_build_object('limited', true, 'retryAfterSec', v_retry_after, 'failedCount', v_row.failed_count);
  END IF;

  RETURN jsonb_build_object('limited', false, 'retryAfterSec', 0, 'failedCount', v_row.failed_count);
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_record_trip_auth_attempt(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_record_trip_auth_attempt(text, text, integer, integer) TO service_role;
