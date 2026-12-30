export default {
  routes: [
    {
      method: 'GET',
      path: '/company/current',
      handler: 'company.current',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'PATCH',
      path: '/company/current',
      handler: 'company.updateCurrent',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'GET',
      path: '/companies/:documentId',
      handler: 'company.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
  ],
};
