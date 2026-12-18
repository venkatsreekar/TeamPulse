export default {
  routes: [
    {
      method: 'GET',
      path: '/teams',
      handler: 'team.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/teams/:documentId',
      handler: 'team.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/teams',
      handler: 'team.create',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'PATCH',
      path: '/teams/:documentId',
      handler: 'team.update',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/teams/:documentId/archive',
      handler: 'team.archive',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'PUT',
      path: '/teams/:documentId/members',
      handler: 'team.updateMembers',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'PUT',
      path: '/teams/:documentId/managers',
      handler: 'team.updateManagers',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
