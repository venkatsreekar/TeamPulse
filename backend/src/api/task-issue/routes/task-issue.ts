export default {
  routes: [
    {
      method: 'GET',
      path: '/task-issues',
      handler: 'task-issue.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/task-issues/:documentId',
      handler: 'task-issue.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/task-issues',
      handler: 'task-issue.create',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'PATCH',
      path: '/task-issues/:documentId',
      handler: 'task-issue.update',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/task-issues/:documentId/comments',
      handler: 'task-issue.addComment',
      config: {
        policies: ['global::is-company-member'],
      },
    },
  ],
};
