export default {
  routes: [
    {
      method: 'GET',
      path: '/project-tasks',
      handler: 'project-task.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/project-tasks/:documentId',
      handler: 'project-task.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/project-tasks',
      handler: 'project-task.create',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'PATCH',
      path: '/project-tasks/:documentId',
      handler: 'project-task.update',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/project-tasks/:documentId/cancel',
      handler: 'project-task.cancel',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
