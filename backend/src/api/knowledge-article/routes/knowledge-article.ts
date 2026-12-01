export default {
  routes: [
    {
      method: 'GET',
      path: '/knowledge-articles',
      handler: 'knowledge-article.find',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'GET',
      path: '/knowledge-articles/:documentId',
      handler: 'knowledge-article.findOne',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'POST',
      path: '/knowledge-articles',
      handler: 'knowledge-article.create',
      config: {
        policies: ['global::is-active-user'],
      },
    },
    {
      method: 'PUT',
      path: '/knowledge-articles/:documentId',
      handler: 'knowledge-article.update',
      config: {
        policies: ['global::is-active-user'],
      },
    },
  ],
};
