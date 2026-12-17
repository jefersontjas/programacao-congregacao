import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';

const normalize = (value) => String(value || '')
  .trim()
  .toLocaleLowerCase('pt-BR')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ');

function saoPauloDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function datePlusTwoDays(dateString) {
  const date = new Date(`${dateString}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 2);
  return date.toISOString().slice(0, 10);
}

function displayDate(value) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

export default async (request) => {
  // Netlify Scheduled Functions executa esta função conforme o cron e fornece next_run no corpo.
  await request.json().catch(() => ({}));
  const { SUPABASE_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.error('Variáveis de ambiente do envio de notificações incompletas.');
    return new Response('Configuração incompleta.', { status: 500 });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:admin@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const targetDate = datePlusTwoDays(saoPauloDate());
  const { data: designacoes, error: designacoesError } = await supabase
    .from('designacoes')
    .select('data,categoria,funcao,participante')
    .eq('data', targetDate);
  if (designacoesError) throw designacoesError;
  if (!designacoes?.length) return new Response(`Nenhuma designação para ${targetDate}.`);

  const grouped = new Map();
  for (const item of designacoes) {
    const key = normalize(item.participante);
    if (!key) continue;
    if (!grouped.has(key)) grouped.set(key, { name: item.participante, roles: [] });
    grouped.get(key).roles.push(`${item.categoria}: ${item.funcao}`);
  }

  const { data: subscriptions, error: subscriptionsError } = await supabase
    .from('push_subscriptions')
    .select('id,participant_name,participant_key,endpoint,subscription');
  if (subscriptionsError) throw subscriptionsError;
  if (!subscriptions?.length) return new Response('Não há aparelhos inscritos.');

  const matched = subscriptions.filter(item => grouped.has(item.participant_key));
  const keys = matched.map(item => `${targetDate}:${item.participant_key}:${item.endpoint}`);
  if (!keys.length) return new Response('Nenhum participante inscrito corresponde às designações.');

  const { data: sentRows, error: sentError } = await supabase
    .from('notifications_sent')
    .select('notification_key')
    .in('notification_key', keys);
  if (sentError) throw sentError;
  const sent = new Set((sentRows || []).map(row => row.notification_key));

  let delivered = 0;
  for (const sub of matched) {
    const notificationKey = `${targetDate}:${sub.participant_key}:${sub.endpoint}`;
    if (sent.has(notificationKey)) continue;
    const person = grouped.get(sub.participant_key);
    const roles = [...new Set(person.roles)];
    const body = `Daqui a dois dias (${displayDate(targetDate)}): ${roles.join(' · ')}. Confira os detalhes no aplicativo.`;
    try {
      await webpush.sendNotification(sub.subscription, JSON.stringify({
        title: 'Lembrete de designação',
        body,
        url: '/',
        tag: `designacao-${targetDate}-${sub.participant_key}`
      }));
      const { error: logError } = await supabase.from('notifications_sent').insert({ notification_key: notificationKey });
      if (logError) throw logError;
      delivered += 1;
    } catch (error) {
      const status = error.statusCode || error.status;
      if (status === 404 || status === 410) {
        await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      } else {
        console.error(`Falha ao enviar notificação para ${sub.participant_name}:`, error);
      }
    }
  }

  return new Response(`Notificações enviadas: ${delivered}. Data da designação: ${targetDate}.`);
};
