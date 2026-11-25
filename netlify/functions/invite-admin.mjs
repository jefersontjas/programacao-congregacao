
import { createClient } from '@supabase/supabase-js';

const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

const reply = (statusCode, body) =>
  new Response(JSON.stringify(body), { status: statusCode, headers });

export default async (request) => {
  if (request.method !== 'POST') {
    return reply(405, { error: 'Método não permitido.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return reply(500, { error: 'A função ainda não foi configurada no Netlify.' });
  }

  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

  if (!token) {
    return reply(401, { error: 'Faça login como administrador para continuar.' });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: 'Dados do convite inválidos.' });
  }

  const email = typeof body.email === 'string'
    ? body.email.trim().toLowerCase()
    : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply(400, { error: 'Informe um endereço de e-mail válido.' });
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: userData, error: userError } =
    await adminClient.auth.getUser(token);

  if (userError || !userData?.user) {
    return reply(401, { error: 'Sua sessão não é válida. Entre novamente.' });
  }

  const { data: adminRow, error: adminCheckError } = await adminClient
    .from('administradores')
    .select('usuario_id')
    .eq('usuario_id', userData.user.id)
    .maybeSingle();

  if (adminCheckError || !adminRow) {
    return reply(403, {
      error: 'Somente administradores cadastrados podem convidar outras pessoas.'
    });
  }

  const { data: inviteData, error: inviteError } =
    await adminClient.auth.admin.inviteUserByEmail(email);

  if (inviteError) {
    return reply(400, {
      error: inviteError.message || 'O Supabase não conseguiu enviar o convite.'
    });
  }

  const invitedUserId = inviteData?.user?.id;

  if (!invitedUserId) {
    return reply(500, {
      error: 'O convite foi processado, mas não foi possível confirmar o usuário criado.'
    });
  }

  const { error: insertError } = await adminClient
    .from('administradores')
    .upsert({ usuario_id: invitedUserId }, { onConflict: 'usuario_id' });

  if (insertError) {
    return reply(500, {
      error: 'O convite foi enviado, mas não foi possível cadastrar a permissão de administrador. Verifique a tabela administradores.'
    });
  }

  return reply(200, {
    message: `Convite enviado para ${email}. A pessoa deve abrir o e-mail e concluir o cadastro antes de entrar no aplicativo.`
  });
};
