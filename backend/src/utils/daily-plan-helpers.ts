import { errors } from '@strapi/utils';
import { assertValidCalendarDate } from './date';

const { ValidationError } = errors;

export const DAILY_PLAN_UID = 'api::daily-plan.daily-plan';
export const DAILY_PLAN_ITEM_UID = 'api::daily-plan-item.daily-plan-item';
export const DAILY_PLAN_REVISION_UID = 'api::daily-plan-revision.daily-plan-revision';
export const MANAGER_FOLLOW_UP_UID = 'api::manager-follow-up.manager-follow-up';
export const DAILY_REMINDER_UID = 'api::daily-reminder.daily-reminder';
export const DAILY_LOG_UID = 'api::daily-log.daily-log';
export const MEMBERSHIP_UID = 'api::company-membership.company-membership';
export const ALLOCATION_UID = 'api::project-allocation.project-allocation';
export const PROJECT_UID = 'api::project.project';
export const PROJECT_ISSUE_UID = 'api::project-issue.project-issue';

export type PlanItemOutcome = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';
export type MorningStageStatus = 'PENDING' | 'SUBMITTED' | 'LATE';
export type EodStageStatus = 'NOT_DUE' | 'AWAITING' | 'SUBMITTED' | 'LATE' | 'OVERDUE';

export function assertValidTimeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    throw new ValidationError(`Invalid IANA timezone: "${tz}"`);
  }
}

export function parseDeadlineMinutes(hhmm: string, fieldName = 'deadline'): number {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
  if (!match) {
    throw new ValidationError(`${fieldName} must be in HH:MM 24-hour format (e.g. 10:30)`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getCompanyNow(company: any, now: Date = new Date()): {
  timeZone: string;
  todayDate: string;
  hhmm: string;
  minutesSinceMidnight: number;
  morningDeadline: string;
  eodDeadline: string;
  morningDeadlineMinutes: number;
  eodDeadlineMinutes: number;
} {
  const rawTz = String(company?.timezone || 'Asia/Kolkata').trim() || 'Asia/Kolkata';
  let timeZone = 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: rawTz }).format(now);
    timeZone = rawTz;
  } catch {
    timeZone = 'Asia/Kolkata';
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const getPart = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const todayDate = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
  const hourNum = Number(getPart('hour')) % 24;
  const minNum = Number(getPart('minute'));
  const hhmm = `${String(hourNum).padStart(2, '0')}:${String(minNum).padStart(2, '0')}`;

  const morningDeadline = String(company?.morningPlanDeadline || '10:30');
  const eodDeadline = String(company?.eodReportDeadline || '18:30');
  let morningDeadlineMinutes = 10 * 60 + 30;
  let eodDeadlineMinutes = 18 * 60 + 30;
  try {
    morningDeadlineMinutes = parseDeadlineMinutes(morningDeadline);
  } catch {
    // keep default
  }
  try {
    eodDeadlineMinutes = parseDeadlineMinutes(eodDeadline);
  } catch {
    // keep default
  }

  return {
    timeZone,
    todayDate,
    hhmm,
    minutesSinceMidnight: hourNum * 60 + minNum,
    morningDeadline,
    eodDeadline,
    morningDeadlineMinutes,
    eodDeadlineMinutes,
  };
}

export function computeMorningStatus(
  plan: any | null,
  workingDate: string,
  companyNow: ReturnType<typeof getCompanyNow>
): MorningStageStatus {
  if (plan?.morningSubmittedAt) {
    return plan.morningOnTime === false ? 'LATE' : 'SUBMITTED';
  }
  if (workingDate < companyNow.todayDate) {
    return 'PENDING';
  }
  return 'PENDING';
}

export function computeEodStatus(
  plan: any | null,
  workingDate: string,
  companyNow: ReturnType<typeof getCompanyNow>
): EodStageStatus {
  if (plan?.eodSubmittedAt) {
    return plan.eodOnTime === false ? 'LATE' : 'SUBMITTED';
  }
  if (workingDate > companyNow.todayDate) {
    return 'NOT_DUE';
  }
  if (workingDate < companyNow.todayDate) {
    return 'OVERDUE';
  }
  if (companyNow.minutesSinceMidnight > companyNow.eodDeadlineMinutes) {
    return 'OVERDUE';
  }
  if (plan?.morningSubmittedAt) {
    return 'AWAITING';
  }
  return 'NOT_DUE';
}

export function computeOverallOutcome(items: any[]): PlanItemOutcome {
  if (!Array.isArray(items) || items.length === 0) return 'NOT_STARTED';
  const outcomes = items.map((i) => String(i.outcome || 'NOT_STARTED'));
  if (outcomes.includes('BLOCKED')) return 'BLOCKED';
  if (outcomes.every((o) => o === 'COMPLETED')) return 'COMPLETED';
  if (outcomes.some((o) => o === 'IN_PROGRESS' || o === 'COMPLETED')) return 'IN_PROGRESS';
  return 'NOT_STARTED';
}

export function getMondaySundayWeekBounds(rawWeekStart?: string, fallbackDate?: string): {
  weekStart: string;
  weekEnd: string;
  dates: string[];
} {
  const anchorStr = rawWeekStart
    ? assertValidCalendarDate(rawWeekStart)
    : assertValidCalendarDate(fallbackDate || getCompanyNow(null).todayDate);
  const [y, m, d] = anchorStr.split('-').map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = anchor.getUTCDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(Date.UTC(y, m - 1, d + diffToMonday));

  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(monday.getTime() + i * 86400000);
    dates.push(dt.toISOString().slice(0, 10));
  }
  return {
    weekStart: dates[0],
    weekEnd: dates[6],
    dates,
  };
}

export async function evaluateRemindersForCompany(
  strapi: any,
  company: any,
  workingDate: string
): Promise<{ created: number; completed: number }> {
  const companyNow = getCompanyNow(company);
  if (workingDate > companyNow.todayDate) {
    return { created: 0, completed: 0 };
  }

  const isPastDate = workingDate < companyNow.todayDate;
  const morningDue =
    isPastDate || companyNow.minutesSinceMidnight > companyNow.morningDeadlineMinutes;
  const eodDue = isPastDate || companyNow.minutesSinceMidnight > companyNow.eodDeadlineMinutes;

  if (!morningDue && !eodDue) {
    return { created: 0, completed: 0 };
  }

  const [resources, plans, existingReminders] = await Promise.all([
    strapi.db.query(MEMBERSHIP_UID).findMany({
      where: {
        company: { id: company.id },
        membershipType: 'RESOURCE',
        status: 'ACTIVE',
      },
    }),
    strapi.db.query(DAILY_PLAN_UID).findMany({
      where: {
        company: { id: company.id },
        workingDate,
      },
      populate: { resourceMembership: true },
    }),
    strapi.db.query(DAILY_REMINDER_UID).findMany({
      where: {
        company: { id: company.id },
        workingDate,
      },
      populate: { resourceMembership: true },
    }),
  ]);

  const planByMembershipId = new Map<number, any>();
  for (const p of plans as any[]) {
    if (p.resourceMembership?.id) {
      planByMembershipId.set(Number(p.resourceMembership.id), p);
    }
  }

  const reminderByKey = new Map<string, any>();
  for (const r of existingReminders as any[]) {
    if (r.uniqueKey) {
      reminderByKey.set(String(r.uniqueKey), r);
    }
  }

  let created = 0;
  let completed = 0;
  const nowIso = new Date().toISOString();

  for (const res of resources as any[]) {
    const plan = planByMembershipId.get(Number(res.id)) ?? null;
    const morningKey = `${company.id}:${res.id}:${workingDate}:MORNING_PLAN`;
    const eodKey = `${company.id}:${res.id}:${workingDate}:EOD_REPORT`;

    const existingMorning = reminderByKey.get(morningKey);
    if (plan?.morningSubmittedAt) {
      if (existingMorning && existingMorning.deliveryStatus === 'IN_APP_SENT') {
        await strapi.documents(DAILY_REMINDER_UID).update({
          documentId: existingMorning.documentId,
          data: { deliveryStatus: 'COMPLETED' },
        });
        completed += 1;
      }
    } else if (morningDue && !existingMorning) {
      try {
        await strapi.documents(DAILY_REMINDER_UID).create({
          data: {
            company: company.id,
            resourceMembership: res.id,
            workingDate,
            reminderType: 'MORNING_PLAN',
            uniqueKey: morningKey,
            title: `Work Plan due (${workingDate})`,
            message: `Your Work Plan for ${workingDate} has passed the ${companyNow.morningDeadline} (${companyNow.timeZone}) deadline. Please submit what you plan to work on today.`,
            linkHref: `/resource/daily-updates?date=${workingDate}&stage=morning`,
            sentAt: nowIso,
            deliveryStatus: 'IN_APP_SENT',
          },
        });
        created += 1;
      } catch {
        // Ignore concurrent duplicate
      }
    }

    const existingEod = reminderByKey.get(eodKey);
    if (plan?.eodSubmittedAt) {
      if (existingEod && existingEod.deliveryStatus === 'IN_APP_SENT') {
        await strapi.documents(DAILY_REMINDER_UID).update({
          documentId: existingEod.documentId,
          data: { deliveryStatus: 'COMPLETED' },
        });
        completed += 1;
      }
    } else if (plan?.morningSubmittedAt && eodDue && !existingEod) {
      try {
        await strapi.documents(DAILY_REMINDER_UID).create({
          data: {
            company: company.id,
            resourceMembership: res.id,
            workingDate,
            reminderType: 'EOD_REPORT',
            uniqueKey: eodKey,
            title: `End-of-Day Report due (${workingDate})`,
            message: `Your Work Plan for ${workingDate} is submitted, and the End-of-Day Report (${companyNow.eodDeadline} ${companyNow.timeZone}) is pending. Please record your work outcomes.`,
            linkHref: `/resource/daily-updates?date=${workingDate}&stage=eod`,
            sentAt: nowIso,
            deliveryStatus: 'IN_APP_SENT',
          },
        });
        created += 1;
      } catch {
        // Ignore concurrent duplicate
      }
    }
  }

  return { created, completed };
}
