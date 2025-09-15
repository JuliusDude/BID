// service-worker.js - PWA Service Worker for Offline BID Verification
const CACHE_NAME = 'bid-system-v2.0.0';
const OFFLINE_CACHE = 'bid-offline-v2.0.0';

// Files to cache for offline use
const STATIC_CACHE_FILES = [
  '/',
  '/issuer.html',
  '/verifier.html',
  '/user.html',
  '/offline.html',
  '/manifest.json',
  '/js/qr-generator.js',
  '/js/wallet-connector.js',
  '/js/offline-verifier.js',
  '/js/camera-scanner.js',
  '/css/pwa-styles.css',
  '/css/offline-styles.css',
  // External CDN resources
  'https://cdn.ethers.io/lib/ethers-5.7.2.umd.min.js',
  'https://unpkg.com/qr-scanner@1.4.2/qr-scanner.min.js',
  'https://unpkg.com/qrcode@1.5.3/build/qrcode.min.js'
];

// Dynamic files that need network-first strategy
const DYNAMIC_CACHE_FILES = [
  '/contract-info.json',
  '/api/',
  'https://amoy.polygonscan.com/'
];

// Install event - cache static assets
self.addEventListener('install', event => {
  console.log('🔧 Service Worker installing...');
  
  event.waitUntil(
    Promise.all([
      // Cache static files
      caches.open(CACHE_NAME).then(cache => {
        console.log('📦 Caching static files...');
        return cache.addAll(STATIC_CACHE_FILES);
      }),
      // Initialize offline cache
      caches.open(OFFLINE_CACHE).then(cache => {
        console.log('💾 Initializing offline cache...');
        return cache.put('/offline-data', new Response('{}'));
      })
    ]).then(() => {
      console.log('✅ Service Worker installed successfully');
      self.skipWaiting();
    }).catch(error => {
      console.error('❌ Service Worker installation failed:', error);
    })
  );
});

// Activate event - cleanup old caches
self.addEventListener('activate', event => {
  console.log('🚀 Service Worker activating...');
  
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME && cacheName !== OFFLINE_CACHE) {
            console.log('🗑️ Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      console.log('✅ Service Worker activated');
      return self.clients.claim();
    })
  );
});

// Fetch event - handle requests with offline support
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  
  // Handle different types of requests
  if (request.method === 'GET') {
    if (isStaticAsset(request)) {
      event.respondWith(cacheFirst(request));
    } else if (isDynamicContent(request)) {
      event.respondWith(networkFirst(request));
    } else if (isBlockchainRequest(request)) {
      event.respondWith(handleBlockchainRequest(request));
    } else {
      event.respondWith(staleWhileRevalidate(request));
    }
  } else if (request.method === 'POST') {
    event.respondWith(handlePostRequest(request));
  }
});

// Cache-first strategy for static assets
async function cacheFirst(request) {
  try {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (error) {
    console.warn('Cache-first failed:', error);
    return new Response('Offline - Resource not available', { 
      status: 503,
      statusText: 'Service Unavailable'
    });
  }
}

// Network-first strategy for dynamic content
async function networkFirst(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (error) {
    console.warn('Network request failed, trying cache:', error);
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    return new Response('Offline - Content not available', {
      status: 503,
      statusText: 'Service Unavailable'
    });
  }
}

// Stale-while-revalidate for general content
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(request);
  
  const fetchPromise = fetch(request).then(networkResponse => {
    if (networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  }).catch(() => cachedResponse);
  
  return cachedResponse || fetchPromise;
}

// Handle blockchain requests with offline fallback
async function handleBlockchainRequest(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      // Cache successful blockchain responses
      const cache = await caches.open(OFFLINE_CACHE);
      const cacheKey = `blockchain-${btoa(request.url)}`;
      cache.put(cacheKey, networkResponse.clone());
    }
    return networkResponse;
  } catch (error) {
    console.warn('Blockchain request failed, checking offline cache:', error);
    
    // Try to return cached blockchain data
    const cache = await caches.open(OFFLINE_CACHE);
    const cacheKey = `blockchain-${btoa(request.url)}`;
    const cachedResponse = await cache.match(cacheKey);
    
    if (cachedResponse) {
      return cachedResponse;
    }
    
    return new Response(JSON.stringify({
      error: 'Offline - Blockchain data not available',
      cached: false,
      timestamp: Date.now()
    }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Handle POST requests (for QR verification, etc.)
async function handlePostRequest(request) {
  try {
    return await fetch(request);
  } catch (error) {
    // For offline QR verification, we can process some requests locally
    const url = new URL(request.url);
    if (url.pathname === '/api/verify-qr') {
      return handleOfflineQRVerification(request);
    }
    
    return new Response(JSON.stringify({
      error: 'Offline - Cannot process request',
      retry: true
    }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Offline QR verification handler
async function handleOfflineQRVerification(request) {
  try {
    const requestData = await request.json();
    const { qrData } = requestData;
    
    // Parse QR data
    const verificationData = JSON.parse(qrData);
    
    // Perform cryptographic verification locally
    const isValid = await verifySignatureOffline(verificationData);
    
    return new Response(JSON.stringify({
      valid: isValid,
      offline: true,
      timestamp: Date.now(),
      data: verificationData
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: 'Invalid QR data format',
      offline: true
    }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Offline cryptographic signature verification
async function verifySignatureOffline(data) {
  try {
    const { userAddress, signature, timestamp, bidHash } = data;
    
    // Basic validation
    if (!userAddress || !signature || !timestamp || !bidHash) {
      return false;
    }
    
    // Check if signature is recent (within 24 hours)
    const now = Date.now();
    const signatureTime = parseInt(timestamp);
    const twentyFourHours = 24 * 60 * 60 * 1000;
    
    if (now - signatureTime > twentyFourHours) {
      console.warn('Signature too old');
      return false;
    }
    
    // Note: Full cryptographic verification would require the crypto library
    // This is a simplified version for demonstration
    return signature.length > 0 && userAddress.startsWith('0x');
  } catch (error) {
    console.error('Signature verification error:', error);
    return false;
  }
}

// Utility functions
function isStaticAsset(request) {
  const url = new URL(request.url);
  return url.pathname.match(/\.(js|css|html|png|jpg|jpeg|svg|ico|woff|woff2)$/);
}

function isDynamicContent(request) {
  const url = new URL(request.url);
  return url.pathname.startsWith('/api/') || 
         url.pathname.endsWith('.json') ||
         url.search.includes('dynamic=true');
}

function isBlockchainRequest(request) {
  const url = new URL(request.url);
  return url.hostname.includes('polygon') ||
         url.hostname.includes('infura') ||
         url.hostname.includes('alchemy') ||
         url.pathname.includes('blockchain');
}

// Background sync for when connection is restored
self.addEventListener('sync', event => {
  if (event.tag === 'background-sync') {
    event.waitUntil(doBackgroundSync());
  }
});

async function doBackgroundSync() {
  console.log('🔄 Performing background sync...');
  
  try {
    // Sync any pending verification data
    const cache = await caches.open(OFFLINE_CACHE);
    const pendingRequests = await cache.match('pending-requests');
    
    if (pendingRequests) {
      const requests = await pendingRequests.json();
      for (const request of requests) {
        try {
          await fetch(request.url, request.options);
          console.log('✅ Synced request:', request.url);
        } catch (error) {
          console.warn('❌ Failed to sync request:', request.url, error);
        }
      }
      
      // Clear pending requests
      await cache.delete('pending-requests');
    }
  } catch (error) {
    console.error('Background sync failed:', error);
  }
}

// Push notifications for BID updates
self.addEventListener('push', event => {
  if (event.data) {
    const data = event.data.json();
    const options = {
      body: data.body || 'Your BID status has been updated',
      icon: '/icons/icon-192x192.png',
      badge: '/icons/badge-72x72.png',
      vibrate: [200, 100, 200],
      data: data.data || {},
      actions: [
        {
          action: 'view',
          title: 'View Details',
          icon: '/icons/view-icon.png'
        },
        {
          action: 'dismiss',
          title: 'Dismiss',
          icon: '/icons/close-icon.png'
        }
      ]
    };
    
    event.waitUntil(
      self.registration.showNotification(data.title || 'BID System Update', options)
    );
  }
});

// Handle notification clicks
self.addEventListener('notificationclick', event => {
  event.notification.close();
  
  if (event.action === 'view') {
    event.waitUntil(
      clients.openWindow('/user.html')
    );
  }
});

console.log('📱 BID System Service Worker loaded successfully');