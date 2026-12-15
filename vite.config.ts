import { defineConfig, type Plugin, type ViteDevServer } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import react from '@vitejs/plugin-react'
import { getRagStatus, runRagQuery } from './rag/engine.mjs'

function localRagApiPlugin(): Plugin {
  return {
    name: 'local-rag-api',
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/api/health', (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }
        try {
          const status = getRagStatus(process.cwd())
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(status))
        } catch (err) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Status check failed' }))
        }
      })

      server.middlewares.use('/api/chat', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }

        try {
          const rawBody = await new Promise<string>((resolve, reject) => {
            let data = ''
            req.on('data', (chunk: Buffer | string) => { data += chunk.toString() })
            req.on('end', () => resolve(data))
            req.on('error', reject)
          })
          const parsed = rawBody ? JSON.parse(rawBody) : {}
          const result = await runRagQuery({
            query: parsed.query,
            history: parsed.history || [],
            provider: parsed.provider || 'auto',
            apiKeyOverride: parsed.apiKeyOverride || '',
            rootDir: process.cwd(),
          })
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(result))
        } catch (err) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'RAG query failed' }))
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localRagApiPlugin()],
})
