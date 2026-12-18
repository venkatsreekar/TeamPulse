export default {
  routes: [
    {
      method: 'GET',
      path: '/resources/me',
      handler: 'resource.me',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/resources',
      handler: 'resource.find',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'GET',
      path: '/resources/:documentId',
      handler: 'resource.findOne',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
