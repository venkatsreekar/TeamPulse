export default {
  routes: [
    {
      method: 'GET',
      path: '/company/members',
      handler: 'company-membership.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/company/members/:documentId',
      handler: 'company-membership.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/company/members',
      handler: 'company-membership.create',
      config: {
        policies: ['global::is-primary-owner'],
      },
    },
    {
      method: 'PATCH',
      path: '/company/members/:documentId/status',
      handler: 'company-membership.updateStatus',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'DELETE',
      path: '/company/members/:documentId',
      handler: 'company-membership.remove',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
