/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */

import request from '@/utils/request'

export type OpsDecision = 'approved' | 'denied' | 'closed'

/** 提交管理员对浏览器授权请求的决定。 */
export function decideOpsCliAuthorization(requestId: string, approved: boolean) {
    return request.post<{ state: OpsDecision }>({
        url: '/system/ops/browser/decide',
        params: { requestId, approved }
    })
}

/** 读取当前管理员运营会话的剩余时间。 */
export function getOpsCliSession() {
    return request.get<{ authorized: boolean; expiresIn: number }>({
        url: '/system/ops/session'
    })
}

/** 立即撤销当前管理员的运营会话。 */
export function revokeOpsCliSession() {
    return request.post<{ authorized: boolean }>({
        url: '/system/ops/revoke',
        params: {}
    })
}
