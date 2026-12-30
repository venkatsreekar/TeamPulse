export default {
  routes: [
    {
      method: 'GET',
      path: '/kb-articles',
      handler: 'kb-article.find',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'GET',
      path: '/kb-articles/:documentId',
      handler: 'kb-article.findOne',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/kb-articles',
      handler: 'kb-article.create',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'PATCH',
      path: '/kb-articles/:documentId',
      handler: 'kb-article.update',
      config: {
        policies: ['global::is-company-member'],
      },
    },
    {
      method: 'POST',
      path: '/kb-articles/:documentId/publish',
      handler: 'kb-article.publish',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'POST',
      path: '/kb-articles/:documentId/archive',
      handler: 'kb-article.archive',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
    {
      method: 'DELETE',
      path: '/kb-articles/:documentId',
      handler: 'kb-article.delete',
      config: {
        policies: ['global::is-company-manager'],
      },
    },
  ],
};
