export default {
  routes: [
    {
      method: 'GET',
      path: '/daily-updates',
      handler: 'daily-update.find',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'GET',
      path: '/daily-updates/:documentId',
      handler: 'daily-update.findOne',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'POST',
      path: '/daily-updates',
      handler: 'daily-update.create',
      config: {
        policies: ['global::is-developer'],
      },
    },
    {
      method: 'PUT',
      path: '/daily-updates/:documentId',
      handler: 'daily-update.update',
      config: {
        policies: ['global::is-developer'],
      },
    },
  ],
};
