import { logSupabaseAdminAction, fetchSupabaseAuditLogs } from '@/services/supabaseService'
import { AdminAuditLog } from '@/types'

/**
 * Records an admin action in Supabase audit_logs.
 */
export async function logAdminAction(
  adminUid: string,
  adminNameOrEmail: string,
  action: string,
  targetUid: string,
  details?: Record<string, any>
): Promise<void> {
  await logSupabaseAdminAction(adminUid, adminNameOrEmail, action, targetUid, details).catch(
    (e) => console.warn('Supabase logAdminAction warning:', e)
  )
}

/**
 * Fetches recent audit logs for display from Supabase.
 */
export async function getRecentAuditLogs(max = 20): Promise<AdminAuditLog[]> {
  return await fetchSupabaseAuditLogs(max)
}
