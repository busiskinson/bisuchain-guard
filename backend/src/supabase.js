'use strict';

// Adapters for Supabase Auth and Storage, using the SECRET key (backend only).
const { createClient } = require('@supabase/supabase-js');
const { HttpError } = require('./lib/errors');

const BUCKET = 'incident-photos';

function createSupabaseServices({ url, secretKey }) {
  const client = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const bucket = () => client.storage.from(BUCKET);
  const check = ({ data, error }) => {
    if (error) throw new Error(`Supabase: ${error.message}`);
    return data;
  };

  const auth = {
    async verifyToken(token) {
      const { data, error } = await client.auth.getUser(token);
      if (error && !(error.status >= 400 && error.status < 500)) throw new Error(`Supabase Auth: ${error.message}`);
      return data?.user ? { id: data.user.id } : null;
    },
    async createUser({ email, password, full_name: fullName }) {
      const { data, error } = await client.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { full_name: fullName },
      });
      if (error?.code === 'email_exists') throw new HttpError(409, 'That email already has an account.');
      if (error?.code === 'weak_password') throw new HttpError(400, 'Choose a stronger password.');
      return check({ data, error }).user.id;
    },
    async deleteUser(id) {
      check(await client.auth.admin.deleteUser(id));
    },
  };

  const storage = {
    async upload(path, buffer, contentType) {
      check(await bucket().upload(path, buffer, { contentType, upsert: false }));
    },
    // Null when the file is gone; other problems throw.
    async download(path) {
      const { data, error } = await bucket().download(path);
      if (error) {
        const status = Number(error.statusCode || error.status || error.originalError?.status);
        if (status === 404 || /not.?found/i.test(error.message)) return null;
        throw new Error(`Supabase Storage: ${error.message}`);
      }
      return Buffer.from(await data.arrayBuffer());
    },
    async signedUrl(path) {
      // Valid for five minutes.
      return check(await bucket().createSignedUrl(path, 300)).signedUrl;
    },
    async remove(path) {
      check(await bucket().remove([path]));
    },
  };

  return { auth, storage, checkBucket: async () => check(await client.storage.getBucket(BUCKET)) };
}

module.exports = { createSupabaseServices };
