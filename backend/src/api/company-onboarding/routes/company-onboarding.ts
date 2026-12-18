export default {
  routes: [
    {
      method: 'POST',
      path: '/onboarding/manager-signup',
      handler: 'company-onboarding.managerSignup',
      config: {
        auth: false,
      },
    },
    {
      method: 'POST',
      path: '/onboarding/resource-signup',
      handler: 'company-onboarding.resourceSignup',
      config: {
        auth: false,
      },
    },
    {
      method: 'POST',
      path: '/onboarding/manager-invite-signup',
      handler: 'company-onboarding.managerInviteSignup',
      config: {
        auth: false,
      },
    },
    {
      method: 'POST',
      path: '/onboarding/select-plan',
      handler: 'company-onboarding.selectPlan',
      config: {
        policies: ['global::is-pending-or-active-owner'],
      },
    },
    {
      method: 'POST',
      path: '/onboarding/checkout',
      handler: 'company-onboarding.checkout',
      config: {
        policies: ['global::is-pending-or-active-owner'],
      },
    },
  ],
};
