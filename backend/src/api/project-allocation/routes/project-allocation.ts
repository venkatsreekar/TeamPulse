export default {
  routes: [
    {
      method: 'GET',
      path: '/project-allocations/override-audits',
      handler: 'project-allocation.overrideAudits',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'GET',
      path: '/project-allocations',
      handler: 'project-allocation.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/project-allocations/:documentId',
      handler: 'project-allocation.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/project-allocations',
      handler: 'project-allocation.create',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'PATCH',
      path: '/project-allocations/:documentId',
      handler: 'project-allocation.update',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/project-allocations/:documentId/cancel',
      handler: 'project-allocation.cancel',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
