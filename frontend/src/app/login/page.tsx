import Link from 'next/link';
import { redirect } from 'next/navigation';
import { TeamPulseLogo } from '@/components/Icons';
import LoginPulseBackdrop from '@/components/LoginPulseBackdrop';
import { getServerSessionUser } from '@/lib/auth';
import { getDefaultPostAuthRoute } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getServerSessionUser();
  if (user) {
    redirect(getDefaultPostAuthRoute(user));
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#eef3fb] via-[#e4ecf8] to-[#dae5f6] px-4 py-10 text-slate-900">
      <LoginPulseBackdrop />
      <div className="relative z-10 w-full max-w-2xl rounded-[28px] border border-white/80 bg-white/75 p-8 shadow-[0_24px_60px_-16px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:p-10">
        <div className="flex items-center gap-3">
          <TeamPulseLogo className="h-10 w-10" />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">TeamPulse 2.0</h1>
            <p className="text-sm text-slate-500">Choose your authentication portal</p>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Link
            href="/manager/login"
            className="group rounded-2xl border border-blue-200/80 bg-white/80 p-5 transition hover:border-blue-500 hover:shadow-md"
          >
            <span className="inline-block rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
              Leadership
            </span>
            <h2 className="mt-3 text-base font-bold text-slate-900 group-hover:text-blue-700">
              Manager Portal
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              For Primary Owners and Managers. Create a company workspace or sign in to manage your organization.
            </p>
          </Link>

          <Link
            href="/resource/login"
            className="group rounded-2xl border border-slate-200/90 bg-white/80 p-5 transition hover:border-blue-500 hover:shadow-md"
          >
            <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Team Member
            </span>
            <h2 className="mt-3 text-base font-bold text-slate-900 group-hover:text-blue-700">
              Resource Portal
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              For invited company Resources. Sign in or accept your company invitation token.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}
