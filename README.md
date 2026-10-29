# ActDrive — Professional Driver Booking PWA (Supabase Edition)

ActDrive is a mobile-first Progressive Web Application (PWA) where car owners can book professional drivers for their personal vehicles, and approved drivers can accept and manage bookings in real time.

---

## 🚀 Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, React Router v7, Lucide Icons, React Hot Toast
- **State & Forms**: Zustand, React Hook Form, Zod
- **Backend & Cloud (Supabase PostgreSQL)**:
  - **Supabase Authentication**: Phone OTP & Email Authentication with instant session persistence
  - **Supabase Database (PostgreSQL)**: Fully normalized relational tables (`bookings`, `bookings_private`, `users`, `drivers`, `config`, `audit_logs`)
  - **Supabase Realtime**: WebSocket `postgres_changes` subscriptions for real-time ride broadcasts and instant status updates
  - **Supabase Storage**: S3-compatible private document storage for driver licences, identity proofs, and avatars (`documents` bucket)
  - **Row Level Security (RLS)**: PostgreSQL policy enforcement for role-based security
- **PWA**: Installable web application, offline precaching via Workbox, custom app icon & manifest

---

## 🔑 Demo & Test Logins

ActDrive supports instant 1-click test logins as well as Supabase Phone OTP:

| Role | Test Account | Description |
| :--- | :--- | :--- |
| **Owner** | Demo Owner | Books rides, views driver status, rates driver |
| **Driver** | Demo Driver | Onboards, goes online, accepts rides, starts/completes trips |
| **Admin** | Demo Admin | Approves/rejects drivers, manages system pricing & fees |

---

## 🛠️ Step-by-Step Supabase Project Setup

### 1. Create a Supabase Project
1. Go to [Supabase](https://supabase.com/) and sign in to your dashboard.
2. Click **New project**, enter your project name (e.g. `ActDrive`), set a database password, and select your region.
3. Click **Create new project**.

### 2. Apply Database Schema and RLS Policies
1. In the Supabase Dashboard, navigate to **SQL Editor**.
2. Open the file `supabase/schema.sql` from this repository.
3. Paste the entire content into the SQL Editor and click **Run**.
4. This will create:
   - Tables: `public.users`, `public.drivers`, `public.bookings`, `public.bookings_private`, `public.config`, `public.audit_logs`
   - Realtime Publication: Enables real-time listening on `bookings`, `drivers`, `users`, `config`
   - Row Level Security (RLS) policies for all tables
   - Storage bucket: `documents` with public read policies

### 3. Configure Storage Bucket
The `supabase/schema.sql` automatically creates the `documents` bucket. To confirm:
1. In the Supabase Dashboard, go to **Storage**.
2. Ensure the `documents` bucket is present and public access is configured for avatars and documents.

---

## ⚙️ Environment Variables Configuration

Create a file named `.env.local` in the project root:

```env
# Supabase (PostgreSQL) Configuration
VITE_SUPABASE_URL="https://your-project.supabase.co"
VITE_SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
```

---

## 💻 Running the App Locally

### Start Development Server
```bash
npm install
npm run dev -- --host 0.0.0.0
```
- Open on your computer: `http://localhost:5173`
- Open on your mobile device: `http://<YOUR_LOCAL_IP>:5173` (ensure computer and phone are on the same Wi-Fi)

### Build for Production
```bash
npm run build
```

---

## 🔒 Row Level Security (RLS) Policies

All tables in the database have Row Level Security enabled:
- **`public.users`**: Authenticated users can read and update their profiles.
- **`public.drivers`**: Drivers can manage their registration. Admins have review access.
- **`public.bookings`**: Live bookings feed broadcasts to all authenticated users; assigned drivers and owners can view details.
- **`public.bookings_private`**: Sensitive rider phone and landmark details are protected.
- **`public.config`**: System rates, fees, and taxes readable by all, editable by administrators.
- **`public.audit_logs`**: Immutable audit logs for compliance tracking.
