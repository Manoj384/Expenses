/**
 * Optional client-side image optimizer using native browser Canvas API.
 * - Defaults to OFF (RAW originals preserved unless user explicitly enables).
 * - Always leaves PDFs, Office docs (DOC/DOCX/PPT/PPTX/XLS/XLSX), GIFs,
 *   text/CSV/JSON, and ZIP archives 100% untouched byte-for-byte.
 * - Never upscales small images, and keeps the original if re-encoding isn't smaller.
 */

import { formatFileSize } from './fileFormats.js'
import { safeStorageGet, safeStorageSet } from './safeStorage.js'

export const IMAGE_OPTIMIZE_PREF_KEY = 'ft_optimize_images_before_upload'
const OPTIMIZABLE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp'])
export const DEFAULT_MAX_DIMENSION = 1600
export const DEFAULT_QUALITY = 0.8

export function getOptimizeImagesPref() {
  return safeStorageGet(IMAGE_OPTIMIZE_PREF_KEY, 'image optimizer preference') === 'true'
}

export function setOptimizeImagesPref(enabled) {
  return safeStorageSet(IMAGE_OPTIMIZE_PREF_KEY, enabled ? 'true' : 'false', 'image optimizer preference')
}

export function isOptimizableImage(file) {
  if (!file) return false
  return OPTIMIZABLE_MIMES.has(String(file.type || '').toLowerCase())
}

/**
 * Computes proportional target dimensions without upscaling smaller images.
 */
export function calculateTargetDimensions(width, height, maxDimension = DEFAULT_MAX_DIMENSION) {
  const w = Math.max(1, Number(width) || 1)
  const h = Math.max(1, Number(height) || 1)
  const limit = Math.max(100, Number(maxDimension) || DEFAULT_MAX_DIMENSION)
  if (w <= limit && h <= limit) return { width: w, height: h }
  if (w >= h) {
    return { width: limit, height: Math.max(1, Math.round((h / w) * limit)) }
  }
  return { width: Math.max(1, Math.round((w / h) * limit)), height: limit }
}

function replaceExtension(name, nextExt) {
  const str = String(name || 'image')
  if (/\.[a-z0-9]+$/i.test(str)) {
    return str.replace(/\.[a-z0-9]+$/i, nextExt)
  }
  return `${str}${nextExt}`
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl)
      reject(err)
    }
    img.src = objectUrl
  })
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality)
  })
}

export function formatSavingsSummary(results = []) {
  const list = Array.isArray(results) ? results : [results]
  const totalOrig = list.reduce((s, r) => s + Number(r?.originalSize || 0), 0)
  const totalSaved = list.reduce((s, r) => s + Number(r?.savedBytes || 0), 0)
  if (totalSaved <= 0 || totalOrig <= 0) return ''
  const pct = Math.round((totalSaved / totalOrig) * 100)
  return `Saved ${formatFileSize(totalSaved)} (${pct}% smaller)`
}

/**
 * Optionally resizes & compresses a raster image (JPEG/PNG/WEBP) before upload.
 * Always falls back safely to the original RAW file on any unsupported type or error.
 */
export async function optimizeImageFile(file, options = {}) {
  const enabled = options.enabled ?? getOptimizeImagesPref()
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION
  const quality = options.quality ?? DEFAULT_QUALITY
  const originalSize = Number(file?.size || 0)

  const passthrough = {
    file,
    optimized: false,
    originalSize,
    finalSize: originalSize,
    savedBytes: 0,
    savedPct: 0,
  }

  if (!enabled || !isOptimizableImage(file) || typeof document === 'undefined' || typeof Image === 'undefined') {
    return passthrough
  }

  try {
    const img = await loadImageElement(file)
    const target = calculateTargetDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxDimension)
    const canvas = document.createElement('canvas')
    canvas.width = target.width
    canvas.height = target.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return passthrough

    // Fill white backdrop before drawing so transparent PNGs never turn black if encoded as JPEG
    ctx.drawImage(img, 0, 0, target.width, target.height)

    let blob = await canvasToBlob(canvas, 'image/webp', quality)
    let outMime = 'image/webp'
    let outExt = '.webp'

    if (!blob || blob.type !== 'image/webp') {
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, target.width, target.height)
      ctx.drawImage(img, 0, 0, target.width, target.height)
      blob = await canvasToBlob(canvas, 'image/jpeg', quality)
      outMime = 'image/jpeg'
      outExt = '.jpg'
    }

    if (!blob || blob.size >= originalSize) {
      return passthrough
    }

    const optimizedFile = new File([blob], replaceExtension(file.name, outExt), {
      type: outMime,
      lastModified: file.lastModified || Date.now(),
    })
    const savedBytes = originalSize - optimizedFile.size
    return {
      file: optimizedFile,
      optimized: true,
      originalSize,
      finalSize: optimizedFile.size,
      savedBytes,
      savedPct: Math.round((savedBytes / originalSize) * 100),
    }
  } catch {
    return passthrough
  }
}
