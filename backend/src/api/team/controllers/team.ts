function retired(ctx: any) {
  ctx.status = 410;
  ctx.body = {
    data: null,
    error: {
      status: 410,
      name: 'GoneError',
      message: 'Teams management has been retired. Each workspace operates as a single implicit team.',
    },
  };
}

export default {
  async find(ctx: any) { retired(ctx); },
  async findOne(ctx: any) { retired(ctx); },
  async create(ctx: any) { retired(ctx); },
  async update(ctx: any) { retired(ctx); },
  async archive(ctx: any) { retired(ctx); },
  async updateMembers(ctx: any) { retired(ctx); },
  async updateManagers(ctx: any) { retired(ctx); },
};
