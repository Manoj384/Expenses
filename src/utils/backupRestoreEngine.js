/**
 * Enterprise-Grade Encrypted Backup & Deduplicated Restore Engine (Option A)
 * Uses Web Crypto API with PBKDF2 SHA-256 (100k iterations) and AES-GCM-256.
 */

function bufToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function hexToBuf(hex) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16)
  }
  return bytes.buffer
}

function bytesToBase64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function base64ToBytes(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

async function deriveAesKey(passphrase, saltBytes) {
  const enc = new TextEncoder()
  const subtle = globalThis.crypto.subtle
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  )

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function computePayloadChecksum(dataObj) {
  const cryptoObj = globalThis?.crypto
  if (!cryptoObj?.subtle) return null
  const enc = new TextEncoder()
  const digest = await cryptoObj.subtle.digest('SHA-256', enc.encode(JSON.stringify(dataObj)))
  return bufToHex(digest)
}

/**
 * Encrypts backup data with user passphrase using AES-GCM
 */
export async function encryptBackupData(dataObj, passphrase = '') {
  const checksum = await computePayloadChecksum(dataObj)

  if (!passphrase || typeof passphrase !== 'string' || passphrase.trim() === '') {
    // Unencrypted export fallback with SHA-256 integrity verification
    return {
      version: 2,
      encrypted: false,
      exportedAt: new Date().toISOString(),
      integrity_sha256: checksum,
      data: dataObj,
    }
  }

  const cryptoObj = globalThis?.crypto
  if (!cryptoObj?.subtle) {
    throw new Error('Web Cryptography API is unavailable in this environment.')
  }

  const saltBytes = new Uint8Array(16)
  cryptoObj.getRandomValues(saltBytes)
  const iv = new Uint8Array(12)
  cryptoObj.getRandomValues(iv)

  const aesKey = await deriveAesKey(passphrase, saltBytes)
  const enc = new TextEncoder()
  const encodedData = enc.encode(JSON.stringify(dataObj))

  const ciphertextBuffer = await cryptoObj.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    aesKey,
    encodedData
  )

  return {
    version: 2,
    encrypted: true,
    exportedAt: new Date().toISOString(),
    integrity_sha256: checksum,
    salt: bufToHex(saltBytes.buffer),
    iv: bufToHex(iv.buffer),
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuffer)),
  }
}

/**
 * Decrypts backup file payload using user passphrase and verifies SHA-256 integrity
 */
export async function decryptBackupData(backupJson, passphrase = '') {
  if (!backupJson || typeof backupJson !== 'object') {
    throw new Error('Invalid backup file payload.')
  }

  // Legacy unencrypted v1.1 or unencrypted v2
  if (backupJson.encrypted === false || backupJson.version === '1.1') {
    const resolved = backupJson.data || backupJson
    if (backupJson.integrity_sha256) {
      const actual = await computePayloadChecksum(resolved)
      if (actual && actual !== backupJson.integrity_sha256) {
        throw new Error('Backup verification failed: SHA-256 integrity checksum mismatch.')
      }
    }
    return resolved
  }

  if (backupJson.encrypted === true) {
    if (!passphrase) {
      throw new Error('Passphrase is required to decrypt this backup file.')
    }
    if (!backupJson.salt || !backupJson.iv || !backupJson.ciphertext) {
      throw new Error('Corrupted encrypted backup file: missing cryptographic parameters.')
    }

    const saltBytes = new Uint8Array(hexToBuf(backupJson.salt))
    const iv = new Uint8Array(hexToBuf(backupJson.iv))
    const cipherBytes = base64ToBytes(backupJson.ciphertext)

    const aesKey = await deriveAesKey(passphrase, saltBytes)

    try {
      const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv,
        },
        aesKey,
        cipherBytes
      )

      const dec = new TextDecoder()
      const parsed = JSON.parse(dec.decode(decryptedBuffer))
      if (backupJson.integrity_sha256) {
        const actual = await computePayloadChecksum(parsed)
        if (actual && actual !== backupJson.integrity_sha256) {
          throw new Error('Backup verification failed: SHA-256 integrity checksum mismatch.')
        }
      }
      return parsed
    } catch (err) {
      if (err?.message?.includes('checksum')) throw err
      throw new Error('Decryption failed: Incorrect passphrase or corrupted file.')
    }
  }

  // Fallback to raw object if neither flag matches
  return backupJson.data || backupJson
}

/**
 * Reconciles imported transactions against existing database records
 * to eliminate duplicate rows on restore (Option A: Safe Merge).
 */
export function reconcileTransactions(existingTransactions = [], importedTransactions = []) {
  const existingSet = new Set(
    existingTransactions.map(
      (t) =>
        `${t.date}_${Number(t.amount).toFixed(2)}_${String(t.type || 'expense').toLowerCase()}_${String(t.note || '').trim().toLowerCase()}`
    )
  )

  const toInsert = []
  let skippedDuplicates = 0

  for (const tx of importedTransactions) {
    const key = `${tx.date}_${Number(tx.amount).toFixed(2)}_${String(tx.type || 'expense').toLowerCase()}_${String(tx.note || '').trim().toLowerCase()}`
    if (existingSet.has(key)) {
      skippedDuplicates++
    } else {
      toInsert.push(tx)
    }
  }

  return {
    toInsert,
    skippedDuplicates,
  }
}
