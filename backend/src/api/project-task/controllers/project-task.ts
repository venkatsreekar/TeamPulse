function retired(ctx: any) {
  ctx.status = 410;
  ctx.body = {
    data: null,
    error: {
      status: 410,
      name: 'GoneError',
      message: 'Project Tasks have been retired. Work is tracked through Daily Updates and Project Issues.',
    },
  };
}

export default {
  async find(ctx: any) { retired(ctx); },
  async findOne(ctx: any) { retired(ctx); },
  async create(ctx: any) { retired(ctx); },
  async update(ctx: any) { retired(ctx); },
  async cancel(ctx: any) { retired(ctx); },
};
