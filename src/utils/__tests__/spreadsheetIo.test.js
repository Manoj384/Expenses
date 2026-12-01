import { describe, it, expect } from 'vitest'
import { buildTypedWorkbookSheets, readSpreadsheetSheets } from '../spreadsheetIo'
import { parseBankStatementFile } from '../statementParser'
import { parseGrowwExcel } from '../growwParser'

describe('spreadsheetIo & safe Excel/CSV parsing', () => {
  it('reads CSV buffers safely without xlsx library', async () => {
    const csv = [
      'Date,Narration,Debit,Credit',
      '2026-12-01,SWIGGY ORDER,450,',
      '2026-12-01,Monthly Salary Credit,,75000',
    ].join('\n')
    const buf = new TextEncoder().encode(csv).buffer
    const sheets = await readSpreadsheetSheets(buf)
    expect(sheets).toHaveLength(1)
    expect(sheets[0].rows).toHaveLength(3)

    const parsedTx = await parseBankStatementFile(buf)
    expect(parsedTx).toHaveLength(2)
    expect(parsedTx[0]).toMatchObject({ date: '2026-12-01', amount: 450, type: 'expense' })
    expect(parsedTx[1]).toMatchObject({ date: '2026-12-01', amount: 75000, type: 'income' })
  })

  it('parses Groww holdings CSV/tabular buffers and builds typed workbook sheets', async () => {
    const growwCsv = [
      'Scheme Name,AMC,Category,Sub-category,Folio Number,Source,Units,Invested Amount,Current Value,Returns,XIRR',
      'Parag Parikh Flexi Cap Direct Growth,PPFAS,Equity,Flexi Cap,123456,Groww,10.5,10000,12500,2500,18.2%',
    ].join('\n')
    const buf = new TextEncoder().encode(growwCsv).buffer
    const holdings = await parseGrowwExcel(buf)
    expect(holdings).toHaveLength(1)
    expect(holdings[0].scheme_name).toBe('Parag Parikh Flexi Cap Direct Growth')
    expect(holdings[0].units).toBe(10.5)

    const workbookSheets = buildTypedWorkbookSheets([
      { name: 'Summary', objects: [{ Scheme: 'PPFAS', Value: 12500, Active: true }] },
    ])
    expect(workbookSheets[0].sheet).toBe('Summary')
    expect(workbookSheets[0].data[1][1]).toEqual({ value: 12500, type: Number })
  })
})
