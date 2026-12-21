export default {
  routes: [
    {
      method: 'GET',
      path: '/issue-notifications',
      handler: 'issue-notification.find',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/issue-notifications/:documentId/read',
      handler: 'issue-notification.markRead',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/issue-notifications/read-all',
      handler: 'issue-notification.markAllRead',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
