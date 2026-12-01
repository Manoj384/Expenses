import readXlsxFile from 'read-excel-file/universal'

const MAX_SPREADSHEET_BYTES = 10 * 1024 * 1024
const MAX_SPREADSHEET_ROWS = 10_000

function isZipSignature(bytes) {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b
}

function parseDelimitedTextToRows(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim())
  return lines.slice(0, MAX_SPREADSHEET_ROWS).map((line) => {
    const delimiter = line.includes('\t') ? '\t' : ','
    const cells = []
    let current = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"'
          i += 1
        } else {
          inQuotes = !inQuotes
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim())
        current = ''
      } else {
        current += ch
      }
    }
    cells.push(current.trim())
    return cells
  })
}

/**
 * Safely reads all worksheets from an `.xlsx` buffer or falls back to delimited CSV/TSV text.
 * Returns `[{ name, rows }]` bounded by size and row limits.
 */
export async function readSpreadsheetSheets(arrayBuffer) {
  if (!arrayBuffer || arrayBuffer.byteLength <= 0 || arrayBuffer.byteLength > MAX_SPREADSHEET_BYTES) {
    return []
  }

  const bytes = new Uint8Array(arrayBuffer)
  if (!isZipSignature(bytes)) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
    return [{ name: 'Sheet1', rows: parseDelimitedTextToRows(text) }]
  }

  const sheets = await readXlsxFile(arrayBuffer)
  return (sheets || []).map((sheet) => ({
    name: sheet.sheet || 'Sheet1',
    rows: (sheet.data || []).slice(0, MAX_SPREADSHEET_ROWS),
  }))
}

export function buildTypedWorkbookSheets(sheetSpecs) {
  return sheetSpecs.map(({ name, objects }) => {
    const rowsList = Array.isArray(objects) ? objects : []
    if (rowsList.length === 0) {
      return {
        sheet: name,
        data: [[{ value: 'No records', fontWeight: 'bold' }]],
      }
    }

    const headers = Object.keys(rowsList[0])
    const headerRow = headers.map((h) => ({ value: h, fontWeight: 'bold' }))
    const bodyRows = rowsList.map((obj) =>
      headers.map((h) => {
        const raw = obj[h]
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          return { value: raw, type: Number }
        }
        if (typeof raw === 'boolean') {
          return { value: raw, type: Boolean }
        }
        return { value: raw === undefined || raw === null ? '' : String(raw), type: String }
      })
    )

    return {
      sheet: name,
      data: [headerRow, ...bodyRows],
    }
  })
}

export async function exportTypedWorkbook({ fileName, sheets }) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const formattedSheets = buildTypedWorkbookSheets(sheets)
  await writeXlsxFile(formattedSheets, { fileName })
}
