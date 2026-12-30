function retired(ctx: any) {
  ctx.status = 410;
  ctx.body = {
    data: null,
    error: {
      status: 410,
      name: 'GoneError',
      message: 'Ownership transfer has been retired. Each workspace has a single Manager.',
    },
  };
}

export default {
  async find(ctx: any) {
    retired(ctx);
  },

  async create(ctx: any) {
    retired(ctx);
  },

  async accept(ctx: any) {
    retired(ctx);
  },

  async cancel(ctx: any) {
    retired(ctx);
  },
};
