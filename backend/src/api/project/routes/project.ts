export default {
  routes: [
    {
      method: 'GET',
      path: '/projects',
      handler: 'project.find',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'GET',
      path: '/projects/:documentId',
      handler: 'project.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/projects/:documentId/tracking',
      handler: 'project.tracking',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/projects',
      handler: 'project.create',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'PATCH',
      path: '/projects/:documentId',
      handler: 'project.update',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/projects/:documentId/archive',
      handler: 'project.archive',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
