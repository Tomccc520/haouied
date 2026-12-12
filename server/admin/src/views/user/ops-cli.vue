<!--
/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */
-->
<template>
    <el-card class="ops-guide" shadow="never">
        <template #header>运营 CLI</template>
        <div class="ops-session">
            <el-tag v-if="session" :type="session.authorized ? 'success' : 'info'">
                {{ session.authorized ? '已授权' : '未授权' }}
            </el-tag>
            <span v-if="session?.authorized">本次授权预计于 {{ expiresAt }} 到期</span>
            <el-button :loading="busy" @click="refresh">刷新状态</el-button>
            <el-button v-if="session?.authorized" :disabled="busy" type="danger" plain @click="revoke">
                撤销授权
            </el-button>
        </div>

        <p>首次使用时，在项目根目录安装 CLI。</p>
        <pre>npm install -g --install-links ./scripts</pre>
        <p>运行下面的命令，浏览器会打开本站后台。核对授权码后点「确认授权」，会话有效 8 小时。</p>
        <div class="ops-command">
            <pre>{{ command }}</pre>
            <el-button @click="copyCommand">复制授权命令</el-button>
        </div>
        <p>授权后，可在对话里发出收录网址、发布文章或新建导航页的指令。</p>
    </el-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getOpsCliSession, revokeOpsCliSession } from '@/api/ops-cli'
import feedback from '@/utils/feedback'

const command = `haouied auth login --site "${window.location.origin}"`
const session = ref<{ authorized: boolean; expiresIn: number }>()
const expiresAt = ref('')
const busy = ref(false)

/** 从后台读取剩余有效时间，并换算为当前浏览器的本地时间。 */
async function refresh() {
    if (busy.value) return
    busy.value = true
    try {
        session.value = await getOpsCliSession()
        expiresAt.value = new Date(Date.now() + session.value.expiresIn * 1000).toLocaleTimeString()
    } finally {
        busy.value = false
    }
}

/** 撤销本账号的运营授权，保留后台浏览器会话。 */
async function revoke() {
    await feedback.confirm('确定撤销当前运营 CLI 授权吗？')
    if (busy.value) return
    busy.value = true
    try {
        await revokeOpsCliSession()
        session.value = { authorized: false, expiresIn: 0 }
        feedback.msgSuccess('已撤销运营 CLI 授权')
    } finally {
        busy.value = false
    }
}

/** 复制本站的授权命令。 */
async function copyCommand() {
    try {
        await navigator.clipboard.writeText(command)
        feedback.msgSuccess('已复制授权命令')
    } catch {
        feedback.msgWarning('请选中授权命令手动复制')
    }
}

onMounted(refresh)
</script>

<style scoped>
.ops-guide {
    max-width: 780px;
}
.ops-guide p {
    margin: 16px 0 8px;
    line-height: 1.6;
}
.ops-session,
.ops-command {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
}
.ops-guide pre {
    margin: 0;
    max-width: 100%;
    overflow-x: auto;
    padding: 10px 12px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
    font: 13px ui-monospace, monospace;
}
.ops-session :deep(.el-button + .el-button) {
    margin-left: 0;
}
</style>
