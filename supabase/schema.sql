-- ==============================================================================
-- DriverGo PostgreSQL Schema for Supabase
-- Run this script in the Supabase SQL Editor (Dashboard -> SQL Editor -> New Query)
-- ==============================================================================

-- 1. Sequence for human-readable sequential booking IDs (starts at 1001)
CREATE SEQUENCE IF NOT EXISTS booking_id_seq START 1001;

-- 2. Bookings Table (Core ride bookings)
CREATE TABLE IF NOT EXISTS public.bookings (
  id TEXT PRIMARY KEY DEFAULT nextval('booking_id_seq')::TEXT,
  owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  driver_id TEXT,
  driver_name TEXT,
  driver_phone TEXT,
  city TEXT NOT NULL,
  state TEXT,
  
  -- Trip details
  trip_type TEXT NOT NULL, -- 'local' | 'long' | 'one_way' | 'round_trip'
  sub_trip_mode TEXT DEFAULT 'one_way', -- 'one_way' | 'round_trip'
  duration_days INTEGER DEFAULT 1,
  duration_hours NUMERIC DEFAULT 2,
  
  pickup JSONB NOT NULL,
  drop_location JSONB,
  start_datetime TEXT NOT NULL,
  end_datetime TEXT,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  
  -- Vehicle
  car JSONB NOT NULL,
  pickup_area TEXT NOT NULL,
  dropoff_area TEXT NOT NULL,
  car_type TEXT NOT NULL,
  transmission TEXT NOT NULL,
  
  -- Rate and Fare structure
  board_type TEXT, -- 'own' | 't_board'
  days INTEGER DEFAULT 1,
  rate_per_day NUMERIC,
  total_pay NUMERIC,
  price NUMERIC NOT NULL,
  driver_pay NUMERIC NOT NULL,
  fare_summary JSONB,
  
  -- Obligations & Disclaimers
  meals_acknowledged BOOLEAN DEFAULT FALSE,
  return_transport_acknowledged BOOLEAN DEFAULT FALSE,
  shelter_note_shown BOOLEAN DEFAULT FALSE,
  overtime_rule_applied TEXT,
  
  -- Status & Lifecycle
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'booked' | 'started' | 'completed' | 'cancelled'
  extensions JSONB DEFAULT '[]'::JSONB,
  is_extended BOOLEAN DEFAULT FALSE,
  rating NUMERIC,
  
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Bookings Private Table (Sensitive address & contact info)
CREATE TABLE IF NOT EXISTS public.bookings_private (
  booking_id TEXT PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  pickup_address TEXT NOT NULL,
  dropoff_address TEXT NOT NULL,
  owner_phone TEXT NOT NULL,
  landmark TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Users Table (Owners, Drivers, Admins)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'owner', -- 'owner' | 'driver' | 'admin'
  roles TEXT[] DEFAULT ARRAY['owner']::TEXT[],
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  saved_cars JSONB DEFAULT '[]'::JSONB,
  business_details JSONB,
  settings JSONB DEFAULT '{}'::JSONB,
  dpdp_consent_given BOOLEAN DEFAULT TRUE,
  dpdp_consent_timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  last_login_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. Drivers Table (Driver profiles, verification, status)
CREATE TABLE IF NOT EXISTS public.drivers (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  status TEXT DEFAULT 'approved', -- 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected'
  approved BOOLEAN DEFAULT TRUE,
  online BOOLEAN DEFAULT TRUE,
  rating NUMERIC DEFAULT 5.0,
  total_rides INTEGER DEFAULT 0,
  licence_number TEXT,
  licence_photo_url TEXT,
  id_photo_url TEXT,
  personal JSONB,
  identity JSONB,
  licence JSONB,
  has_vehicle BOOLEAN DEFAULT FALSE,
  vehicle JSONB,
  payout JSONB,
  documents JSONB DEFAULT '{}'::JSONB,
  dpdp_consent_given BOOLEAN DEFAULT TRUE,
  dpdp_consent_timestamp TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6. Config Table (Rate card, platform fee settings)
CREATE TABLE IF NOT EXISTS public.config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_by TEXT,
  updated_by_name TEXT
);

-- Default Rate Card Configuration
INSERT INTO public.config (key, value)
VALUES (
  'rates',
  '{
    "local": { "own": 1300, "t": 1000 },
    "long": { "own": 1500, "t": 1200 },
    "currency": "₹",
    "dayHours": 12,
    "overtimeRatePerHour": null,
    "overtimeAfterHours": 12
  }'::JSONB
)
ON CONFLICT (key) DO NOTHING;

-- Default Fee Settings Configuration
INSERT INTO public.config (key, value)
VALUES (
  'fees',
  '{
    "gstRate": 18,
    "gstEnabled": false,
    "nightAllowancePerNight": 300,
    "longTripFoodStayPerDay": 500,
    "fees": [
      { "id": "app_fee", "label": "ActDrive Fee", "type": "fixed", "value": 49, "enabled": true, "appliesTo": "all" },
      { "id": "secure_fee", "label": "Secure Fee", "type": "fixed", "value": 29, "enabled": true, "appliesTo": "all" },
      { "id": "conv_fee", "label": "Convenience Fee", "type": "fixed", "value": 19, "enabled": true, "appliesTo": "all" }
    ]
  }'::JSONB
)
ON CONFLICT (key) DO NOTHING;

-- 7. Audit Logs Table (Admin activity log)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,

  admin_uid TEXT NOT NULL,
  admin_name_or_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_uid TEXT,
  details JSONB,
  timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 8. Enable PostgreSQL Realtime Publications
-- This ensures instant live broadcasts across all clients
ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
ALTER PUBLICATION supabase_realtime ADD TABLE public.drivers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
ALTER PUBLICATION supabase_realtime ADD TABLE public.config;

-- 9. Row Level Security (RLS) Policies
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read on bookings" ON public.bookings FOR SELECT USING (true);
CREATE POLICY "Allow public insert on bookings" ON public.bookings FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update on bookings" ON public.bookings FOR UPDATE USING (true);
CREATE POLICY "Allow public delete on bookings" ON public.bookings FOR DELETE USING (true);

CREATE POLICY "Allow public all on bookings_private" ON public.bookings_private FOR ALL USING (true);
CREATE POLICY "Allow public all on users" ON public.users FOR ALL USING (true);
CREATE POLICY "Allow public all on drivers" ON public.drivers FOR ALL USING (true);
CREATE POLICY "Allow public all on config" ON public.config FOR ALL USING (true);
CREATE POLICY "Allow public all on audit_logs" ON public.audit_logs FOR ALL USING (true);

-- 10. Supabase Storage Setup (Buckets & Policies for documents and avatars)
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Allow public read on storage documents" ON storage.objects
  FOR SELECT USING (bucket_id = 'documents');

CREATE POLICY "Allow public insert on storage documents" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'documents');

CREATE POLICY "Allow public update on storage documents" ON storage.objects
  FOR UPDATE USING (bucket_id = 'documents');

CREATE POLICY "Allow public delete on storage documents" ON storage.objects
  FOR DELETE USING (bucket_id = 'documents');

-- 11. Insert Demo Users & Profiles
INSERT INTO public.users (id, name, phone, email, role, roles, city, state)
VALUES 
  ('demo-owner-uid', 'Alex Sharma', '+919876543210', 'owner@drivergo.com', 'owner', ARRAY['owner'], 'Coimbatore', 'Tamil Nadu'),
  ('demo-driver-uid', 'Rajesh Verma', '+919876543211', 'driver@drivergo.com', 'driver', ARRAY['driver'], 'Coimbatore', 'Tamil Nadu'),
  ('demo-admin-uid', 'Sarah Kapoor', '+919876543212', 'admin@drivergo.com', 'admin', ARRAY['admin', 'owner'], 'Coimbatore', 'Tamil Nadu')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  city = EXCLUDED.city;

INSERT INTO public.drivers (id, user_id, status, approved, online, rating, total_rides, licence_number)
VALUES 
  ('demo-driver-uid', 'demo-driver-uid', 'approved', true, true, 5.0, 0, 'TN3820220012345')
ON CONFLICT (id) DO NOTHING;
