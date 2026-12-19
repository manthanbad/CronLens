import { Server } from 'socket.io'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { authenticate } from '../services/auth.js'
import { loadProject } from '../services/projects.js'
export function eventHub() {
  let io
  return {
    bind(server) {
      io = server
    },
    emit(project, event, data) {
      io?.to('project:' + project).emit(event, data)
    },
  }
}
export function attachSockets(httpServer, hub) {
  const apiOrigin = env.PUBLIC_API_URL && new URL(env.PUBLIC_API_URL).origin
  const origins = [new URL(env.CLIENT_URL).origin, apiOrigin].filter(Boolean)
  const io = new Server(httpServer, {
    cors: { origin: origins, credentials: true },
    allowRequest: (request, callback) =>
      callback(null, !request.headers.origin || origins.includes(request.headers.origin)),
    maxHttpBufferSize: 16_384,
  })
  io.use(async (socket, next) => {
    try {
      const { token, projectId } = socket.handshake.auth
      const user = await authenticate(token)
      const project = await loadProject(projectId, user)
      socket.data.project = project._id.toString()
      socket.data.user = user.id
      socket.data.expires = jwt.decode(token).exp * 1000
      next()
    } catch {
      next(new Error('Project session is not authorized'))
    }
  })
  io.on('connection', (socket) => {
    socket.join('project:' + socket.data.project)
    const expires = setTimeout(
      () => {
        socket.emit('session:expired')
        socket.disconnect(true)
      },
      Math.max(0, socket.data.expires - Date.now()),
    )
    expires.unref()
    socket.on('disconnect', () => clearTimeout(expires))
  })
  hub.bind(io)
  return io
}
