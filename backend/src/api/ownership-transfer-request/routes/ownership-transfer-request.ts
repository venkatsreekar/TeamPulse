export default {
  routes: [
    {
      method: 'GET',
      path: '/company/ownership-transfers',
      handler: 'ownership-transfer-request.find',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/company/ownership-transfers',
      handler: 'ownership-transfer-request.create',
      config: {
        policies: ['global::is-primary-owner'],
      },
    },
    {
      method: 'POST',
      path: '/company/ownership-transfers/:documentId/cancel',
      handler: 'ownership-transfer-request.cancel',
      config: {
        policies: ['global::is-primary-owner'],
      },
    },
    {
      method: 'POST',
      path: '/company/ownership-transfers/:documentId/accept',
      handler: 'ownership-transfer-request.accept',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
