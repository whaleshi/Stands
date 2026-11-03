import '../server/config';
import { createPool, schema } from '../server/db';
const pool = createPool();
try { await pool.query(schema); console.log('Stands schema ready'); } finally { await pool.end(); }
