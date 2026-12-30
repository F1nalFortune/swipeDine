// Gets one live Google photo for a restaurant. Keeps the Google key off people's phones,
// and stops at a daily limit so photos can't run up a surprise bill.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DAILY_CAP = Number(Deno.env.get('PHOTO_DAILY_CAP') ?? 30); // about 900 a month
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const google = Deno.env.get('GOOGLE_PLACES_KEY');
  if (!google) return reply({ photo: null });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: who } = await admin.auth.getUser(token);
  if (!who?.user) return reply({ error: 'Sign in first.' }, 401);

  const { restaurantId } = await req.json().catch(() => ({}));
  const { data: r } = await admin.from('restaurants').select('google_place_id').eq('id', restaurantId).maybeSingle();
  if (!r?.google_place_id) return reply({ photo: null });

  const { data: allowed } = await admin.rpc('take_photo_slot', { p_cap: DAILY_CAP });
  if (!allowed) return reply({ photo: null });

  const place = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(r.google_place_id)}`, {
    headers: { 'X-Goog-Api-Key': google, 'X-Goog-FieldMask': 'photos' },
  });
  const first = place.ok ? (await place.json()).photos?.[0] : null;
  if (!first) return reply({ photo: null });

  const media = await fetch(`https://places.googleapis.com/v1/${first.name}/media?maxWidthPx=900&skipHttpRedirect=true`, { headers: { 'X-Goog-Api-Key': google } });
  if (!media.ok) return reply({ photo: null });
  return reply({ photo: {
    url: (await media.json()).photoUri,
    author: first.authorAttributions?.[0]?.displayName ?? 'Google Maps user',
    link: first.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${r.google_place_id}`,
  } });
});
