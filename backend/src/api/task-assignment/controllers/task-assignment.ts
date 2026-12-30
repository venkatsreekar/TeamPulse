function retired(ctx: any) {
  ctx.status = 410;
  ctx.body = {
    data: null,
    error: {
      status: 410,
      name: 'GoneError',
      message: 'Task Assignments and Current Focus have been retired.',
    },
  };
}

export default {
  async currentWork(ctx: any) { retired(ctx); },
  async find(ctx: any) { retired(ctx); },
  async findOne(ctx: any) { retired(ctx); },
  async create(ctx: any) { retired(ctx); },
  async remove(ctx: any) { retired(ctx); },
  async setFocus(ctx: any) { retired(ctx); },
  async clearFocus(ctx: any) { retired(ctx); },
};
