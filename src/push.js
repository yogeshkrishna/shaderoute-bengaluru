const vapidKey = import.meta.env?.VITE_VAPID_PUBLIC_KEY?.trim();
const baseUrl = import.meta.env?.BASE_URL ?? '/';

export function pushConfigured() {
  return Boolean(vapidKey);
}

export function pushSupported() {
  return typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator
    && 'PushManager' in window && 'Notification' in window;
}

async function pushRegistration() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active || !registration.pushManager) {
    throw new Error('ShadeRoute is still setting up device alerts. Reopen the app and try again.');
  }
  return registration;
}

export async function getResolutionPushStatus(supabase) {
  if (!pushConfigured() || !supabase) return 'unavailable';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';

  try {
    const registration = await pushRegistration();
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return 'off';
    const { data } = await supabase.rpc('hotspot_push_is_registered', { p_endpoint: subscription.endpoint });
    return data === true ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

function browserVapidBytes() {
  const padded = vapidKey.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(vapidKey.length / 4) * 4, '=');
  const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('The device alert key needs to be corrected in the project setup.');
  return bytes;
}

async function alertAccount(supabase) {
  const { data: session } = await supabase.auth.getSession();
  if (session.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) throw new Error('Couldn’t start a resident session. Open the app online and try again.');
}

export async function subscribeToResolutionPush(supabase) {
  if (!pushConfigured() || !supabase) throw new Error('This project has not enabled device alerts yet.');
  if (!pushSupported()) throw new Error('Open ShadeRoute from a browser or home-screen app that supports notifications.');

  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Allow ShadeRoute notifications in your device settings to receive phone alerts.');

  const registration = await pushRegistration();
  const existing = await registration.pushManager.getSubscription();
  const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: browserVapidBytes() });
  const { endpoint, keys } = subscription.toJSON();
  try {
    await alertAccount(supabase);
    const { error, data } = await supabase.rpc('hotspot_register_push', { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth });
    if (error || data !== true) throw new Error('Couldn’t register this device for alerts. Try again while online.');
  } catch (error) {
    if (!existing) await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function unsubscribeFromResolutionPush(supabase) {
  if (!pushSupported()) return;
  const registration = await pushRegistration();
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  const { error } = supabase ? await supabase.rpc('hotspot_unregister_push', { p_endpoint: subscription.endpoint }) : {};
  if (!await subscription.unsubscribe() && error) {
    throw new Error('Couldn’t disable alerts on this device. Try again while online.');
  }
}

export async function listPendingPushResolutions(supabase) {
  const { data, error } = await supabase.rpc('hotspot_push_retryable_resolutions');
  if (error) throw new Error('Couldn’t load pending phone alerts.');
  return data ?? [];
}

export async function sendResolutionPush(supabase, resolutionId) {
  const { data, error } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (error || !token) throw new Error('Sign in as a project administrator to send phone alerts.');

  const totals = { sent: 0, expired: 0, retrying: 0, discarded: 0, pending: 0 };
  for (let batch = 0; batch < 4; batch++) {
    const response = await fetch(`${baseUrl}api/send-resolution-push`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolutionId }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !Number.isInteger(result.pending)) {
      throw new Error(result.error || 'Phone alerts need the deployed Vercel function. In-app updates remain available.');
    }
    totals.pending = result.pending;
    for (const count of ['sent', 'expired', 'retrying', 'discarded']) totals[count] += result[count];
    if (!result.ready || !result.claimed) break;
  }
  return totals;
}
