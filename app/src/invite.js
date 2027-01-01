import { useCallback, useEffect, useRef, useState } from '../vendor/preact.js'
import { getInvitePreview, joinWorkspace, withdrawJoinRequest } from './api.js'
import { click, success } from './haptics.js'

/// An invite, whether it came as a link or as a pasted code
/// (JoinWorkspaceView and JoinTeamView). A group is open, and its code lets
/// him in; or its admin lets people in by hand, and then the same code sends
/// him a request. The request can wait, be taken back, or have been declined,
/// and a declined one cannot be sent again.

/// The code out of whatever was pasted: the whole link, or the code alone.
/// Capitals are kept as they are: the server matches them exactly.
export const inviteCode = (pasted) =>
  String(pasted ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop().trim()

export function useInvite(code, { wait = 0 } = {}) {
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(null) // it leads nowhere, or could not be read
  const [request, setRequest] = useState(null) // pending | declined
  const [busy, setBusy] = useState(null) // join | withdraw
  const [trouble, setTrouble] = useState(null) // what the last press came to
  const current = useRef(code)
  current.current = code

  const read = useCallback(async () => {
    setError(null)
    try {
      const answer = await getInvitePreview(code)
      if (current.current !== code) return
      setPreview(answer)
      setRequest(answer.is_member ? null : answer.my_request_status ?? null)
    } catch (failure) {
      if (current.current === code) setError(failure)
    }
  }, [code])

  useEffect(() => {
    setPreview(null)
    setError(null)
    setRequest(null)
    setTrouble(null)
    if (!code) return
    const timer = setTimeout(read, wait)
    return () => clearTimeout(timer)
  }, [code, read])

  /// Answers the group's id once he is in it, null once a request is with its
  /// admin, and undefined when nothing came of it.
  async function join() {
    if (busy) return
    setBusy('join')
    setTrouble(null)
    try {
      const answer = await joinWorkspace(code)
      if (answer.status === 'declined') { setRequest('declined'); return }
      success()
      if (answer.status === 'joined') return answer.workspaceId
      setRequest('pending')
      return null
    } catch (failure) {
      setTrouble(failure.message)
    } finally {
      setBusy(null)
    }
  }

  async function withdraw() {
    if (busy) return
    setBusy('withdraw')
    setTrouble(null)
    try {
      await withdrawJoinRequest(preview.id)
      click(0.5)
      setRequest(null)
    } catch (failure) {
      setTrouble(failure.message)
    } finally {
      setBusy(null)
    }
  }

  return {
    preview, error, request, busy, trouble, read, join, withdraw,
    asks: Boolean(preview) && !preview.is_member && preview.join_policy === 'approval'
  }
}
