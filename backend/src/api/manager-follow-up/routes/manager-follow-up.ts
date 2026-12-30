export default {
  routes: [
    {
      method: 'GET',
      path: '/manager-follow-ups',
      handler: 'manager-follow-up.find',
      config: { policies: ['global::is-company-manager'] },
    },
    {
      method: 'POST',
      path: '/manager-follow-ups',
      handler: 'manager-follow-up.create',
      config: { policies: ['global::is-company-manager'] },
    },
    {
      method: 'PATCH',
      path: '/manager-follow-ups/:documentId',
      handler: 'manager-follow-up.update',
      config: { policies: ['global::is-company-manager'] },
    },
  ],
};
