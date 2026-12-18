import { errors } from '@strapi/utils';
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

    assertOnlyAllowedKeys(body, ['name'], 'Only company name can be updated');

    const name = requireNonEmptyString(body.name, 'name', { minLength: 2, maxLength: 120 });

    const updated = await strapi.documents(COMPANY_UID).update({
      documentId: company.documentId,
      data: { name },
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
