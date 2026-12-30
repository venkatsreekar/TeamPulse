function retired(ctx: any) {
  ctx.status = 410;
  ctx.body = {
    data: null,
    error: {
      status: 410,
      name: 'GoneError',
      message: 'Dependencies have been retired. Report blockers using Project Issues.',
    },
  };
}

export default {
  async find(ctx: any) { retired(ctx); },
  async findOne(ctx: any) { retired(ctx); },
  async create(ctx: any) { retired(ctx); },
  async update(ctx: any) { retired(ctx); },
};
