import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { sendNotification } from 'web-push';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pushHost = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/i;
const authOptions = { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false };

function pushEndpointAllowed(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash && pushHost.test(url.hostname);
  } catch {
    return false;
  }
}

async function dispatchJob(database, job, leaseToken, payload, vapidDetails) {
  let result = 'discarded';
  if (pushEndpointAllowed(job.endpoint)) {
    try {
      await sendNotification({ endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth_secret } }, payload, {
        vapidDetails, TTL: 24 * 60 * 60, timeout: 6000,
      });
      result = 'sent';
    } catch (error) {
      if ([404, 410].includes(error.statusCode)) result = 'expired';
      else if ([400, 413, 422].includes(error.statusCode)) result = 'discarded';
      else result = 'retry';
    }
  }

  const { error, data } = await database.rpc('hotspot_finish_resolution_push', {
    p_job_id: job.job_id, p_lease_token: leaseToken, p_result: result,
  });
  return error || !data ? 'retry' : result;
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Use POST to send resolution alerts.' });
  }

  const auth = typeof request.headers.authorization === 'string' ? request.headers.authorization : '';
  if (auth.length > 8192 || !/^Bearer [A-Za-z0-9._-]+$/i.test(auth)) {
    return response.status(401).json({ error: 'Sign in as a project administrator.' });
  }
  let body = request.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); }
    catch { return response.status(400).json({ error: 'Provide a resolution ID.' }); }
  }
  const resolutionId = body?.resolutionId;
  if (typeof resolutionId !== 'string' || !uuid.test(resolutionId)) {
    return response.status(400).json({ error: 'Provide a valid resolution ID.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const serviceRole = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const vapidDetails = {
    subject: process.env.VAPID_SUBJECT,
    publicKey: process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
  };
  if (!supabaseUrl || !publishable || !serviceRole || Object.values(vapidDetails).some((value) => !value)) {
    return response.status(503).json({ error: 'Phone alerts still need server setup. In-app updates remain available.' });
  }

  try {
    const caller = createClient(supabaseUrl, publishable, { auth: authOptions, global: { headers: { Authorization: auth } } });
    const { data: admin, error: adminError } = await caller.rpc('hotspot_is_admin');
    if (adminError || admin !== true) {
      return response.status(403).json({ error: 'Only project administrators can send resolution alerts.' });
    }

    const database = createClient(supabaseUrl, serviceRole, { auth: authOptions });
    const leaseToken = randomUUID();
    const { data: jobs, error: claimsError } = await database.rpc('hotspot_claim_resolution_push', {
      p_resolution_id: resolutionId, p_lease_token: leaseToken,
    });
    if (claimsError) return response.status(502).json({ error: 'Phone alerts could not be queued for delivery. Try again.' });

    const payload = JSON.stringify({ type: 'hotspot-resolved', resolutionId });
    const totals = { sent: 0, expired: 0, retrying: 0, discarded: 0 };
    for (let offset = 0; offset < jobs.length; offset += 6) {
      const results = await Promise.all(jobs.slice(offset, offset + 6).map((job) => dispatchJob(database, job, leaseToken, payload, vapidDetails)));
      for (const result of results) totals[result === 'retry' ? 'retrying' : result]++;
    }

    const { data: remaining, error: countError } = await database.rpc('hotspot_resolution_push_counts', {
      p_resolution_id: resolutionId,
    });
    if (countError) return response.status(502).json({ error: 'Phone alert status is unavailable. Try again.' });

    return response.status(200).json({ ...totals, pending: remaining.pending, ready: remaining.ready, claimed: jobs.length });
  } catch {
    return response.status(502).json({ error: 'Phone alerts are temporarily unavailable. Try again.' });
  }
}
