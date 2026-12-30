export default {
  routes: [
    {
      method: 'GET',
      path: '/daily-logs',
      handler: 'daily-log.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/daily-logs/missing',
      handler: 'daily-log.missing',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'GET',
      path: '/daily-logs/:documentId',
      handler: 'daily-log.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/daily-logs',
      handler: 'daily-log.create',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'PATCH',
      path: '/daily-logs/:documentId',
      handler: 'daily-log.update',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/daily-logs/:documentId/submit',
      handler: 'daily-log.submit',
      config: {
        policies: ['global::is-company-member'],
      },
    },
  ],
};
