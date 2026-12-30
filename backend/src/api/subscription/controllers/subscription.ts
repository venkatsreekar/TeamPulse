function retired(ctx: any) {
  ctx.status = 410;
  ctx.body = {
    data: null,
    error: {
      status: 410,
      name: 'GoneError',
      message: 'Subscriptions and demo payments have been retired.',
    },
  };
}

export default {
  async plans(ctx: any) {
    retired(ctx);
  },

  async current(ctx: any) {
    retired(ctx);
  },
};
