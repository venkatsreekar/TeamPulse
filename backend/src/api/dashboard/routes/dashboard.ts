export default {
  routes: [
    {
      method: 'GET',
      path: '/dashboard/summary',
      handler: 'dashboard.summary',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'GET',
      path: '/dashboard/manager',
      handler: 'dashboard.manager',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'GET',
      path: '/dashboard/resource',
      handler: 'dashboard.resource',
      config: {
        policies: ['global::is-company-member'],
      },
    },
  ],
};
