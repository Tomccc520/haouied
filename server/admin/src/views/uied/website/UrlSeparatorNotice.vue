<!--
/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */
-->
<template>
    <el-alert
        v-if="warnings.length"
        class="mt-2"
        type="warning"
        :closable="false"
        :title="`有 ${warnings.length} 条网址可能把 HTML 转义符当成了参数名。请核对后再保存或导入。`"
    >
        <div v-for="item in warnings" :key="item.start" class="url-comparison">
            <div v-for="(pair, i) in item.parameters" :key="i">
                参数名 <code>{{ pair.before }}</code> → <code>{{ pair.after }}</code>
            </div>
            <div>原值 <code>{{ item.original }}</code></div>
            <div>建议 <code>{{ item.suggested }}</code></div>
            <el-button size="small" :disabled="disabled" @click="accept(item)">
                仅替换此条输入
            </el-button>
        </div>
    </el-alert>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { previewImportUrls, previewWebsiteUrl } from '../../../../../../scripts/website-url.mjs'

const props = defineProps<{ modelValue: string; batch?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>()

/** 即时预览原文，不发送网址，批量输入保留每个异常项的位置。 */
const warnings = computed(() => {
    if (props.batch) return previewImportUrls(props.modelValue)
    const result = previewWebsiteUrl(props.modelValue)
    return result ? [{ ...result, start: 0 }] : []
})

/** 仅在原输入仍相同时替换这一项，保存和导入继续由用户单独触发。 */
function accept(item: { start: number; original: string; suggested: string }) {
    const { start, original, suggested } = item
    const value = props.modelValue
    if (props.disabled || value.slice(start, start + original.length) !== original) return
    emit('update:modelValue', value.slice(0, start) + suggested + value.slice(start + original.length))
}
</script>

<style scoped>
.url-comparison {
    overflow-wrap: anywhere;
    margin: 8px 0;
    line-height: 1.65;
}
</style>
