-- Support 'airport' trip type in SQL fare engine (uses Local prorated hourly rate)
CREATE OR REPLACE FUNCTION public.compute_booking_fare(
  p_trip_type TEXT,
  p_board_type TEXT,
  p_start_datetime TIMESTAMPTZ,
  p_end_datetime TIMESTAMPTZ,
  p_duration_hours NUMERIC DEFAULT 1,
  p_duration_days NUMERIC DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_cfg RECORD;
  v_day_rate INTEGER;
  v_driver_base INTEGER := 0;
  v_night_allowance INTEGER := 0;
  v_is_night_pickup BOOLEAN := FALSE;
  v_billed_days INTEGER := 1;
  v_driver_fare INTEGER := 0;
  v_total_payable INTEGER := 0;
  v_pickup_time TEXT;
  v_pickup_hour INTEGER;
  v_pickup_minute INTEGER;
  v_effective_start TIMESTAMPTZ;
  v_diff_seconds NUMERIC;
  v_formula TEXT := '';
  v_hours NUMERIC;
  v_is_t_board BOOLEAN := (p_board_type = 't_board');
  v_end TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_cfg FROM public.fare_config WHERE id = 'default';
  IF NOT FOUND THEN
    v_cfg := ROW('default', 1300, 1000, 1500, 1200, 500, '21:00', '06:00', 'Asia/Kolkata', 39, 19, 9, now(), NULL)::public.fare_config;
  END IF;

  v_end := COALESCE(p_end_datetime, p_start_datetime);

  -- 1. Pickup Time in Asia/Kolkata
  v_pickup_time := to_char(p_start_datetime AT TIME ZONE v_cfg.timezone, 'HH24:MI');
  v_pickup_hour := split_part(v_pickup_time, ':', 1)::INTEGER;
  v_pickup_minute := split_part(v_pickup_time, ':', 2)::INTEGER;

  -- Night window: >= 21:00 OR < 06:00
  IF (v_pickup_hour >= 21) OR (v_pickup_hour < 6) THEN
    v_is_night_pickup := TRUE;
    v_night_allowance := v_cfg.night_charge;
  END IF;

  -- 2. Base Calculation
  IF p_trip_type IN ('one_way', 'airport') THEN
    -- Local One-Way & Airport Transfer hourly: round(hours * day_rate / 12)
    v_day_rate := CASE WHEN v_is_t_board THEN v_cfg.local_t_day ELSE v_cfg.local_own_day END;
    v_hours := GREATEST(1, LEAST(12, COALESCE(p_duration_hours, CASE WHEN p_trip_type = 'airport' THEN 3 ELSE 1 END)));
    v_driver_base := round((v_hours * v_day_rate)::NUMERIC / 12.0);
    v_formula := CASE
      WHEN p_trip_type = 'airport' THEN 'Airport Transfer: ' || v_hours || 'h * ₹' || v_day_rate || ' / 12 = ₹' || v_driver_base
      ELSE 'Local 1-way: round(' || v_hours || 'h * ₹' || v_day_rate || ' / 12) = ₹' || v_driver_base
    END;
  ELSIF p_trip_type = 'local' THEN
    -- Local Day Duty (12h standard duty)
    v_day_rate := CASE WHEN v_is_t_board THEN v_cfg.local_t_day ELSE v_cfg.local_own_day END;
    v_billed_days := GREATEST(1, round(COALESCE(p_duration_days, 1)));
    v_driver_base := v_day_rate * v_billed_days;
    v_formula := 'Local duty: ' || v_billed_days || ' day(s) × ₹' || v_day_rate || ' = ₹' || v_driver_base;
  ELSE
    -- Outstation / Long Trip
    v_day_rate := CASE WHEN v_is_t_board THEN v_cfg.long_t_day ELSE v_cfg.long_own_day END;
    IF v_pickup_hour >= 18 AND (date_trunc('day', v_end AT TIME ZONE v_cfg.timezone) > date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone)) THEN
      v_is_night_pickup := FALSE;
      v_night_allowance := 0;
      v_billed_days := GREATEST(2, (date_trunc('day', v_end AT TIME ZONE v_cfg.timezone)::date - date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone)::date + 1));
    ELSIF NOT v_is_night_pickup THEN
      v_diff_seconds := GREATEST(0, EXTRACT(EPOCH FROM (v_end - p_start_datetime)));
      v_billed_days := GREATEST(1, ceil(v_diff_seconds / 86400.0)::INTEGER);
    ELSE
      IF v_pickup_hour >= 21 THEN
        v_effective_start := (date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone) + INTERVAL '1 day 6 hours') AT TIME ZONE v_cfg.timezone;
      ELSE
        v_effective_start := (date_trunc('day', p_start_datetime AT TIME ZONE v_cfg.timezone) + INTERVAL '6 hours') AT TIME ZONE v_cfg.timezone;
      END IF;
      v_diff_seconds := GREATEST(0, EXTRACT(EPOCH FROM (v_end - v_effective_start)));
      v_billed_days := GREATEST(1, ceil(v_diff_seconds / 86400.0)::INTEGER);
    END IF;
    v_driver_base := v_day_rate * v_billed_days;
    v_formula := 'Outstation: ' || v_billed_days || ' day(s) × ₹' || v_day_rate || ' = ₹' || v_driver_base;
  END IF;

  v_driver_fare := v_driver_base + v_night_allowance;
  v_total_payable := v_driver_fare + (v_cfg.app_fee + v_cfg.secure_fee + v_cfg.convenience_fee);

  RETURN jsonb_build_object(
    'driverBase', v_driver_base,
    'nightAllowance', v_night_allowance,
    'isNightPickup', v_is_night_pickup,
    'billedDays', v_billed_days,
    'driverFare', v_driver_fare,
    'driverPay', v_driver_fare,
    'applicationFee', v_cfg.app_fee,
    'secureFee', v_cfg.secure_fee,
    'convenienceFee', v_cfg.convenience_fee,
    'totalPayable', v_total_payable,
    'price', v_total_payable,
    'formula', v_formula,
    'driverAllowance', v_night_allowance,
    'baseFare', v_driver_base
  );
END;
$$;
