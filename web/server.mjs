import http from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import serverEntry from './dist/server/server.js'

const __dirname = resolve(fileURLToPath(import.meta.url), '..')
const CLIENT_DIR = resolve(__dirname, 'dist/client')

const UI_HOST = process.env.CRM_UI_HOST || '127.0.0.1'
const UI_PORT = Number(process.env.CRM_UI_PORT || 4312)
const API_URL = new URL(process.env.CRM_API_URL || 'http://127.0.0.1:4310')

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

function tryServeStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  if (pathname === '/' || pathname.startsWith('/api/')) return false

  const decoded = decodeURIComponent(pathname)
  const safePath = normalize(decoded).replace(/^(\.\.[/\\])+/, '')
  const fullPath = resolve(CLIENT_DIR, `.${safePath}`)
  if (!fullPath.startsWith(CLIENT_DIR)) return false
  if (!existsSync(fullPath)) return false

  const stat = statSync(fullPath)
  if (!stat.isFile()) return false

  const ext = extname(fullPath).toLowerCase()
  const mime = MIME_TYPES[ext] || 'application/octet-stream'
  const isImmutable = pathname.startsWith('/assets/')
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': isImmutable
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  })
  if (req.method === 'HEAD') {
    res.end()
  } else {
    createReadStream(fullPath).pipe(res)
  }
  return true
}

function proxyApiRequest(req, res) {
  const headers = { ...req.headers }
  // Forward original Host and Origin intact so backend CSRF/Host validation enforces allowlist.
  const proxyReq = http.request(
    {
      hostname: API_URL.hostname,
      port: API_URL.port ? Number(API_URL.port) : 80,
      method: req.method,
      path: req.url,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers)
      proxyRes.pipe(res)
    },
  )

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(
        JSON.stringify({
          error: 'UPSTREAM_API_UNREACHABLE',
          message: `CRM API unavailable: ${err.message}`,
        }),
      )
    } else {
      res.end()
    }
  })

  req.pipe(proxyReq)
}

async function handleSsr(req, res) {
  const host = req.headers.host || `${UI_HOST}:${UI_PORT}`
  const proto = req.headers['x-forwarded-proto'] || 'http'
  const url = `${proto}://${host}${req.url || '/'}`
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item)
    } else {
      headers.set(key, value)
    }
  }

  let body
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks = []
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    }
    body = Buffer.concat(chunks)
  }

  const webReq = new Request(url, {
    method: req.method,
    headers,
    body,
  })

  const webRes = await serverEntry.fetch(webReq)
  const outHeaders = {}
  webRes.headers.forEach((value, key) => {
    outHeaders[key] = value
  })
  res.writeHead(webRes.status, outHeaders)
  if (webRes.body) {
    const reader = webRes.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      res.write(value)
    }
  }
  res.end()
}

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/'
  const pathname = rawUrl.split('?')[0] || '/'

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    proxyApiRequest(req, res)
    return
  }

  if (tryServeStatic(req, res, pathname)) {
    return
  }

  handleSsr(req, res).catch((err) => {
    console.error('[crm-web-ssr] error:', err)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Internal SSR error')
    } else {
      res.end()
    }
  })
})

server.listen(UI_PORT, UI_HOST, () => {
  console.log(
    `[customer-discovery-crm/web] listening on http://${UI_HOST}:${UI_PORT} (API -> ${API_URL.origin})`,
  )
})
