'use strict';

/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */

const { createHash, randomBytes } = require('node:crypto');

const REQUEST_SECONDS = 5 * 60;
const SESSION_SECONDS = 8 * 60 * 60;
const REQUEST_ID = /^[a-f0-9]{48}$/;
const PROOF = /^[a-f0-9]{64}$/;
const TOKEN_PREFIX = 'haoups.';
const TOKEN = /^haoups\.([1-9]\d{0,9})\.[a-f0-9]{64}$/;
const ACTIONS = new Set([
  'GET /api/system/ops/session',
  'POST /api/system/ops/logout',
  'GET /api/uied/category/all',
  'GET /api/uied/articleCategory/all',
  'GET /api/uied/website/list',
  'GET /api/uied/website/detail',
  'POST /api/uied/website/add',
  'POST /api/uied/website/edit',
  'POST /api/common/upload/image',
  'POST /api/uied/article/add',
  'GET /api/uied/page/detail',
  'POST /api/uied/page/add',
  'POST /api/uied/page/edit',
  'POST /api/uied/page/updateCategories',
]);

/** 识别独立的 CLI 凭据，拒绝格式有误的同类凭据进入普通会话流程。 */
function isOpsToken(token) {
  return token.startsWith(TOKEN_PREFIX);
}

/** 限制 CLI 凭据能访问的接口及 HTTP 方法。 */
function allowsOpsRequest(method, path) {
  return ACTIONS.has(`${method} ${path}`);
}

/** 计算令牌、设备证明及管理员密码状态的摘要。 */
function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

/** 读取当前仍启用的管理员，避免浏览器或权限缓存中保存的旧状态生效。 */
async function findActiveAdmin(model, id) {
  return model.findOne({
    where: { id, isDelete: 0, isDisable: 0 },
    attributes: [ 'id', 'role', 'username', 'nickname', 'password', 'salt' ],
    raw: true,
  });
}

/** 将 CLI 授权与批准时的管理员密码绑定。 */
function credentialVersion(admin) {
  return sha256(JSON.stringify([ admin.password, admin.salt ]));
}

/** 保存短期授权请求并限制同一来源创建请求的频率。 */
async function startRequest(redis, challenge, ip) {
  const rate = await redis.eval(`
    local count = redis.call('INCR', KEYS[1])
    if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
    return count
  `, 1, `backstage:haouied:ops:rate:${sha256(ip)}`);
  if (rate > 12) return null;
  const requestId = randomBytes(24).toString('hex');
  const value = JSON.stringify({ challenge, state: 'pending' });
  if (await redis.set(requestKey(requestId), value, 'EX', REQUEST_SECONDS, 'NX') !== 'OK') {
    throw new Error('无法创建运营 CLI 授权请求');
  }
  return { requestId, expiresIn: REQUEST_SECONDS, interval: 2 };
}

/** 返回用于存储浏览器授权请求的 Redis 键。 */
function requestKey(requestId) {
  return `backstage:haouied:ops:request:${requestId}`;
}

/** 原子批准或拒绝仍在等待的请求，并保留原本的过期时间。 */
async function decideRequest(redis, requestId, admin, approved) {
  const decision = approved
    ? { state: 'approved', adminId: admin.id, version: credentialVersion(admin) }
    : { state: 'denied' };
  const saved = await redis.eval(`
    local value = redis.call('GET', KEYS[1])
    if not value then return 0 end
    local remaining = redis.call('PTTL', KEYS[1])
    if remaining <= 0 then return 0 end
    local request = cjson.decode(value)
    if request.state ~= 'pending' then return 0 end
    local decision = cjson.decode(ARGV[1])
    decision.challenge = request.challenge
    redis.call('PSETEX', KEYS[1], remaining, cjson.encode(decision))
    return 1
  `, 1, requestKey(requestId), JSON.stringify(decision));
  return { state: saved === 1 ? decision.state : 'closed' };
}

/** 仅允许发起授权的设备领取一次批准或拒绝结果。 */
async function exchangeRequest(redis, requestId, verifier) {
  const result = await redis.eval(`
    local value = redis.call('GET', KEYS[1])
    if not value then return 'closed' end
    local request = cjson.decode(value)
    if request.challenge ~= ARGV[1] then return 'closed' end
    if request.state == 'pending' then return 'pending' end
    redis.call('DEL', KEYS[1])
    return value
  `, 1, requestKey(requestId), sha256(verifier));
  return result === 'pending' || result === 'closed' ? { state: result } : JSON.parse(result);
}

/** 每个后台管理员关联一个独立的运营会话。 */
function sessionKey(adminId) {
  return `backstage:haouied:ops:session:${adminId}`;
}

/** 签发固定八小时的运营会话，服务端只保存凭据摘要。 */
async function issueSession(redis, admin) {
  const token = `${TOKEN_PREFIX}${admin.id}.${randomBytes(32).toString('hex')}`;
  const data = { digest: sha256(token), version: credentialVersion(admin) };
  if (await redis.set(sessionKey(admin.id), JSON.stringify(data), 'EX', SESSION_SECONDS) !== 'OK') {
    throw new Error('无法保存运营 CLI 会话');
  }
  return { state: 'approved', token, expiresIn: SESSION_SECONDS };
}

/** 验证管理员状态、口令版本及短期会话，并返回撤销所需的会话记录。 */
async function authenticate(redis, model, token) {
  const adminId = Number(TOKEN.exec(token)?.[1]);
  if (!adminId) return null;
  const value = await redis.get(sessionKey(adminId));
  if (!value) return null;
  const session = JSON.parse(value);
  if (session.digest !== sha256(token)) return null;
  const admin = await findActiveAdmin(model, adminId);
  if (!admin || session.version !== credentialVersion(admin)) return null;
  return { admin, value };
}

/** 查询当前账号的运营会话及剩余有效时间。 */
async function sessionInfo(redis, admin) {
  const key = sessionKey(admin.id);
  const value = await redis.get(key);
  const expiresIn = value && JSON.parse(value).version === credentialVersion(admin)
    ? Math.max(0, await redis.ttl(key))
    : 0;
  return { authorized: expiresIn > 0, expiresIn };
}

/** 客户端退出仅撤销自己持有的会话，后台可撤销该账号当前会话。 */
async function revokeSession(redis, adminId, value) {
  if (!value) return redis.del(sessionKey(adminId));
  return redis.eval(`
    if redis.call('GET', KEYS[1]) == ARGV[1] then
      return redis.call('DEL', KEYS[1])
    end
    return 0
  `, 1, sessionKey(adminId), value);
}

module.exports = {
  REQUEST_ID, PROOF, isOpsToken, allowsOpsRequest, findActiveAdmin, credentialVersion,
  startRequest, decideRequest, exchangeRequest, issueSession, authenticate, sessionInfo, revokeSession,
};
