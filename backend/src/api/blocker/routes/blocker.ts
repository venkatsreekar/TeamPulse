export default {
  routes: [
    {
      method: 'GET',
      path: '/blockers',
      handler: 'blocker.find',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'GET',
      path: '/blockers/:documentId',
      handler: 'blocker.findOne',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'POST',
      path: '/blockers',
      handler: 'blocker.create',
      config: {
        policies: ['global::is-developer'],
      },
    },
    {
      method: 'PUT',
      path: '/blockers/:documentId',
      handler: 'blocker.update',
      config: {
        policies: ['global::is-active-user'],
      },
    },
  ],
};
