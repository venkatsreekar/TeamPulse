export default {
  routes: [
    {
      method: 'GET',
      path: '/subscriptions/plans',
      handler: 'subscription.plans',
      config: {
        auth: false,
      },
    },
    {
      method: 'GET',
      path: '/subscriptions/current',
      handler: 'subscription.current',
      config: {
        policies: ['global::is-pending-or-active-owner'],
      },
    },
  ],
};
