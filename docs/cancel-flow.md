# ActDrive: Urgent Bookings & Cancellation Flow

## 1. Overview
This document describes the end-to-end lifecycle of urgent bookings, driver cancellation requests, owner approval/rejection, high-priority re-opening, and escalation to admin.

---

## 2. Booking Status Lifecycle

```mermaid
stateDiagram-v2
    [*] --> open: Owner Creates Booking (Normal or Urgent)
    open --> booked: Driver Accepts Booking
    booked --> cancel_requested: Driver Requests Cancellation (Requires 3-500 char reason)
    
    cancel_requested --> open: Owner/Admin Approves (Re-opened with High Priority)
    cancel_requested --> booked: Owner/Admin Rejects (Booking restored)
    cancel_requested --> cancel_requested: Owner Times Out -> Escalated to Admin
    
    booked --> started: Driver Starts Ride
    started --> completed: Driver Completes Ride & Collects Fare
    open --> cancelled: Owner Cancels (Direct)
    completed --> [*]
    cancelled --> [*]
```

### Status Details
- **`open`**: Available on the driver feed. Can have priority `normal`, `high` (re-opened), or `urgent`.
- **`booked`**: Accepted by a driver. If a cancellation was rejected, it returns back to `booked`.
- **`cancel_requested`**: Driver submitted a cancellation request. Awaits owner approval. The driver cannot directly cancel.
- **`started`**: Ride is underway.
- **`completed`**: Ride completed and fare settled.
- **`cancelled`**: Cancelled by the owner or admin.

---

## 3. Priority Tiers & Driver Feed Sorting

Trips in the open driver feed are sorted strictly by priority tier first, and earliest pickup time second:

| Priority | Trigger | Badge | Driver Feed Rank |
| :--- | :--- | :--- | :--- |
| **`urgent`** | Owner toggles "Urgent booking" (no price change) | Red `URGENT` badge (pulsing) | **Rank 1** (Top of feed) |
| **`high`** | Owner/Admin approves driver cancellation (re-opened) | Orange `RE-OPENED` badge | **Rank 2** (Above normal) |
| **`normal`** | Standard trip created by owner | Standard badge | **Rank 3** |

*Note: Drivers in `excluded_driver_ids` (the driver who cancelled) are prohibited from seeing or re-accepting the re-opened trip.*

---

## 4. Response Windows & Escalation

When a driver submits a cancellation request:
1. **Response Window**:
   - **10 minutes**: If pickup time is within 2 hours of current time.
   - **30 minutes**: If pickup time is more than 2 hours away.
2. **Owner Review**:
   - The car owner receives an instant in-app notification and banner on **My Bookings**.
   - A live countdown timer indicates remaining response time.
   - **Approve**: Unassigns driver, appends driver to `excluded_driver_ids`, sets priority to `high` (or preserves `urgent`), re-opens booking, and alerts other drivers (`reopened_booking`).
   - **Reject**: Restores booking to `booked`, alerts driver (`cancel_rejected`).
3. **Escalation (Stale Requests)**:
   - If the owner does not respond before `respond_by`, the request transitions to `escalated`.
   - All platform administrators receive a notification (`cancel_escalated`).
   - Driver is notified that support will review the request.
   - Admin resolves the request from the **Escalated Cancellations** console (`/admin/cancellations`).

---

## 5. Security Definer RPCs

All mutations are protected by PostgreSQL `SECURITY DEFINER` functions with `search_path = public`:

| RPC Function | Caller | Description |
| :--- | :--- | :--- |
| `request_driver_cancellation(p_booking_id, p_reason)` | Assigned Driver / Admin | Validates reason (3-500 chars), locks row `FOR UPDATE`, sets status to `cancel_requested`, generates notification. |
| `decide_cancellation(p_request_id, p_approve)` | Owner / Admin | Locks rows `FOR UPDATE`, verifies ownership/role, processes approval or rejection, logs audit event. Prevents double decisions. |
| `accept_booking(p_booking_id, p_driver_id, p_name, p_phone)` | Verified Driver | Locks row `FOR UPDATE`, checks driver is not in `excluded_driver_ids`, assigns driver. |
| `escalate_stale_cancel_requests()` | System / Admin / pg_cron | Finds requests past `respond_by`, escalates status, and notifies administrators. |

---

## 6. How to Enable `pg_cron` in Supabase

To automatically run `escalate_stale_cancel_requests()` every minute:

### Step 1: Enable the extension
1. Go to your **Supabase Project Dashboard**: `https://supabase.com/dashboard/project/<your-project-id>/database/extensions`.
2. Search for **`pg_cron`**.
3. Toggle the switch to **Enable**.

### Step 2: Schedule the Background Cron Job
Open the **SQL Editor** (`Database -> SQL Editor -> New Query`) and run:

```sql
-- 1. Enable extension if not yet enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- 2. Schedule the escalation function to run every minute
SELECT cron.schedule(
  'escalate-stale-cancellations', -- Unique job name
  '*/1 * * * *',                  -- Every minute
  $$SELECT public.escalate_stale_cancel_requests();$$
);

-- 3. Verify scheduled job
SELECT * FROM cron.job;
```

To remove or reschedule:
```sql
SELECT cron.unschedule('escalate-stale-cancellations');
```

---

## 7. Supabase Realtime Publication

To ensure instant live updates across all clients without a page refresh:

```sql
-- Add cancel_requests and notifications to the Realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.cancel_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
```

