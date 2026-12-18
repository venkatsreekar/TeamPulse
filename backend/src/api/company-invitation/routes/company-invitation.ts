export default {
  routes: [
    {
      method: 'GET',
      path: '/company/invitations/validate',
      handler: 'company-invitation.validateToken',
      config: {
        auth: false,
      },
    },
    {
      method: 'GET',
      path: '/company/invitations',
      handler: 'company-invitation.find',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/company/invitations',
      handler: 'company-invitation.create',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/company/invitations/:documentId/revoke',
      handler: 'company-invitation.revoke',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
