import { supabase } from '../../../lib/supabaseClient'

function isUuid(id) {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
}

/**
 * Loads goal SIP links, notes, and contribution histories from Postgres `goal_metadata` under RLS.
 * Keeps `public.goals` columns strictly scoped while enabling cross-device sync.
 */
export async function fetchGoalMetadataMap(userId) {
  if (!userId) return null
  try {
    const { data, error } = await supabase
      .from('goal_metadata')
      .select('goal_id, sip_id, notes, contributions')
      .eq('user_id', userId)

    if (error || !Array.isArray(data)) return null

    const sipLinks = {}
    const goalNotes = {}
    const goalContributions = {}

    for (const row of data) {
      if (!row?.goal_id) continue
      if (row.sip_id) sipLinks[row.goal_id] = row.sip_id
      if (row.notes) goalNotes[row.goal_id] = row.notes
      if (Array.isArray(row.contributions) && row.contributions.length > 0) {
        goalContributions[row.goal_id] = row.contributions
      }
    }

    return { sipLinks, goalNotes, goalContributions }
  } catch {
    return null
  }
}

export async function upsertGoalMetadata({ userId, goalId, sipId, notes, contributions }) {
  if (!userId || !isUuid(goalId)) return
  try {
    const payload = {
      user_id: userId,
      goal_id: goalId,
      updated_at: new Date().toISOString(),
    }
    if (sipId !== undefined) payload.sip_id = sipId && isUuid(sipId) ? sipId : null
    if (notes !== undefined) payload.notes = notes || null
    if (contributions !== undefined) payload.contributions = Array.isArray(contributions) ? contributions : []

    await supabase
      .from('goal_metadata')
      .upsert(payload, { onConflict: 'user_id,goal_id' })
  } catch {
    // Graceful silent fallback when offline or migration 014 is pending
  }
}
