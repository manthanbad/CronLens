import { fileURLToPath } from 'node:url'

process.env.JWT_SECRET = 'test-access-secret-long-enough-for-suite'
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-long-enough-for-suite'
process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(new URL('../../.mongodb/', import.meta.url))
if (process.platform === 'win32') process.env.MONGOMS_VERSION ??= '8.0.12'
