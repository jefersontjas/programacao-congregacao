import { createClient } from '@supabase/supabase-js';

const response = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

const normalize = (value) => String(value || '')
  .trim()
  .toLocaleLowerCase('pt-BR')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ');

export default async (request) => {
  if (request.method !== 'POST') return response({ error: 'Método não permitido.' }, 405);
  try {
    const { SUPABASE_URL } = process.env;
    const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) return response({ error: 'O serviço de cadastro ainda não foi configurado.' }, 503);

    const body = await request.json();
    const participant = String(body.participant || '').trim();
    const subscription = body.subscription;
    const endpoint = String(subscription?.endpoint || '');
    if (participant.length < 2 || participant.length > 120) return response({ error: 'Informe o nome usado na programação.' }, 400);
    if (!endpoint.startsWith('https://') || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return response({ error: 'Inscrição de notificações inválida. Tente ativar novamente.' }, 400);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
    const { error } = await supabase.from('push_subscriptions').upsert({
      participant_name: participant,
      participant_key: normalize(participant),
      endpoint,
      subscription,
      updated_at: new Date().toISOString()
    }, { onConflict: 'endpoint,participant_key' });

    if (error) throw error;
    return response({ ok: true, message: 'Notificações ativadas.' });
  } catch (error) {
    console.error('subscribe-push:', error);
    return response({ error: 'Não foi possível ativar as notificações neste momento.' }, 500);
  }
};
