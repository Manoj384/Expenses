import { describe, it, expect, beforeEach } from 'vitest'
import {
  isOptimizableImage,
  calculateTargetDimensions,
  optimizeImageFile,
  formatSavingsSummary,
  getOptimizeImagesPref,
  setOptimizeImagesPref,
} from '../imageOptimizer.js'

describe('imageOptimizer (optional pre-upload compression)', () => {
  beforeEach(() => {
    const store = new Map()
    const storage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    }
    globalThis.localStorage = storage
    globalThis.window = { localStorage: storage }
  })

  it('defaults preference to false (RAW originals preserved) and persists toggles', () => {
    expect(getOptimizeImagesPref()).toBe(false)
    setOptimizeImagesPref(true)
    expect(getOptimizeImagesPref()).toBe(true)
    setOptimizeImagesPref(false)
    expect(getOptimizeImagesPref()).toBe(false)
  })

  it('only marks JPEG, PNG, and WEBP as optimizable — never PDFs, Office docs, or GIFs', () => {
    expect(isOptimizableImage({ type: 'image/jpeg' })).toBe(true)
    expect(isOptimizableImage({ type: 'image/png' })).toBe(true)
    expect(isOptimizableImage({ type: 'image/webp' })).toBe(true)

    expect(isOptimizableImage({ type: 'application/pdf' })).toBe(false)
    expect(isOptimizableImage({ type: 'image/gif' })).toBe(false)
    expect(isOptimizableImage({ type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })).toBe(false)
    expect(isOptimizableImage({ type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })).toBe(false)
    expect(isOptimizableImage({ type: 'text/plain' })).toBe(false)
  })

  it('scales landscape and portrait dimensions proportionally without upscaling small images', () => {
    expect(calculateTargetDimensions(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(calculateTargetDimensions(2400, 3200, 1600)).toEqual({ width: 1200, height: 1600 })
    expect(calculateTargetDimensions(800, 600, 1600)).toEqual({ width: 800, height: 600 })
    expect(calculateTargetDimensions(1600, 1200, 1600)).toEqual({ width: 1600, height: 1200 })
  })

  it('returns PDFs and disabled images completely untouched byte-for-byte', async () => {
    const pdf = { name: 'sanction.pdf', type: 'application/pdf', size: 500000 }
    const resPdf = await optimizeImageFile(pdf, { enabled: true })
    expect(resPdf.optimized).toBe(false)
    expect(resPdf.file).toBe(pdf)
    expect(resPdf.savedBytes).toBe(0)

    const img = { name: 'photo.jpg', type: 'image/jpeg', size: 4000000 }
    const resOff = await optimizeImageFile(img, { enabled: false })
    expect(resOff.optimized).toBe(false)
    expect(resOff.file).toBe(img)
  })

  it('formats savings summary cleanly', () => {
    expect(formatSavingsSummary([{ originalSize: 1000000, savedBytes: 720000 }])).toBe('Saved 703 KB (72% smaller)')
    expect(formatSavingsSummary([{ originalSize: 1000000, savedBytes: 0 }])).toBe('')
  })
})
