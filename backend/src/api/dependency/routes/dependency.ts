export default {
  routes: [
    {
      method: 'GET',
      path: '/dependencies',
      handler: 'dependency.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/dependencies/:documentId',
      handler: 'dependency.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/dependencies',
      handler: 'dependency.create',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'PATCH',
      path: '/dependencies/:documentId',
      handler: 'dependency.update',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
