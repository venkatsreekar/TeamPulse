export default {
  routes: [
    {
      method: 'GET',
      path: '/team-members',
      handler: 'team-member.find',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'GET',
      path: '/team-members/:id',
      handler: 'team-member.findOne',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'POST',
      path: '/team-members',
      handler: 'team-member.create',
      config: {
        policies: ['global::is-admin'],
      },
    },
    {
      method: 'PATCH',
      path: '/team-members/:id/activate',
      handler: 'team-member.activate',
      config: {
        policies: ['global::is-admin'],
      },
    },
    {
      method: 'PATCH',
      path: '/team-members/:id/deactivate',
      handler: 'team-member.deactivate',
      config: {
        policies: ['global::is-admin'],
      },
    },
    {
      method: 'PATCH',
      path: '/team-members/:id/role',
      handler: 'team-member.updateRole',
      config: {
        policies: ['global::is-admin'],
      },
    },
  ],
};
