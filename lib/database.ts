// lib/database.ts - guarded DB adapter (Postgres async when DATABASE_URL present, SQLite fallback for local)
/* eslint-disable @typescript-eslint/no-var-requires */
const DATABASE_URL = process.env.DATABASE_URL

export const isRemoteDb = Boolean(DATABASE_URL)

export let db: any = null
export let userOperations: any = {}
export let propertyOperations: any = {}
export let paymentOperations: any = {}
export let favoriteOperations: any = {}
export let imageOperations: any = {}
export let settingsOperations: any = {}
export let adminLogOperations: any = {}
export let whatsappOperations: any = {}

// Async adapters (use these in production when DATABASE_URL is set)
export let userOperationsAsync: any = {}
export let propertyOperationsAsync: any = {}
export let paymentOperationsAsync: any = {}
export let favoriteOperationsAsync: any = {}
export let imageOperationsAsync: any = {}
export let settingsOperationsAsync: any = {}
export let adminLogOperationsAsync: any = {}
export let whatsappOperationsAsync: any = {}

export let initializeDatabase: (() => Promise<void> | void) | null = null

if (isRemoteDb) {
  // Remote: Postgres via `pg` (async). Do not require sqlite native module.
  // eslint-disable-next-line no-console
  console.warn('[lib/database] DATABASE_URL detected — using Postgres adapter (async).')
  // Defer requiring 'pg' until first use to avoid build-time module resolution.
  let pool: any = null
  const getPool = () => {
    if (pool) return pool
    try {
      const req: any = eval('require')
      const { Pool } = req('pg')
      pool = new Pool({ connectionString: DATABASE_URL })
      return pool
    } catch (err) {
      throw new Error('[lib/database] Postgres adapter requires the `pg` package. Install it in production or unset DATABASE_URL. ' + err.message)
    }
  }

  // Async implementations
  userOperationsAsync = {
    findByUsername: async (username: string) => {
      const p = getPool()
      const res = await p.query('SELECT * FROM users WHERE username = $1 LIMIT 1', [username])
      return res.rows[0] ?? null
    },
    findById: async (id: string) => {
      const p = getPool()
      const res = await p.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id])
      return res.rows[0] ?? null
    },
    create: async (id: string, username: string, password_hash: string, role = 'user') => {
      const p = getPool()
      await p.query('INSERT INTO users (id, username, password_hash, role) VALUES ($1,$2,$3,$4)', [id, username, password_hash, role])
      return { id, username, role }
    }
  }

  propertyOperationsAsync = {
    getById: async (id: string) => {
      const p = getPool()
      const res = await p.query('SELECT * FROM properties WHERE id = $1 LIMIT 1', [id])
      return res.rows[0] ?? null
    },
    listAll: async () => {
      const p = getPool()
      const res = await p.query('SELECT * FROM properties ORDER BY created_at DESC')
      return res.rows
    }
  }

  paymentOperationsAsync = {
    findById: async (id: string) => {
      const p = getPool()
      const res = await p.query('SELECT * FROM payments WHERE id = $1 LIMIT 1', [id])
      return res.rows[0] ?? null
    },
    create: async (id: string, property_id: string, user_id: string, amount: number, status = 'pending') => {
      const p = getPool()
      await p.query('INSERT INTO payments (id, property_id, user_id, amount, status) VALUES ($1,$2,$3,$4,$5)', [id, property_id, user_id, amount, status])
      return { id, property_id, user_id, amount, status }
    },
    updateStatus: async (id: string, status: string) => {
      const p = getPool()
      await p.query('UPDATE payments SET status = $1 WHERE id = $2', [status, id])
    }
  }
  
  // Export throwing synchronous stubs to help catch accidental sync use in production
  const makeThrowingSyncStub = (name: string) => {
    return new Proxy({}, {
      get: () => {
        return () => {
          throw new Error(`[lib/database] Synchronous ${name} used while DATABASE_URL is set — use the async adapter (e.g. ${name}Async).`)
        }
      }
    })
  }
  userOperations = makeThrowingSyncStub('userOperations')
  propertyOperations = makeThrowingSyncStub('propertyOperations')
  paymentOperations = makeThrowingSyncStub('paymentOperations')
  favoriteOperations = makeThrowingSyncStub('favoriteOperations')
  imageOperations = makeThrowingSyncStub('imageOperations')
  settingsOperations = makeThrowingSyncStub('settingsOperations')
  adminLogOperations = makeThrowingSyncStub('adminLogOperations')
  whatsappOperations = makeThrowingSyncStub('whatsappOperations')

  initializeDatabase = async () => {
    // No-op: assume production DB is managed externally. Provide a helpful log.
    // eslint-disable-next-line no-console
    console.warn('[lib/database] initializeDatabase skipped in remote DB mode. Run migrations on your Postgres DB separately.')
  }

} else {
  // Local development: SQLite synchronous adapter + async wrappers.
  const Database = require('better-sqlite3')
  const path = require('path')
  const fs = require('fs')
  const bcrypt = require('bcryptjs')

  const dataDir = path.join(process.cwd(), 'data')
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })
  const dbFile = path.join(dataDir, 'broker.db')

  db = new Database(dbFile)
  db.pragma('foreign_keys = ON')

  // Minimal idempotent schema for local development
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'user',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS properties (
      id TEXT PRIMARY KEY,
      title TEXT,
      description TEXT,
      price REAL,
      status TEXT,
      owner_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      property_id TEXT,
      user_id TEXT,
      amount REAL,
      status TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS property_images (
      id TEXT PRIMARY KEY,
      property_id TEXT,
      image_url TEXT,
      is_primary INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS favorites (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      property_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS whatsapp_confirmations (
      id TEXT PRIMARY KEY,
      payment_id TEXT,
      sender_number TEXT,
      message_content TEXT,
      received_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      processed INTEGER DEFAULT 0
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT,
      action TEXT,
      target_type TEXT,
      target_id TEXT,
      details TEXT,
      ip_address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  // Synchronous prepared statements (compat API)
  userOperations = {
    create: db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)'),
    findByUsername: db.prepare('SELECT * FROM users WHERE username = ?'),
    findById: db.prepare('SELECT * FROM users WHERE id = ?'),
    getAll: db.prepare('SELECT * FROM users ORDER BY created_at DESC'),
    updateLastLogin: db.prepare('UPDATE users SET updated_at = CURRENT_TIMESTAMP WHERE id = ?'),
    updateRole: db.prepare('UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
  }

  propertyOperations = {
    create: db.prepare('INSERT INTO properties (id, title, description, price, status, owner_id) VALUES (?, ?, ?, ?, ?, ?)'),
    findById: db.prepare('SELECT * FROM properties WHERE id = ?'),
    listAll: db.prepare('SELECT * FROM properties ORDER BY created_at DESC'),
    update: db.prepare('UPDATE properties SET title = ?, description = ?, price = ?, status = ? WHERE id = ?'),
    delete: db.prepare('DELETE FROM properties WHERE id = ?')
  }

  paymentOperations = {
    create: db.prepare('INSERT INTO payments (id, property_id, user_id, amount, status) VALUES (?, ?, ?, ?, ?)'),
    findById: db.prepare('SELECT * FROM payments WHERE id = ?'),
    updateStatus: db.prepare('UPDATE payments SET status = ? WHERE id = ?')
  }

  favoriteOperations = {
    add: db.prepare('INSERT OR IGNORE INTO favorites (id, user_id, property_id) VALUES (?, ?, ?)'),
    remove: db.prepare('DELETE FROM favorites WHERE user_id = ? AND property_id = ?'),
    checkExists: db.prepare('SELECT id FROM favorites WHERE user_id = ? AND property_id = ? LIMIT 1')
  }

  imageOperations = {
    add: db.prepare('INSERT INTO property_images (id, property_id, image_url, is_primary) VALUES (?, ?, ?, ?)'),
    getByProperty: db.prepare('SELECT * FROM property_images WHERE property_id = ? ORDER BY is_primary DESC, created_at ASC'),
    delete: db.prepare('DELETE FROM property_images WHERE id = ?'),
    setPrimary: db.prepare('UPDATE property_images SET is_primary = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE property_id = ?')
  }

  settingsOperations = {
    get: db.prepare('SELECT value FROM system_settings WHERE key = ?'),
    set: db.prepare('INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)')
  }

  adminLogOperations = {
    create: db.prepare('INSERT INTO admin_logs (id, admin_id, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)')
  }

  whatsappOperations = {
    addConfirmation: db.prepare('INSERT INTO whatsapp_confirmations (id, payment_id, sender_number, message_content) VALUES (?, ?, ?, ?)'),
    markProcessed: db.prepare('UPDATE whatsapp_confirmations SET processed = 1 WHERE id = ?')
  }

  // Async wrappers over the synchronous API for convenience
  userOperationsAsync = {
    findByUsername: async (username: string) => Promise.resolve(userOperations.findByUsername.get(username)),
    findById: async (id: string) => Promise.resolve(userOperations.findById.get(id)),
    create: async (id: string, username: string, password_hash: string, role = 'user') => Promise.resolve(userOperations.create.run(id, username, password_hash, role))
  }

  propertyOperationsAsync = {
    getById: async (id: string) => Promise.resolve(propertyOperations.findById.get(id)),
    listAll: async () => Promise.resolve(propertyOperations.listAll.all())
  }

  paymentOperationsAsync = {
    findById: async (id: string) => Promise.resolve(paymentOperations.findById.get(id)),
    create: async (id: string, property_id: string, user_id: string, amount: number, status = 'pending') => Promise.resolve(paymentOperations.create.run(id, property_id, user_id, amount, status)),
    updateStatus: async (id: string, status: string) => Promise.resolve(paymentOperations.updateStatus.run(status, id))
  }

  favoriteOperationsAsync = {
    add: async (id: string, user_id: string, property_id: string) => Promise.resolve(favoriteOperations.add.run(id, user_id, property_id)),
    remove: async (user_id: string, property_id: string) => Promise.resolve(favoriteOperations.remove.run(user_id, property_id)),
    checkExists: async (user_id: string, property_id: string) => Promise.resolve(favoriteOperations.checkExists.get(user_id, property_id))
  }

  imageOperationsAsync = {
    add: async (id: string, property_id: string, image_url: string, is_primary = 0) => Promise.resolve(imageOperations.add.run(id, property_id, image_url, is_primary)),
    getByProperty: async (property_id: string) => Promise.resolve(imageOperations.getByProperty.all(property_id)),
    delete: async (id: string) => Promise.resolve(imageOperations.delete.run(id)),
    setPrimary: async (id: string, property_id: string) => Promise.resolve(imageOperations.setPrimary.run(id, property_id))
  }

  settingsOperationsAsync = {
    get: async (key: string) => Promise.resolve(settingsOperations.get.get(key)),
    set: async (key: string, value: string) => Promise.resolve(settingsOperations.set.run(key, value))
  }

  adminLogOperationsAsync = {
    create: async (...args: any[]) => Promise.resolve(adminLogOperations.create.run(...args))
  }

  whatsappOperationsAsync = {
    addConfirmation: async (id: string, payment_id: string, sender_number: string, message_content: string) => Promise.resolve(whatsappOperations.addConfirmation.run(id, payment_id, sender_number, message_content)),
    markProcessed: async (id: string) => Promise.resolve(whatsappOperations.markProcessed.run(id))
  }

  initializeDatabase = () => {
    const existingAdmin = db.prepare('SELECT id FROM users WHERE username = ? LIMIT 1').get('admin')
    if (!existingAdmin) {
      const adminId = 'admin-' + Date.now()
      const hashed = bcrypt.hashSync('admin123', 12)
      db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(adminId, 'admin', hashed, 'admin')
      // eslint-disable-next-line no-console
      console.log('[lib/database] Default admin created: username=admin password=admin123')
    }
  }

  try { initializeDatabase() } catch (err) { console.error('[lib/database] init error', err) }
  // eslint-disable-next-line no-console
  console.log('[lib/database] Initialized local SQLite at', dbFile)
}

export default db
