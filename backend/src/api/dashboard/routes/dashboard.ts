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
  ],
};
