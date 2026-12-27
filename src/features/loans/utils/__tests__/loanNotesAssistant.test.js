import { describe, it, expect } from 'vitest'
import {
  correctSingleWord,
  autoCorrectLastWord,
  findSpellingSuggestions,
  polishNoteText,
  getNoteAutoSuggestions,
  inferNoteFromFilename,
  inferNoteCategoryFromText,
} from '../loanNotesAssistant.js'

describe('Loan Notes Auto-Suggestion & Auto-Correction Engine', () => {
  it('corrects banking and loan typos while preserving capitalization and acronyms', () => {
    expect(correctSingleWord('intrest')?.coreCorrected).toBe('interest')
    expect(correctSingleWord('Intrest')?.coreCorrected).toBe('Interest')
    expect(correctSingleWord('RECIEPT')?.coreCorrected).toBe('RECEIPT')
    expect(correctSingleWord('emii')?.coreCorrected).toBe('EMI')
    expect(correctSingleWord('gstt')?.coreCorrected).toBe('GST')
    expect(correctSingleWord('principal')).toBeNull()
  })

  it('auto-corrects the word immediately before space or punctuation', () => {
    const res = autoCorrectLastWord('Bank intrest ')
    expect(res.text).toBe('Bank interest ')
    expect(res.changed).toEqual({ original: 'intrest', corrected: 'interest' })

    const unchanged = autoCorrectLastWord('Bank interest ')
    expect(unchanged.changed).toBeNull()
  })

  it('finds unique spelling suggestions and polishes full note text', () => {
    const suggestions = findSpellingSuggestions('proccessing fee reciept for intrest intrest')
    expect(suggestions.map((s) => s.corrected)).toEqual(['processing', 'receipt', 'interest'])

    const polished = polishNoteText('  reciept   for  proccessing  fee.   intrest rate   revisd  ')
    expect(polished.fixesCount).toBe(4)
    expect(polished.text).toBe('Receipt for processing fee. Interest rate revised')
  })

  it('returns personalized title auto-suggestions and body phrase snippets', () => {
    const titleSuggestions = getNoteAutoSuggestions({
      query: 'san',
      field: 'title',
      existingNotes: [{ title: 'HDFC Sanction Update' }],
    })
    expect(titleSuggestions.some((s) => s.text === 'HDFC Sanction Update' && s.isHistory)).toBe(true)
    expect(titleSuggestions.some((s) => s.text.includes('Sanction Letter'))).toBe(true)

    const bodySuggestions = getNoteAutoSuggestions({ query: 'processing fee', field: 'body' })
    expect(bodySuggestions.some((s) => s.text.toLowerCase().includes('processing'))).toBe(true)
  })

  it('infers note title and category from attached filenames and text', () => {
    expect(inferNoteFromFilename('HDFC_Sanction_Letter_2026.pdf')).toEqual({
      suggestedTitle: 'HDFC Sanction Letter 2026',
      suggestedCategory: 'sanction',
    })
    expect(inferNoteFromFilename('loan_closure_noc.png').suggestedCategory).toBe('closure_noc')
    expect(inferNoteFromFilename('modt_stamp_duty_receipt.pdf').suggestedCategory).toBe('fee_tax')

    expect(inferNoteCategoryFromText('Paid part prepayment lump sum')).toBe('prepayment')
    expect(inferNoteCategoryFromText('Floating rate revision MCLR reset')).toBe('rate_revision')
    expect(inferNoteCategoryFromText('Just a quick reminder')).toBeNull()
  })
})
