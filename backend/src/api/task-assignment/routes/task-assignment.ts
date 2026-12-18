export default {
  routes: [
    {
      method: 'GET',
      path: '/task-assignments/current-work',
      handler: 'task-assignment.currentWork',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'GET',
      path: '/task-assignments',
      handler: 'task-assignment.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/task-assignments/:documentId',
      handler: 'task-assignment.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/task-assignments',
      handler: 'task-assignment.create',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/task-assignments/:documentId/remove',
      handler: 'task-assignment.remove',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/task-assignments/:documentId/focus',
      handler: 'task-assignment.setFocus',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/task-assignments/:documentId/clear-focus',
      handler: 'task-assignment.clearFocus',
      config: {
        policies: ['global::is-company-member'],
      },
    },
  ],
};
