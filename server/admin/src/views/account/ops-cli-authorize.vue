<!--
/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */
-->
<template>
    <main class="authorize-page">
        <el-card class="authorize-card" shadow="never">
            <h1>授权运营 CLI</h1>
            <p v-if="!topLevel" role="status">请在浏览器独立标签页打开终端给出的授权链接。</p>
            <p v-else-if="!requestId || state === 'closed'" role="status">
                授权请求已结束。请回到终端重新发起授权。
            </p>
            <p v-else-if="state === 'approved'" role="status">授权成功。可以回到终端，授权有效 8 小时。</p>
            <p v-else-if="state === 'denied'" role="status">已取消授权，可以关闭此页面。</p>
            <template v-else>
                <p>当前后台账号 <strong>{{ user.userInfo.nickname || user.userInfo.username }}</strong></p>
                <p>请核对终端显示的授权码。授权后，CLI 可按当前账号权限收录网址、发布文章和导航页面。</p>
                <output class="authorize-code" aria-label="终端授权码">{{ requestId.slice(0, 8).toUpperCase() }}</output>
                <div class="authorize-actions">
                    <el-button :disabled="busy !== null" @click="decide(false)">取消</el-button>
                    <el-button type="primary" :loading="busy === true" :disabled="busy !== null" @click="decide(true)">确认授权</el-button>
                </div>
            </template>
        </el-card>
    </main>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { decideOpsCliAuthorization, type OpsDecision } from '@/api/ops-cli'
import useUserStore from '@/stores/modules/user'

const route = useRoute()
const user = useUserStore()
const topLevel = window.self === window.top
const requestId = computed(() => /^#[a-f0-9]{48}$/.test(route.hash) ? route.hash.slice(1) : '')
const state = ref<OpsDecision | 'pending'>('pending')
const busy = ref<boolean | null>(null)

/** 同一个浏览器标签页打开另一个请求时，恢复待授权状态。 */
function resetDecision() {
    state.value = 'pending'
}
watch(requestId, resetDecision)

/** 只有在独立页面明确点击后，才提交授权或拒绝。 */
async function decide(approved: boolean) {
    if (!topLevel || !requestId.value || busy.value !== null) return
    const id = requestId.value
    busy.value = approved
    try {
        const result = await decideOpsCliAuthorization(id, approved)
        if (id === requestId.value) state.value = result.state
    } finally {
        busy.value = null
    }
}
</script>

<style scoped>
.authorize-page {
    display: grid;
    min-height: 100vh;
    place-items: center;
    padding: 24px 16px;
    background: var(--el-fill-color-light);
}
.authorize-card {
    width: min(100%, 480px);
}
.authorize-card h1 {
    margin: 0 0 16px;
    font-size: 22px;
    font-weight: 600;
}
.authorize-card p {
    margin: 0 0 12px;
    color: var(--el-text-color-regular);
    line-height: 1.65;
}
.authorize-code {
    display: block;
    margin: 16px 0;
    padding: 12px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font: 600 20px ui-monospace, monospace;
    letter-spacing: 0.12em;
    text-align: center;
}
.authorize-actions {
    display: flex;
    justify-content: flex-end;
}
</style>
