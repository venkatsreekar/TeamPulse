function retired(ctx: any) {
  ctx.status = 410;
  ctx.body = {
    data: null,
    error: {
      status: 410,
      name: 'GoneError',
      message: 'Task Issues have been archived. Use Project Issues instead.',
    },
  };
}

export default {
  async find(ctx: any) { retired(ctx); },
  async findOne(ctx: any) { retired(ctx); },
  async create(ctx: any) { retired(ctx); },
  async update(ctx: any) { retired(ctx); },
  async addComment(ctx: any) { retired(ctx); },
};
