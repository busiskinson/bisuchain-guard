'use strict';

// Every request runs in a transaction under a limited database role.
//   asUser  reads with Row Level Security applied to that user
//   system  writes, after the API has checked the user's permission
function createDb(transaction) {
  const as = (role, userId) => (work) => transaction(async (query) => {
    await query("select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)",
      [role, JSON.stringify(userId ? { sub: userId, role } : {})]);
    return work(query);
  });
  return {
    asUser: (userId, work) => as('authenticated', userId)(work),
    system: (work) => as('service_role')(work),
  };
}

// Transaction runner for a real PostgreSQL connection pool.
function pgTransaction(pool) {
  return async (work) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const result = await work(async (sql, params) => (await client.query(sql, params)).rows);
      await client.query('commit');
      return result;
    } catch (error) {
      await client.query('rollback').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };
}

module.exports = { createDb, pgTransaction };
