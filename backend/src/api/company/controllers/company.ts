import { errors } from '@strapi/utils';
import { assertValidTimeZone, parseDeadlineMinutes } from '../../../utils/daily-plan-helpers';
import { sanitizeCompany, sanitizeCompanyMembership } from '../../../utils/tenancy';
import { assertOnlyAllowedKeys, requireNonEmptyString, unwrapBodyData } from '../../../utils/validation';

const { NotFoundError, ValidationError } = errors;
const COMPANY_UID = 'api::company.company';

export default {
  async current(ctx: any) {
    const company = ctx.state.company;
    const membership = ctx.state.membership;

    ctx.body = {
      data: {
        company: sanitizeCompany(company),
        membership: sanitizeCompanyMembership(membership),
      },
    };
  },

  async updateCurrent(ctx: any) {
    const company = ctx.state.company;
    const body = unwrapBodyData(ctx);

    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      ['name', 'timezone', 'morningPlanDeadline', 'eodReportDeadline'],
      'Invalid company settings fields'
    );

    const updateData: Record<string, any> = {};

    if (body.name !== undefined) {
      updateData.name = requireNonEmptyString(body.name, 'name', { minLength: 2, maxLength: 120 });
    }

    if (body.timezone !== undefined) {
      const tz = requireNonEmptyString(body.timezone, 'timezone', { minLength: 2, maxLength: 64 });
      assertValidTimeZone(tz);
      updateData.timezone = tz;
    }

    const nextMorning =
      body.morningPlanDeadline !== undefined
        ? requireNonEmptyString(body.morningPlanDeadline, 'morningPlanDeadline', {
            minLength: 4,
            maxLength: 5,
          })
        : String(company.morningPlanDeadline || '10:30');
    const nextEod =
      body.eodReportDeadline !== undefined
        ? requireNonEmptyString(body.eodReportDeadline, 'eodReportDeadline', {
            minLength: 4,
            maxLength: 5,
          })
        : String(company.eodReportDeadline || '18:30');

    const morningMins = parseDeadlineMinutes(nextMorning, 'morningPlanDeadline');
    const eodMins = parseDeadlineMinutes(nextEod, 'eodReportDeadline');
    if (eodMins <= morningMins) {
      throw new ValidationError('End-of-Day deadline must be after Morning Plan deadline');
    }

    if (body.morningPlanDeadline !== undefined) {
      updateData.morningPlanDeadline = nextMorning;
    }
    if (body.eodReportDeadline !== undefined) {
      updateData.eodReportDeadline = nextEod;
    }

    const updated = await strapi.documents(COMPANY_UID).update({
      documentId: company.documentId,
      data: updateData,
    });

    ctx.body = {
      data: sanitizeCompany(updated),
    };
  },

  async findOne(ctx: any) {
    const currentCompany = ctx.state.company;
    const requestedDocId = String(ctx.params.documentId || '').trim();

    if (!requestedDocId || requestedDocId !== currentCompany.documentId) {
      throw new NotFoundError('Company not found');
    }

    ctx.body = {
      data: sanitizeCompany(currentCompany),
    };
  },
};
