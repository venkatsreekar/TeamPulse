export default {
  routes: [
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
