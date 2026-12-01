import { describe, it, expect } from 'vitest'
import { classifyEdgeFunctionError } from '../geminiAiService'

describe('classifyEdgeFunctionError', () => {
  it('flags 404 Edge Function responses as unavailable with clear guidance', () => {
    const res = classifyEdgeFunctionError({
      name: 'FunctionsHttpError',
      message: 'Edge Function returned a non-2xx status code',
      context: { status: 404 },
    })
    expect(res.isEdgeUnavailable).toBe(true)
    expect(res.status).toBe(404)
    expect(res.message).toContain('404')
  })

  it('flags 500/503 server errors and network fetch errors cleanly', () => {
    const res500 = classifyEdgeFunctionError({
      name: 'FunctionsHttpError',
      message: 'Internal error',
      context: { status: 500 },
    })
    expect(res500.isEdgeUnavailable).toBe(true)
    expect(res500.status).toBe(500)

    const fetchErr = classifyEdgeFunctionError({
      name: 'FunctionsFetchError',
      message: 'Failed to send a request to the Edge Function',
    })
    expect(fetchErr.isEdgeUnavailable).toBe(true)
  })
})
