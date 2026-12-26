import 'server-only';
import { createHash } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { hasDatabase, pool } from './db';

/** Contas só existem com banco configurado. Sem ele, o app inteiro segue funcionando sem login. */
const site = () => process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');

/** Sem segredo próprio, deriva um do endereço do banco, que já é secreto. Um passo a menos na configuração. */
const secret = () => process.env.BETTER_AUTH_SECRET
  || createHash('sha256').update(`rastro-sessao:${process.env.DATABASE_URL || process.env.POSTGRES_URL}`).digest('hex');

function create() {
  const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET } } : {};
  return betterAuth({
    appName: 'Rastro', baseURL: site(), secret: secret(), database: pool(),
    trustedOrigins: [site(), ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : [])],
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
    socialProviders: google,
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
    user: { deleteUser: { enabled: true } },
    // Limite de tentativas no banco: na memória, cada instância contaria do zero.
    rateLimit: { enabled: true, window: 60, max: 60, storage: 'database', customRules: { '/sign-in/email': { window: 300, max: 8 }, '/sign-up/email': { window: 3600, max: 5 } } },
    advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } },
    telemetry: { enabled: false },
  });
}
const holder = globalThis as unknown as { rastroAuth?: ReturnType<typeof create> };
export const auth = () => (holder.rastroAuth ??= create());

export interface SessionUser { id: string; name: string; email: string }
export async function currentUser(req: Request): Promise<SessionUser | null> {
  if (!hasDatabase()) return null;
  const s = await auth().api.getSession({ headers: req.headers });
  return s ? { id: s.user.id, name: s.user.name, email: s.user.email } : null;
}
export const isAdmin = (u: SessionUser) => (process.env.ADMIN_EMAILS ?? '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean).includes(u.email.toLowerCase());
