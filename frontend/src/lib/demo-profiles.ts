import type { AppRoleName } from '@/types/teampulse';

export type DemoProfileKey = 'admin' | 'lead' | 'dev1' | 'dev2';

export interface PublicDemoProfile {
  key: DemoProfileKey;
  displayName: string;
  email: string;
  role: AppRoleName;
}

interface InternalDemoProfile extends PublicDemoProfile {
  envPasswordKey: string;
  envEmailKey?: string;
}

const DEMO_PROFILE_DEFINITIONS: readonly InternalDemoProfile[] = [
  {
    key: 'admin',
    displayName: 'System Admin',
    email: 'admin@teampulse.local',
    role: 'Admin',
    envEmailKey: 'DEMO_ADMIN_EMAIL',
    envPasswordKey: 'DEMO_ADMIN_PASSWORD',
  },
  {
    key: 'lead',
    displayName: 'Priya Nair',
    email: 'lead@teampulse.local',
    role: 'Team Lead',
    envEmailKey: 'DEMO_LEAD_EMAIL',
    envPasswordKey: 'DEMO_LEAD_PASSWORD',
  },
  {
    key: 'dev1',
    displayName: 'Arjun Mehta',
    email: 'dev1@teampulse.local',
    role: 'Developer',
    envEmailKey: 'DEMO_DEV1_EMAIL',
    envPasswordKey: 'DEMO_DEV1_PASSWORD',
  },
  {
    key: 'dev2',
    displayName: 'Sneha Rao',
    email: 'dev2@teampulse.local',
    role: 'Developer',
    envEmailKey: 'DEMO_DEV2_EMAIL',
    envPasswordKey: 'DEMO_DEV2_PASSWORD',
  },
];

export function isDemoQuickLoginEnabled(): boolean {
  return process.env.ENABLE_DEMO_QUICK_LOGIN === 'true';
}

/**
 * Returns public profile tags for the /login quick-switch UI without exposing credentials.
 */
export function getAvailableDemoProfiles(): PublicDemoProfile[] {
  if (!isDemoQuickLoginEnabled()) {
    return [];
  }

  return DEMO_PROFILE_DEFINITIONS.filter((def) => Boolean(process.env[def.envPasswordKey]?.trim())).map(
    (def) => ({
      key: def.key,
      displayName: def.displayName,
      email: (def.envEmailKey && process.env[def.envEmailKey]?.trim()) || def.email,
      role: def.role,
    })
  );
}

/**
 * Resolves server-only credentials for a quick-login profile key.
 */
export function getDemoProfileCredentials(
  profileKey: string
): { email: string; password: string } | null {
  if (!isDemoQuickLoginEnabled()) {
    return null;
  }

  const def = DEMO_PROFILE_DEFINITIONS.find((item) => item.key === profileKey);
  if (!def) return null;

  const password = process.env[def.envPasswordKey];
  if (!password) return null;

  const email = (def.envEmailKey && process.env[def.envEmailKey]?.trim()) || def.email;
  return { email, password };
}
