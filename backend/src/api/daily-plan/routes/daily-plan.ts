export default {
  routes: [
    {
      method: 'GET',
      path: '/daily-plans/roster',
      handler: 'daily-plan.roster',
      config: { policies: ['global::is-company-manager'] },
    },
    {
      method: 'GET',
      path: '/daily-plans/weekly-summary',
      handler: 'daily-plan.weeklySummary',
      config: { policies: ['global::is-company-manager'] },
    },
    {
      method: 'GET',
      path: '/daily-plans/resource/:membershipDocumentId',
      handler: 'daily-plan.resourceDetail',
      config: { policies: ['global::is-company-manager'] },
    },
    {
      method: 'GET',
      path: '/daily-plans/my-day',
      handler: 'daily-plan.myDay',
      config: { policies: ['global::is-company-member'] },
    },
    {
      method: 'GET',
      path: '/daily-plans/history',
      handler: 'daily-plan.history',
      config: { policies: ['global::is-company-member'] },
    },
    {
      method: 'GET',
      path: '/daily-plans/reminders',
      handler: 'daily-plan.reminders',
      config: { policies: ['global::is-company-member'] },
    },
    {
      method: 'POST',
      path: '/daily-plans/reminders/:documentId/dismiss',
      handler: 'daily-plan.dismissReminder',
      config: { policies: ['global::is-company-member'] },
    },
    {
      method: 'POST',
      path: '/daily-plans/morning',
      handler: 'daily-plan.submitMorning',
      config: { policies: ['global::is-company-member'] },
    },
    {
      method: 'PATCH',
      path: '/daily-plans/:documentId/revise',
      handler: 'daily-plan.revisePlan',
      config: { policies: ['global::is-company-member'] },
    },
    {
      method: 'POST',
      path: '/daily-plans/:documentId/eod',
      handler: 'daily-plan.submitEod',
      config: { policies: ['global::is-company-member'] },
    },
  ],
};
