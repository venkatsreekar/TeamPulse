import { errors } from '@strapi/utils';

const { NotFoundError } = errors;

const NOTIF_UID = 'api::issue-notification.issue-notification';

function sanitizeNotification(n: any) {
  return {
    documentId: n.documentId ?? null,
    eventType: String(n.eventType ?? 'ISSUE_REPORTED'),
    message: String(n.message ?? ''),
    isRead: Boolean(n.isRead),
    readAt: n.readAt ?? null,
    projectIssue: n.projectIssue
      ? {
          documentId: n.projectIssue.documentId,
          title: n.projectIssue.title,
          status: n.projectIssue.status,
          severity: n.projectIssue.severity,
          projectDocumentId: n.projectIssue.project?.documentId ?? null,
          projectName: n.projectIssue.project?.name ?? null,
          projectKey: n.projectIssue.project?.projectKey ?? null,
        }
      : null,
    issue: n.issue
      ? {
          documentId: n.issue.documentId,
          title: n.issue.title,
          status: n.issue.status,
          severity: n.issue.severity,
          projectDocumentId: n.issue.project?.documentId ?? null,
          taskDocumentId: n.issue.task?.documentId ?? null,
        }
      : null,
    createdAt: n.createdAt ?? null,
  };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    const rows = await strapi.db.query(NOTIF_UID).findMany({
      where: {
        company: { id: company.id },
        recipientMembership: { id: actorMembership.id },
      },
      populate: {
        projectIssue: {
          populate: {
            project: true,
          },
        },
        issue: {
          populate: {
            project: true,
            task: true,
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
      limit: 50,
    });

    const unreadCount = (rows as any[]).filter((r) => !r.isRead).length;

    ctx.body = {
      data: (rows as any[]).map(sanitizeNotification),
      meta: { unreadCount },
    };
  },

  async markRead(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(NOTIF_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
        recipientMembership: { id: actorMembership.id },
      },
    });
    if (!existing) {
      throw new NotFoundError('Notification not found');
    }

    const updated = await strapi.documents(NOTIF_UID).update({
      documentId: existing.documentId,
      data: {
        isRead: true,
        readAt: existing.readAt ?? new Date().toISOString(),
      },
      populate: {
        projectIssue: {
          populate: {
            project: true,
          },
        },
        issue: {
          populate: {
            project: true,
            task: true,
          },
        },
      },
    });

    ctx.body = {
      data: sanitizeNotification(updated),
    };
  },

  async markAllRead(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    const unread = await strapi.db.query(NOTIF_UID).findMany({
      where: {
        company: { id: company.id },
        recipientMembership: { id: actorMembership.id },
        isRead: false,
      },
    });

    const now = new Date().toISOString();
    for (const row of unread as any[]) {
      await strapi.documents(NOTIF_UID).update({
        documentId: row.documentId,
        data: { isRead: true, readAt: now },
      });
    }

    ctx.body = {
      data: { markedCount: unread.length },
    };
  },
};
