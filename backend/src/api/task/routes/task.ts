export default {
  routes: [
    {
      method: 'GET',
      path: '/tasks',
      handler: 'task.find',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'GET',
      path: '/tasks/:documentId',
      handler: 'task.findOne',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'POST',
      path: '/tasks',
      handler: 'task.create',
      config: {
        policies: ['global::is-admin-or-lead'],
      },
    },
    {
      method: 'PUT',
      path: '/tasks/:documentId',
      handler: 'task.update',
      config: {
        policies: ['global::is-active-user'],
      },
    },
  ],
};
