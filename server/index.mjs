import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { extname, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const port = Number(process.env.PORT ?? 4174)
const wishesFile = fileURLToPath(new URL('../src/data/wishes.json', import.meta.url))
const wishesDirectory = resolve(wishesFile, '..')
const distDirectory = resolve(fileURLToPath(new URL('../dist/', import.meta.url)))
const weddingSubdomain = 'wedding.duychienbichhang.site'
const rootDomain = 'duychienbichhang.site'
const contentTypes = {
  '.aac': 'audio/aac',
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

let writeQueue = Promise.resolve()

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(value))
}

async function readWishes() {
  const contents = await readFile(wishesFile, 'utf8')
  const wishes = JSON.parse(contents)
  if (!Array.isArray(wishes)) {
    throw new Error('The wishes JSON file must contain an array.')
  }
  return wishes
}

async function appendWish(wish) {
  const writeTask = writeQueue.then(async () => {
    const wishes = await readWishes()
    wishes.push(wish)
    const temporaryFile = `${wishesFile}.${process.pid}.tmp`
    await writeFile(temporaryFile, `${JSON.stringify(wishes, null, 2)}\n`, 'utf8')
    await rename(temporaryFile, wishesFile)
  })

  writeQueue = writeTask.then(
    () => undefined,
    () => undefined,
  )
  await writeTask
}

async function readRequestBody(request) {
  const chunks = []
  let size = 0

  for await (const chunk of request) {
    size += chunk.length
    if (size > 8192) {
      const error = new Error('Request body is too large.')
      error.statusCode = 413
      throw error
    }
    chunks.push(chunk)
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    if (error instanceof SyntaxError) {
      error.statusCode = 400
      error.message = 'Request body must be valid JSON.'
    }
    throw error
  }
}

async function handleWishes(request, response) {
  if (request.method === 'GET') {
    sendJson(response, 200, await readWishes())
    return
  }

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST')
    sendJson(response, 405, { error: 'Method not allowed.' })
    return
  }

  const body = await readRequestBody(request)
  if (
    typeof body !== 'object' ||
    body === null ||
    typeof body.name !== 'string' ||
    typeof body.message !== 'string'
  ) {
    sendJson(response, 400, { error: 'Name and message are required.' })
    return
  }

  const name = body.name.trim()
  const message = body.message.trim()
  if (!name || name.length > 80 || !message || message.length > 500) {
    sendJson(response, 400, { error: 'Name or message has an invalid length.' })
    return
  }

  const wish = {
    id: randomUUID(),
    name,
    message,
    createdAt: new Date().toISOString(),
  }
  await appendWish(wish)
  sendJson(response, 201, wish)
}

async function serveFrontend(request, response, pathname) {
  let decodedPath
  try {
    decodedPath = decodeURIComponent(pathname)
  } catch {
    response.writeHead(400)
    response.end('Invalid URL path.')
    return
  }

  const relativePath = normalize(decodedPath).replace(/^[/\\]+/, '')
  const requestedFile = resolve(distDirectory, relativePath || 'index.html')
  if (requestedFile !== distDirectory && !requestedFile.startsWith(`${distDirectory}${sep}`)) {
    response.writeHead(403)
    response.end('Forbidden.')
    return
  }

  try {
    const contents = await readFile(requestedFile)
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(requestedFile)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    })
    response.end(request.method === 'HEAD' ? undefined : contents)
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EISDIR') {
      throw error
    }

    if (extname(relativePath)) {
      response.writeHead(404)
      response.end('Not found.')
      return
    }

    try {
      const indexPage = await readFile(resolve(distDirectory, 'index.html'))
      response.writeHead(200, { 'Content-Type': contentTypes['.html'] })
      response.end(indexPage)
    } catch (indexError) {
      if (indexError.code !== 'ENOENT') {
        throw indexError
      }
      response.writeHead(503)
      response.end('Build the website first with npm run build.')
    }
  }
}

await mkdir(wishesDirectory, { recursive: true })
try {
  await readFile(wishesFile)
} catch (error) {
  if (error.code !== 'ENOENT') throw error
  await writeFile(wishesFile, '[]\n', { encoding: 'utf8', flag: 'wx' })
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
  const hostname = (request.headers.host ?? '').split(':')[0].toLowerCase()

  try {
    if (pathname === '/api/wishes') {
      await handleWishes(request, response)
      return
    }

    if (hostname === rootDomain || hostname === `www.${rootDomain}`) {
      if (pathname === '/about-us') {
        response.writeHead(301, { Location: `https://${weddingSubdomain}/` })
        response.end()
        return
      }
      if (pathname === '/wedding') {
        response.writeHead(301, { Location: `https://${weddingSubdomain}/` })
        response.end()
        return
      }
    }

    if (hostname === weddingSubdomain && (pathname === '/about-us' || pathname === '/wedding')) {
      response.writeHead(301, { Location: '/' })
      response.end()
      return
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' })
      response.end('Method not allowed.')
      return
    }

    await serveFrontend(request, response, pathname)
  } catch (error) {
    console.error('Request failed:', error)
    if (!response.headersSent) {
      const status = Number.isInteger(error.statusCode) ? error.statusCode : 500
      sendJson(response, status, { error: status === 500 ? 'Internal server error.' : error.message })
    } else {
      response.destroy()
    }
  }
})

server.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log(`Wedding server listening on port ${port}`)
})
