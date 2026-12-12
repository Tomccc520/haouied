'use strict';

/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */

const BaseController = require('../baseController');
const { reqAdminIdKey } = require('../../extend/config');
const ops = require('../../util/opsCli');

class OpsCliController extends BaseController {
  /** 创建临时的浏览器授权请求。 */
  async start() {
    const { ctx, app } = this;
    const { challenge } = ctx.request.body || {};
    if (typeof challenge !== 'string' || !ops.PROOF.test(challenge)) {
      return this.result({ code: 400, status: 400, message: '设备证明格式无效' });
    }
    const data = await ops.startRequest(app.redis, challenge, ctx.ip || '');
    if (!data) return this.result({ code: 429, status: 429, message: '授权请求过多，请稍后再试' });
    this.result({ data });
  }

  /** 处理已登录后台管理员在页面上做出的决定。 */
  async decide() {
    const { ctx, app } = this;
    const { requestId, approved } = ctx.request.body || {};
    if (typeof requestId !== 'string' || !ops.REQUEST_ID.test(requestId) || typeof approved !== 'boolean') {
      return this.result({ code: 400, status: 400, message: '授权请求参数无效' });
    }
    const admin = await ops.findActiveAdmin(ctx.model.SystemAuthAdmin, ctx.session[reqAdminIdKey]);
    if (!admin) return this.result({ code: 331, status: 403, message: '后台账号不可用' });
    this.result({ data: await ops.decideRequest(app.redis, requestId, admin, approved) });
  }

  /** 为通过设备证明且已获批准的请求签发独立会话。 */
  async exchange() {
    const { ctx, app } = this;
    const { requestId, verifier } = ctx.request.body || {};
    ctx.set('Cache-Control', 'no-store');
    if (typeof requestId !== 'string' || !ops.REQUEST_ID.test(requestId)
      || typeof verifier !== 'string' || !ops.PROOF.test(verifier)) {
      return this.result({ code: 400, status: 400, message: '设备证明格式无效' });
    }
    const decision = await ops.exchangeRequest(app.redis, requestId, verifier);
    if (decision.state !== 'approved') return this.result({ data: { state: decision.state } });
    const admin = await ops.findActiveAdmin(ctx.model.SystemAuthAdmin, decision.adminId);
    if (!admin || ops.credentialVersion(admin) !== decision.version) {
      return this.result({ data: { state: 'closed' } });
    }
    this.result({ data: await ops.issueSession(app.redis, admin) });
  }

  /** 查看当前账号的运营授权状态。 */
  async session() {
    const { ctx, app } = this;
    ctx.set('Cache-Control', 'no-store');
    const admin = ctx.state.opsCli?.admin
      || await ops.findActiveAdmin(ctx.model.SystemAuthAdmin, ctx.session[reqAdminIdKey]);
    if (!admin) return this.result({ code: 331, status: 403, message: '后台账号不可用' });
    this.result({ data: await ops.sessionInfo(app.redis, admin) });
  }

  /** 撤销当前后台账号的运营 CLI 授权。 */
  async revoke() {
    const { ctx, app } = this;
    await ops.revokeSession(app.redis, ctx.session[reqAdminIdKey]);
    this.result({ data: { authorized: false } });
  }

  /** 仅允许当前运营 CLI 退出自己的授权。 */
  async logout() {
    const { ctx, app } = this;
    const session = ctx.state.opsCli;
    if (!session) return this.result({ code: 403, status: 403, message: '请使用运营 CLI 会话退出' });
    await ops.revokeSession(app.redis, session.admin.id, session.value);
    this.result({ data: { authorized: false } });
  }
}

module.exports = OpsCliController;
