/**
 * Service Worker for Finance Tracker — Wealth & AI Copilot
 * Explicit caching rules:
 * - Static hashed Vite assets (`/assets/*`) & icons: Cache-First with network update
 * - HTML navigations: Network-First with `/index.html` offline fallback
 * - Supabase / dynamic / API endpoints: Network-Only (never cached in CacheStorage)
 */

const CACHE_NAME = 'finance-tracker-cache-v7'
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.svg',
]

function isApiOrDynamicRequest(url, request) {
  if (request.headers.has('authorization')) return true
  const path = url.pathname
  return (
    path.startsWith('/rest/') ||
    path.startsWith('/auth/') ||
    path.startsWith('/functions/') ||
    path.startsWith('/storage/') ||
    path.startsWith('/api/')
  )
}

function isImmutableStaticAsset(url) {
  const path = url.pathname
  return (
    path.startsWith('/assets/') ||
    path === '/manifest.json' ||
    path === '/favicon.svg' ||
    path === '/icons.svg' ||
    path === '/pwa-192x192.png' ||
    path === '/pwa-512x512.png'
  )
}

// Install Event: pre-cache app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  )
})

// Activate Event: purge older cache versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  )
})

// Fetch Event: explicit static vs navigation vs network-only separation
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)

  if (!url.protocol.startsWith('http')) return
  if (url.origin !== self.location.origin) return
  if (isApiOrDynamicRequest(url, event.request)) return

  // 1. Static hashed Vite assets & icons: Cache-First
  if (isImmutableStaticAsset(url)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached
        return fetch(event.request).then((response) => {
          if (response.status === 200) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
          }
          return response
        })
      })
    )
    return
  }

  // 2. HTML Navigations: Network-First with shell fallback (never cache dynamic routes indiscriminately)
  if (event.request.mode === 'navigate' || event.request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.status === 200 && url.pathname === '/index.html') {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone))
          }
          return response
        })
        .catch(async () => {
          const shell = await caches.match('/index.html')
          return shell || new Response('Offline - Application shell unavailable', { status: 503, statusText: 'Offline' })
        })
    )
  }
})

// Push Notification Event: handles incoming Web Push
self.addEventListener('push', (event) => {
  let data = { title: 'Finance AI Alert', body: 'You have a new financial reminder.', icon: '/pwa-192x192.png' }
  try {
    if (event.data) data = event.data.json()
  } catch {
    if (event.data) data.body = event.data.text()
  }

  const options = {
    body: data.body,
    icon: data.icon || '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    vibrate: [100, 50, 100],
    data: { url: data.url || '/' },
    actions: [
      { action: 'open', title: 'Open App' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  }

  event.waitUntil(self.registration.showNotification(data.title, options))
})

// Notification Click Event: opens the relevant page
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  if (event.action === 'dismiss') return

  const targetUrl = event.notification.data?.url || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl)
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
    })
  )
})
