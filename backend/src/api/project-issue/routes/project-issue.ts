export default {
  routes: [
    {
      method: 'GET',
      path: '/project-issues',
      handler: 'project-issue.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/project-issues/:documentId',
      handler: 'project-issue.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/project-issues',
      handler: 'project-issue.create',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'PATCH',
      path: '/project-issues/:documentId',
      handler: 'project-issue.update',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/project-issues/:documentId/comments',
      handler: 'project-issue.addComment',
      config: {
        policies: ['global::is-company-member'],
      },
    },
  ],
};
