<!--
/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-02-16
 */
-->
<template>
    <div class="website-edit" v-loading="pageLoading">
        <el-card class="!border-none" shadow="never">
            <template #header>
                <div class="flex items-center justify-between">
                    <span class="text-lg font-medium">{{ isEdit ? '编辑网站' : '添加网站' }}</span>
                    <el-button @click="handleBack">
                        <icon name="el-icon-ArrowLeft" />
                        返回列表
                    </el-button>
                </div>
            </template>

            <el-tabs v-model="activeTab" class="website-edit-tabs">
                <!-- 基础信息 -->
                <el-tab-pane label="基础信息" name="basic">
                    <el-alert
                        title="提示：发布需填写名称/URL/分类；为避免保存失败，超长字段会在保存时自动截断到系统允许长度。"
                        type="info"
                        :closable="false"
                        class="mb-4"
                    />
                    <el-form
                        ref="editFormRef"
                        :model="editData"
                        :rules="editRules"
                        label-width="100px"
                        class="form-max-800"
                    >
                        <el-form-item label="网站名称" prop="name">
                            <el-input
                                v-model="editData.name"
                                placeholder="请输入网站名称"
                                maxlength="200"
                                show-word-limit
                            />
                        </el-form-item>
                        <el-form-item label="网站URL" prop="url">
                            <div class="website-url-tools">
                                <el-input
                                    v-model="editData.url"
                                    placeholder="请输入网站URL"
                                    maxlength="500"
                                    show-word-limit
                                    @blur="handleCheckDuplicateUrl(false)"
                                />
                                <el-button :loading="fetchingSeo" @click="handleFetchSeo(false)">
                                    获取网站信息
                                </el-button>
                                <el-button
                                    :loading="fetchingSeo"
                                    type="primary"
                                    plain
                                    @click="handleFetchSeo(true)"
                                >
                                    覆盖填充
                                </el-button>
                            </div>
                            <div class="website-url-tools__tip">
                                获取标题、简介、关键词、标签与 favicon。默认仅填充空字段；“覆盖填充”会覆盖已有值。
                            </div>
                            <UrlSeparatorNotice v-model="editData.url" :disabled="submitLoading" />
                            <el-alert
                                v-if="duplicateUrlInfo"
                                class="mt-2"
                                type="warning"
                                :closable="false"
                            >
                                <template #title>
                                    检测到重复网址：ID {{ duplicateUrlInfo.id }} / {{ duplicateUrlInfo.name }}
                                </template>
                                当前已存在网址：{{ duplicateUrlInfo.url }}。系统仅提醒，不阻止继续创建。
                            </el-alert>
                        </el-form-item>
                        <el-form-item label="所属分类" prop="categoryIds">
                            <el-select
                                v-model="editData.categoryIds"
                                placeholder="请选择分类（可多选）"
                                multiple
                                filterable
                                clearable
                                default-first-option
                                :filter-method="handleCategoryFilter"
                                @visible-change="handleCategorySelectVisibleChange"
                                class="w-100"
                            >
                                <el-option
                                    v-for="item in filteredCategoryOptions"
                                    :key="item.id"
                                    :label="item.label"
                                    :value="item.id"
                                />
                            </el-select>
                            <div class="website-url-tools__tip">
                                可按分类名/层级路径/slug 搜索；支持多选，第一项会作为主分类用于默认展示。
                            </div>
                        </el-form-item>
                        <el-form-item label="网站描述">
                            <el-input
                                v-model="editData.description"
                                type="textarea"
                                :rows="3"
                                placeholder="请输入网站描述"
                            />
                        </el-form-item>
                        <div>
                                <el-form-item label="固定链接">
                                    <el-input
                                        v-model="editData.slug"
                                        placeholder="留空自动生成，用于详情页URL"
                                        maxlength="200"
                                        show-word-limit
                                    >
                                        <template #prepend>/website/</template>
                                    </el-input>
                                </el-form-item>
                                <el-form-item v-if="hasSeoPreview" label="抓取预览">
                                    <div class="seo-fetch-preview">
                                        <div class="seo-fetch-preview__head">
                                            <div class="seo-fetch-preview__title">
                                                {{ seoPreview.title || '未抓取到标题' }}
                                            </div>
                                            <el-image
                                                v-if="seoPreview.favicon"
                                                :src="seoPreview.favicon"
                                                fit="contain"
                                                class="seo-fetch-preview__favicon"
                                            />
                                        </div>
                                        <div class="seo-fetch-preview__meta">
                                            <span v-if="seoPreview.description">
                                                简介：{{ seoPreview.description }}
                                            </span>
                                            <span v-if="seoPreview.keywords">
                                                关键词：{{ seoPreview.keywords }}
                                            </span>
                                            <span v-if="seoPreview.h1">H1：{{ seoPreview.h1 }}</span>
                                        </div>
                                    </div>
                                </el-form-item>
                                <el-form-item label="图标URL">
                                    <div class="w-100">
                                        <div class="website-icon-toolbar">
                                            <el-input
                                                v-model="editData.iconUrl"
                                                placeholder="输入图标URL或从素材中心选择"
                                                maxlength="500"
                                                show-word-limit
                                                clearable
                                            />
                                            <el-button @click="openIconPicker">
                                                <el-icon class="mr-1"><FolderOpened /></el-icon>
                                                素材中心
                                            </el-button>
                                            <el-button :loading="fetchingIcon" @click="handleFetchIcon">
                                                获取图标
                                            </el-button>
                                        </div>
                                        <div class="website-icon-preview mt-2">
                                            <template v-if="editData.iconUrl">
                                                <div class="website-icon-preview__toolbar">
                                                    <span class="dot"></span>
                                                    <span class="dot"></span>
                                                    <span class="dot"></span>
                                                    <span class="website-icon-preview__url">
                                                        {{ editData.iconUrl }}
                                                    </span>
                                                </div>
                                                <div class="website-icon-preview__body">
                                                    <div class="website-icon-preview__card">
                                                        <el-image
                                                            :src="editData.iconUrl"
                                                            class="website-icon-preview__image"
                                                            fit="contain"
                                                            :preview-src-list="[editData.iconUrl]"
                                                        />
                                                    </div>
                                                </div>
                                            </template>
                                            <div v-else class="website-icon-preview__empty">
                                                暂无图标，可手动填写 URL、从素材中心选择，或点击“获取图标”
                                            </div>
                                        </div>
                                    </div>
                                </el-form-item>
                                <el-form-item label="标签">
                                    <el-select
                                        v-model="editData.tags"
                                        multiple
                                        filterable
                                        allow-create
                                        default-first-option
                                        placeholder="输入标签后回车添加"
                                        class="w-100"
                                    />
                                </el-form-item>
                                <el-form-item label="站点权重标签">
                                    <el-select
                                        v-model="editData.weightTags"
                                        multiple
                                        filterable
                                        collapse-tags
                                        collapse-tags-tooltip
                                        placeholder="用于前台卡片透出：官方 / 推荐 / 企业认证"
                                        class="w-100"
                                    >
                                        <el-option
                                            v-for="item in WEBSITE_WEIGHT_TAG_OPTIONS"
                                            :key="item.value"
                                            :label="item.label"
                                            :value="item.value"
                                        />
                                    </el-select>
                                    <div class="website-url-tools__tip">
                                        运营可直接配置站点权重标签，前台列表卡片会透出对应标识。
                                    </div>
                                </el-form-item>
                                <el-row :gutter="16">
                                    <el-col :span="8">
                                        <el-form-item label="排序">
                                            <el-input-number
                                                v-model="editData.sortOrder"
                                                :min="0"
                                                :max="9999"
                                                class="w-100"
                                            />
                                        </el-form-item>
                                    </el-col>
                                    <el-col :span="8">
                                        <el-form-item label="状态">
                                            <el-switch
                                                v-model="editData.isActive"
                                                :active-value="1"
                                                :inactive-value="0"
                                            />
                                        </el-form-item>
                                    </el-col>
                                    <el-col :span="8">
                                        <el-form-item label="置顶">
                                            <el-switch
                                                v-model="editData.isPinned"
                                                :active-value="1"
                                                :inactive-value="0"
                                            />
                                        </el-form-item>
                                    </el-col>
                                </el-row>
                        </div>
                    </el-form>
                </el-tab-pane>

                <!-- 详情页内容 -->
                <el-tab-pane label="详情页" name="detail" lazy>
                    <div class="detail-section-switch">
                        <el-radio-group v-model="detailEditSection" size="small">
                            <el-radio-button label="content">内容与截图</el-radio-button>
                            <el-radio-button label="basic">基础与缩略图</el-radio-button>
                            <el-radio-button label="status">站点校验状态</el-radio-button>
                            <el-radio-button label="traffic">访问数据</el-radio-button>
                        </el-radio-group>
                    </div>

                    <div v-show="detailEditSection === 'basic'" class="detail-config-grid">
                        <section class="detail-config-card">
                            <div class="detail-config-card__title">缩略图预览</div>
                            <el-form :model="editData" label-width="100px">
                                <el-form-item>
                                    <template #label>
                                        <span>缩略图</span>
                                        <el-tooltip
                                            content="网站预览缩略图，支持从素材中心选择或输入URL"
                                            placement="top"
                                        >
                                            <el-icon class="tooltip-help-icon"
                                                ><QuestionFilled
                                            /></el-icon>
                                        </el-tooltip>
                                    </template>
                                    <div class="w-100">
                                        <div class="detail-thumbnail-toolbar">
                                            <el-input
                                                v-model="editData.thumbnail"
                                                placeholder="输入缩略图URL或从素材中心选择"
                                                clearable
                                            />
                                            <el-button @click="openThumbnailPicker">
                                                <el-icon class="mr-1"><FolderOpened /></el-icon>
                                                素材中心
                                            </el-button>
                                            <el-button
                                                @click="handleCaptureThumbnail"
                                                :loading="capturingThumbnail"
                                            >
                                                {{ isEdit ? '截图获取（刷新缓存）' : '截图获取' }}
                                            </el-button>
                                        </div>
                                        <div class="detail-thumbnail-preview mt-2">
                                            <template v-if="editData.thumbnail">
                                                <div class="detail-thumbnail-preview__toolbar">
                                                    <span class="dot"></span>
                                                    <span class="dot"></span>
                                                    <span class="dot"></span>
                                                    <span class="detail-thumbnail-preview__url">
                                                        {{ editData.url || 'https://example.com' }}
                                                    </span>
                                                </div>
                                                <el-image
                                                    :src="editData.thumbnail"
                                                    class="detail-thumbnail-preview__image"
                                                    fit="contain"
                                                    :preview-src-list="[editData.thumbnail]"
                                                />
                                            </template>
                                            <div v-else class="detail-thumbnail-preview__empty">
                                                暂无缩略图，建议使用「截图获取」或从素材中心选择
                                            </div>
                                        </div>
                                    </div>
                                </el-form-item>
                            </el-form>
                        </section>
                    </div>

                    <div v-show="detailEditSection === 'status'">
                        <el-divider content-position="left">站点校验状态（只读）</el-divider>
                        <el-card class="!border-none mb-4" shadow="never">
                            <el-descriptions :column="1" border size="small">
                                <el-descriptions-item label="当前状态">
                                    <el-tag :type="websiteStatusTagType">{{
                                        websiteStatusLabel
                                    }}</el-tag>
                                </el-descriptions-item>
                                <el-descriptions-item label="最后校验时间">
                                    {{ formatStatusDateTime(editData.lastCheckedAt) }}
                                </el-descriptions-item>
                                <el-descriptions-item label="状态原因">
                                    {{ editData.statusReason || '无异常原因' }}
                                </el-descriptions-item>
                            </el-descriptions>
                        </el-card>
                    </div>

                    <div v-show="detailEditSection === 'traffic'">
                        <el-divider content-position="left">访问数据（高级版）</el-divider>
                        <el-card class="!border-none mb-4" shadow="never">
                            <template #header>
                                <div class="flex items-center justify-between">
                                    <span class="font-medium">站点访问数据（手动录入）</span>
                                    <span class="text-xs text-tx-secondary">
                                        适合售卖版展示 Similarweb 风格数据，不依赖第三方付费 API
                                    </span>
                                </div>
                            </template>
                            <el-form :model="editData.trafficMetrics" label-width="130px">
                            <el-row :gutter="16">
                                <el-col :span="8">
                                    <el-form-item label="月访问量">
                                        <el-input-number
                                            v-model="editData.trafficMetrics.monthlyVisits"
                                            :min="0"
                                            :max="999999999999"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="平均访问时长(秒)">
                                        <el-input-number
                                            v-model="
                                                editData.trafficMetrics.avgVisitDurationSeconds
                                            "
                                            :min="0"
                                            :max="86400"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="每次访问页数">
                                        <el-input-number
                                            v-model="editData.trafficMetrics.pagesPerVisit"
                                            :min="0"
                                            :max="999"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="跳出率(%)">
                                        <el-input-number
                                            v-model="editData.trafficMetrics.bounceRate"
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="数据来源">
                                        <el-select
                                            v-model="editData.trafficMetrics.dataSource"
                                            class="!w-full"
                                        >
                                            <el-option label="手动录入" value="manual" />
                                            <el-option label="第三方估算" value="api" />
                                            <el-option label="运营标注" value="ops" />
                                        </el-select>
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="备注">
                                        <el-input
                                            v-model="editData.trafficMetrics.remark"
                                            maxlength="100"
                                            show-word-limit
                                            placeholder="如：2026年2月估算数据"
                                        />
                                    </el-form-item>
                                </el-col>
                            </el-row>

                            <el-divider content-position="left">来源渠道占比（%）</el-divider>
                            <el-row :gutter="16">
                                <el-col :span="8">
                                    <el-form-item label="直接访问">
                                        <el-input-number
                                            v-model="editData.trafficMetrics.sourceBreakdown.direct"
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="自然搜索">
                                        <el-input-number
                                            v-model="
                                                editData.trafficMetrics.sourceBreakdown
                                                    .organicSearch
                                            "
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="邮件">
                                        <el-input-number
                                            v-model="editData.trafficMetrics.sourceBreakdown.email"
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="外链引荐">
                                        <el-input-number
                                            v-model="
                                                editData.trafficMetrics.sourceBreakdown.referral
                                            "
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="社交媒体">
                                        <el-input-number
                                            v-model="editData.trafficMetrics.sourceBreakdown.social"
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="展示广告">
                                        <el-input-number
                                            v-model="
                                                editData.trafficMetrics.sourceBreakdown.displayAds
                                            "
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="8">
                                    <el-form-item label="其他">
                                        <el-input-number
                                            v-model="editData.trafficMetrics.sourceBreakdown.others"
                                            :min="0"
                                            :max="100"
                                            :precision="2"
                                            class="!w-full"
                                        />
                                    </el-form-item>
                                </el-col>
                            </el-row>
                            <div class="text-xs text-tx-secondary">
                                建议总和接近 100%。未填写时前端将继续显示基础站点数据。
                            </div>
                            </el-form>
                        </el-card>
                    </div>

                    <div v-show="detailEditSection === 'content'">
                        <el-divider content-position="left">详情内容（AI 辅助编辑）</el-divider>
                        <!-- AI 编辑器布局：左编辑器 + 右AI助手 -->
                        <div class="ai-editor-layout">
                        <div class="ai-editor-layout__main">
                            <div class="ai-editor-layout__mode-bar">
                                <div class="ai-editor-layout__mode-left">
                                    <el-tag v-if="isFirefoxBrowser" size="small" type="warning">
                                        Firefox 输入兼容优化已启用
                                    </el-tag>
                                    <span class="ai-editor-layout__mode-tip">
                                        {{
                                            isFirefoxBrowser
                                                ? '已对 Firefox 做组合输入兼容优化；如仍异常请把控制台报错发我继续定位'
                                                : '可视化编辑器 + AI 助手联动编辑'
                                        }}
                                    </span>
                                </div>
                                <div class="ai-editor-layout__mode-actions">
                                    <el-button link type="primary" @click="goToAiConfigPage">
                                        AI配置
                                    </el-button>
                                </div>
                            </div>

                            <div v-if="detailEditorCompatMode" class="ai-editor-layout__compat">
                                <el-input
                                    v-model="editData.detailContent"
                                    type="textarea"
                                    :rows="22"
                                    resize="none"
                                    placeholder="兼容模式：直接编辑 HTML 内容（可粘贴 AI 输出或手工调整）"
                                    class="ai-editor-layout__compat-textarea"
                                />
                                <div class="ai-editor-layout__compat-tip">
                                    当前已进入 HTML 兜底输入模式（仅在富文本异常时使用）。
                                </div>
                            </div>
                            <editor
                                v-else-if="detailEditorReady"
                                v-model="editData.detailContent"
                                :height="560"
                                mode="default"
                            />
                            <div v-else class="ai-editor-layout__placeholder">
                                {{ '切换到“详情页”后初始化编辑器...' }}
                            </div>
                        </div>
                        <aside class="ai-editor-layout__sidebar">
                            <div class="ai-chat">
                                <div class="ai-chat__header">
                                    <div>
                                        <div class="ai-chat__title">AI 写作助手</div>
                                        <div class="ai-chat__sub-title">
                                            对话式创作，输出可直接落稿
                                        </div>
                                    </div>
                                    <div class="ai-chat__header-right">
                                        <el-tag size="small" type="success">对话模式</el-tag>
                                        <el-radio-group
                                            v-model="aiOutputViewMode"
                                            size="small"
                                            class="ai-chat__view-switch"
                                        >
                                            <el-radio-button label="raw">原文</el-radio-button>
                                            <el-radio-button label="preview">预览</el-radio-button>
                                        </el-radio-group>
                                    </div>
                                </div>
                                <div class="ai-chat__shortcut">
                                    <el-button
                                        type="primary"
                                        plain
                                        size="small"
                                        :loading="aiGenerating"
                                        @click="handleAiGenerate('replace')"
                                    >
                                        生成正文
                                    </el-button>
                                    <el-button
                                        type="success"
                                        plain
                                        size="small"
                                        :loading="aiGenerating"
                                        @click="handleAiGenerate('append')"
                                    >
                                        续写正文
                                    </el-button>
                                    <el-button
                                        type="warning"
                                        size="small"
                                        :loading="aiGenerating"
                                        @click="handleAiGenerate('polish')"
                                    >
                                        润色正文
                                    </el-button>
                                    <el-button
                                        v-if="aiGenerating"
                                        type="danger"
                                        plain
                                        size="small"
                                        @click="handleStopAiGeneration"
                                    >
                                        停止生成
                                    </el-button>
                                </div>
                                <div class="ai-chat__prompt-templates">
                                    <el-tag
                                        v-for="item in aiPromptTemplates"
                                        :key="item"
                                        class="ai-chat__prompt-template"
                                        effect="plain"
                                        @click="handleUsePromptTemplate(item)"
                                    >
                                        {{ item }}
                                    </el-tag>
                                </div>
                                <div class="ai-chat__messages" ref="chatMessagesRef">
                                    <template v-if="chatMessages.length">
                                        <div
                                            v-for="item in chatMessages"
                                            :key="item.id"
                                            class="ai-chat__message"
                                            :class="
                                                item.role === 'user'
                                                    ? 'ai-chat__message--user'
                                                    : 'ai-chat__message--assistant'
                                            "
                                        >
                                            <div class="ai-chat__message-role">
                                                {{ item.role === 'user' ? '我' : 'AI' }}
                                            </div>
                                            <div class="ai-chat__message-content">
                                                <pre
                                                    v-if="aiOutputViewMode === 'raw'"
                                                    class="ai-chat__message-markdown-plain"
                                                    >{{ getChatMessageMarkdown(item) }}</pre
                                                >
                                                <div
                                                    v-else
                                                    class="ai-chat__message-markdown-preview"
                                                    v-html="renderChatMessagePreviewHtml(item)"
                                                ></div>
                                                <span v-if="item.streaming" class="ai-chat__cursor"
                                                    >|</span
                                                >
                                            </div>
                                        </div>
                                    </template>
                                    <div v-else class="ai-chat__empty">
                                        输入指令开始对话，例如：帮我写一段产品介绍。
                                    </div>
                                </div>
                                <div class="ai-chat__composer">
                                    <el-input
                                        v-model="chatPrompt"
                                        type="textarea"
                                        :autosize="{ minRows: 2, maxRows: 5 }"
                                        resize="none"
                                        :disabled="aiGenerating"
                                        placeholder="输入你的写作诉求（Shift+Enter 换行）"
                                        @keydown="handleComposerKeydown"
                                    />
                                    <div class="ai-chat__composer-meta">
                                        <span>{{ aiOutputViewModeTip }}</span>
                                        <span>{{ chatPromptLength }}/2000</span>
                                    </div>
                                    <div class="ai-chat__composer-actions">
                                        <el-button
                                            type="primary"
                                            size="small"
                                            :loading="aiGenerating"
                                            @click="handleSendChatPrompt"
                                        >
                                            发送
                                        </el-button>
                                        <el-button
                                            size="small"
                                            :disabled="!chatMessages.length || aiGenerating"
                                            @click="clearChatMessages"
                                        >
                                            清空
                                        </el-button>
                                    </div>
                                </div>
                                <div class="ai-chat__apply-bar">
                                    <div class="ai-chat__apply-title">
                                        最近输出：{{ lastGenerateModeLabel }}
                                        <el-tag v-if="aiGenerating" size="small" type="warning"
                                            >生成中</el-tag
                                        >
                                    </div>
                                    <div v-if="hasDraft" class="ai-chat__draft-preview">
                                        <div class="ai-chat__draft-preview-title">
                                            {{
                                                aiOutputViewMode === 'raw'
                                                    ? 'Markdown 原文'
                                                    : '阅读预览'
                                            }}
                                        </div>
                                        <pre
                                            v-if="aiOutputViewMode === 'raw'"
                                            class="ai-chat__draft-preview-body"
                                            >{{ aiDraftText }}</pre
                                        >
                                        <div
                                            v-else
                                            class="ai-chat__draft-preview-markdown"
                                            v-html="aiDraftPreviewHtml"
                                        ></div>
                                    </div>
                                    <el-space wrap>
                                        <el-button
                                            size="small"
                                            type="primary"
                                            :disabled="!hasDraft || aiGenerating"
                                            @click="applyAiDraft('replace')"
                                        >
                                            替换全文
                                        </el-button>
                                        <el-button
                                            size="small"
                                            type="success"
                                            :disabled="!hasDraft || aiGenerating"
                                            @click="applyAiDraft('append')"
                                        >
                                            追加全文
                                        </el-button>
                                        <el-button
                                            size="small"
                                            :disabled="!hasDraft || aiGenerating"
                                            @click="copyAiDraft"
                                        >
                                            复制输出
                                        </el-button>
                                        <el-button
                                            size="small"
                                            :disabled="!hasDraft || aiGenerating"
                                            @click="clearAiDraft"
                                        >
                                            清空
                                        </el-button>
                                    </el-space>
                                </div>
                            </div>
                        </aside>
                        </div>

                        <el-divider content-position="left">产品截图</el-divider>
                        <el-form :model="editData" label-width="100px" class="form-max-900">
                            <el-form-item>
                                <template #label>
                                    <span>产品截图</span>
                                    <el-tooltip
                                        content="从素材中心选择产品截图，将在详情页展示为图片画廊"
                                        placement="top"
                                    >
                                        <el-icon class="tooltip-help-icon"
                                            ><QuestionFilled
                                        /></el-icon>
                                    </el-tooltip>
                                </template>
                                <div class="w-100">
                                    <material-picker
                                        v-model="screenshotList"
                                        type="image"
                                        :limit="20"
                                        size="120px"
                                    />
                                </div>
                            </el-form-item>
                        </el-form>
                    </div>
                </el-tab-pane>

                <!-- SEO 设置 -->
                <el-tab-pane label="SEO" name="seo">
                    <el-form :model="editData" label-width="100px" class="form-max-800">
                        <el-form-item label="SEO 标题">
                            <el-input
                                v-model="editData.seoTitle"
                                placeholder="留空使用网站名称"
                                maxlength="100"
                                show-word-limit
                            />
                        </el-form-item>
                        <el-form-item label="SEO 描述">
                            <el-input
                                v-model="editData.seoDescription"
                                type="textarea"
                                :rows="3"
                                placeholder="留空使用网站描述"
                                maxlength="300"
                                show-word-limit
                            />
                        </el-form-item>
                        <el-form-item label="SEO 关键词">
                            <el-input
                                v-model="editData.seoKeywords"
                                placeholder="多个关键词用逗号分隔"
                                maxlength="200"
                                show-word-limit
                            />
                        </el-form-item>
                    </el-form>
                </el-tab-pane>
            </el-tabs>
        </el-card>

        <!-- 底部操作栏 -->
        <div class="website-edit-footer">
            <el-button @click="handleBack">取消</el-button>
            <el-button :loading="submitLoading" @click="handleSubmit('draft')">保存草稿</el-button>
            <el-button type="primary" :loading="submitLoading" @click="handleSubmit('publish')"
                >保存并发布</el-button
            >
        </div>

        <!-- 缩略图素材选择器（隐藏触发器模式） -->
        <material-picker
            ref="thumbnailPickerRef"
            type="image"
            :limit="1"
            hidden-upload
            @change="handleThumbnailSelect"
        />
        <!-- 图标素材选择器（隐藏触发器模式） -->
        <material-picker
            ref="iconPickerRef"
            type="image"
            :limit="1"
            hidden-upload
            @change="handleIconSelect"
        />
    </div>
</template>

<script lang="ts" setup name="uiedWebsiteEdit">
import {
    uiedWebsiteAdd,
    uiedWebsiteEdit,
    uiedWebsiteDetail,
    uiedWebsiteCheckDuplicateUrl,
    uiedCategoryAll,
    uiedAiChat,
    uiedSeoScraperFetch
} from '@/api/uied'
import configs from '@/config'
import { getToken } from '@/utils/auth'
import feedback from '@/utils/feedback'
import UrlSeparatorNotice from './UrlSeparatorNotice.vue'
import type { FormInstance, FormRules } from 'element-plus'
import { QuestionFilled, FolderOpened } from '@element-plus/icons-vue'
import {
    onBeforeRouteLeave,
    type NavigationGuardNext,
    type RouteLocationNormalized
} from 'vue-router'
import editor from '@/components/editor/index.vue'
import MaterialPicker from '@/components/material/picker.vue'

type AiGenerateMode = 'replace' | 'append' | 'polish'
type AiOutputViewMode = 'raw' | 'preview'
type ChatRole = 'user' | 'assistant'
interface ChatMessage {
    id: number
    role: ChatRole
    content: string
    streaming?: boolean
}

interface ChatStreamContextItem {
    role: 'user' | 'assistant'
    content: string
}
interface DuplicateUrlInfo {
    id: number
    name: string
    url: string
    status?: string
}

const route = useRoute()
const router = useRouter()

// 页面状态
const pageLoading = ref(false)
const submitLoading = ref(false)
const duplicateUrlChecking = ref(false)
const duplicateUrlInfo = ref<DuplicateUrlInfo | null>(null)
const lastDuplicateCheckUrl = ref('')
const activeTab = ref('basic')
const detailEditSection = ref<'basic' | 'status' | 'traffic' | 'content'>('content')
const detailEditorReady = ref(false)
const isFirefoxBrowser =
    typeof window !== 'undefined' && /firefox/i.test(window.navigator.userAgent || '')
const detailEditorCompatMode = ref(false)
const editFormRef = ref<FormInstance>()
const isEdit = computed(() => !!route.query.id)
const WEBSITE_WEIGHT_TAG_OPTIONS = [
    { label: '官方', value: 'official' },
    { label: '推荐', value: 'recommended' },
    { label: '企业认证', value: 'enterprise_verified' }
]

/**
 * 规范化权重标签键，兼容中英文别名和历史前缀。
 */
const normalizeWebsiteWeightTagKey = (value: unknown): string => {
    const raw = String(value || '').trim().toLowerCase()
    const aliasMap: Record<string, string> = {
        official: 'official',
        'weight:official': 'official',
        '官网': 'official',
        '官方': 'official',
        recommended: 'recommended',
        recommend: 'recommended',
        'weight:recommended': 'recommended',
        '推荐': 'recommended',
        enterprise_verified: 'enterprise_verified',
        enterpriseverified: 'enterprise_verified',
        enterprise: 'enterprise_verified',
        verified_enterprise: 'enterprise_verified',
        'weight:enterprise_verified': 'enterprise_verified',
        '企业认证': 'enterprise_verified'
    }
    return aliasMap[raw] || ''
}

/**
 * 拆分普通标签与站点权重标签，避免权重标签混入常规标签展示。
 */
const splitDisplayAndWeightTags = (source: unknown): { tags: string[]; weightTags: string[] } => {
    const rows = Array.isArray(source) ? source : []
    const tags: string[] = []
    const weightTags: string[] = []
    rows.forEach((item) => {
        const text = String(item || '').trim()
        if (!text) return
        const normalizedWeight = normalizeWebsiteWeightTagKey(text)
        if (normalizedWeight) {
            weightTags.push(normalizedWeight)
            return
        }
        tags.push(text)
    })
    return {
        tags: Array.from(new Set(tags)),
        weightTags: Array.from(new Set(weightTags))
    }
}

/**
 * 格式化站点状态时间（秒级/毫秒级时间戳或 ISO 字符串）。
 */
const formatStatusDateTime = (value: unknown): string => {
    if (value === null || value === undefined || value === '') return '未检测'
    const asNumber = Number(value)
    const date =
        Number.isFinite(asNumber) && asNumber > 0
            ? new Date(asNumber > 9999999999 ? asNumber : asNumber * 1000)
            : new Date(String(value))
    if (Number.isNaN(date.getTime())) return '未检测'
    const yyyy = date.getFullYear()
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const dd = String(date.getDate()).padStart(2, '0')
    const hh = String(date.getHours()).padStart(2, '0')
    const mi = String(date.getMinutes()).padStart(2, '0')
    const ss = String(date.getSeconds()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`
}

/**
 * 打开 AI 配置页（兼容旧路径与新版分组路径）
 */
const goToAiConfigPage = () => {
    const targetPath = '/system-setting/base-config/aiConfig'
    const resolved = router.resolve(targetPath)
    if (resolved?.matched?.length) {
        router.push(targetPath)
        return
    }
    router.push('/uied/aiConfig')
}

/**
 * 仅在详情页签激活后初始化富文本编辑器，避免隐藏容器下编辑器无法输入
 */
const ensureDetailEditorReady = () => {
    if (activeTab.value !== 'detail' || detailEditorReady.value) return
    detailEditorReady.value = true
    nextTick(() => {
        window.dispatchEvent(new Event('resize'))
    })
}

watch(
    activeTab,
    (tab) => {
        if (tab === 'detail') ensureDetailEditorReady()
    },
    { immediate: true }
)

watch(
    detailEditorCompatMode,
    (enabled) => {
        if (!enabled && activeTab.value === 'detail') {
            ensureDetailEditorReady()
        }
    },
    { immediate: false }
)

interface WebsiteCategoryOption {
    id: number | string
    name: string
    label: string
    slug: string
    fullPath: string
    searchText: string
}

// 分类列表
const categoryList = ref<any[]>([])
const categoryKeyword = ref('')
const categoryOptions = computed<WebsiteCategoryOption[]>(() =>
    buildCategoryOptions(categoryList.value)
)
const filteredCategoryOptions = computed<WebsiteCategoryOption[]>(() => {
    const keyword = String(categoryKeyword.value || '').trim().toLowerCase()
    if (!keyword) return categoryOptions.value
    return categoryOptions.value.filter((item) => item.searchText.includes(keyword))
})

/**
 * 构建可搜索的分类下拉选项（含父子层级缩进 + 路径 + slug），提升多分类场景检索准确性。
 */
const buildCategoryOptions = (categories: any[]): WebsiteCategoryOption[] => {
    if (!Array.isArray(categories) || categories.length === 0) return []

    const parentMap = new Map<any, any[]>()
    const nodeMap = new Map<any, any>()
    const visited = new Set<any>()
    const options: WebsiteCategoryOption[] = []

    categories.forEach((item) => {
        nodeMap.set(item.id, item)
        const parentId = item.parentId ?? null
        if (!parentMap.has(parentId)) parentMap.set(parentId, [])
        parentMap.get(parentId)?.push(item)
    })

    /**
     * 解析分类的完整层级路径（父 / 子 / 孙），用于搜索匹配。
     */
    const buildCategoryPath = (item: any): string => {
        const chain: string[] = []
        let current = item
        let guard = 0
        while (current && guard < 20) {
            const text = String(current.name || '').trim()
            if (text) chain.unshift(text)
            const parentId = current.parentId ?? null
            current = parentId !== null && parentId !== undefined ? nodeMap.get(parentId) : null
            guard += 1
        }
        return chain.join(' / ')
    }

    /**
     * 根据分类节点生成下拉项，统一附带搜索索引字段。
     */
    const buildOptionItem = (item: any, level = 0): WebsiteCategoryOption => {
        const name = String(item?.name || '').trim()
        const slug = String(item?.slug || '').trim()
        const fullPath = buildCategoryPath(item)
        const indent = level > 0 ? `${'　'.repeat(level)}└ ` : ''
        const label = `${indent}${name}`
        return {
            id: item.id,
            name,
            label,
            slug,
            fullPath,
            searchText: `${name} ${slug} ${fullPath}`.toLowerCase()
        }
    }

    const walk = (parentId: any, level = 0) => {
        const children = parentMap.get(parentId) || []
        children.forEach((item) => {
            if (visited.has(item.id)) return
            visited.add(item.id)
            options.push(buildOptionItem(item, level))
            walk(item.id, level + 1)
        })
    }

    walk(null, 0)
    walk(undefined, 0)

    categories.forEach((item) => {
        if (visited.has(item.id)) return
        const hasParent = item.parentId && nodeMap.has(item.parentId)
        options.push(buildOptionItem(item, hasParent ? 1 : 0))
    })

    return options
}

/**
 * 分类下拉搜索：支持按名称、slug、层级路径过滤。
 */
const handleCategoryFilter = (keyword: string) => {
    categoryKeyword.value = String(keyword || '').trim().toLowerCase()
}

/**
 * 分类下拉关闭时重置关键词，避免下次打开仍沿用旧筛选条件。
 */
const handleCategorySelectVisibleChange = (visible: boolean) => {
    if (!visible) categoryKeyword.value = ''
}
/**
 * 获取分类选项
 */
const getCategoryList = async () => {
    try {
        const res = await uiedCategoryAll()
        categoryList.value = res || []
    } catch (error: any) {
        feedback.msgError(error?.msg || error?.message || '获取分类列表失败')
    }
}

// 截图列表
const screenshotList = ref<string[]>([])
const fetchingSeo = ref(false)
const seoPreview = ref({
    title: '',
    description: '',
    keywords: '',
    favicon: '',
    h1: ''
})
const hasSeoPreview = computed(() =>
    Boolean(
        seoPreview.value.title ||
            seoPreview.value.description ||
            seoPreview.value.keywords ||
            seoPreview.value.favicon ||
            seoPreview.value.h1
    )
)

/**
 * 创建默认访问数据（高级版）表单对象
 */
const createDefaultTrafficMetrics = () => ({
    monthlyVisits: 0,
    avgVisitDurationSeconds: 0,
    pagesPerVisit: 0,
    bounceRate: 0,
    dataSource: 'manual',
    remark: '',
    sourceBreakdown: {
        direct: 0,
        organicSearch: 0,
        email: 0,
        referral: 0,
        social: 0,
        displayAds: 0,
        others: 0
    }
})

// 表单数据
const editData = reactive({
    id: 0,
    name: '',
    slug: '',
    url: '',
    categoryId: '' as string | number,
    categoryIds: [] as Array<string | number>,
    description: '',
    iconUrl: '',
    tags: [] as string[],
    weightTags: [] as string[],
    sortOrder: 0,
    isActive: 1,
    isPinned: 0,
    websiteStatus: 'unchecked',
    statusReason: '',
    lastCheckedAt: '',
    detailContent: '',
    thumbnail: '',
    seoTitle: '',
    seoDescription: '',
    seoKeywords: '',
    trafficMetrics: createDefaultTrafficMetrics()
})

const WEBSITE_ADD_DRAFT_STORAGE_KEY = 'uied:website:add:draft:v1'
const WEBSITE_ADD_DRAFT_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000
let websiteAddDraftSaveTimer: number | null = null
const websiteAddDraftRestoring = ref(false)

interface WebsiteAddDraftData {
    name: string
    slug: string
    url: string
    categoryId: string | number
    categoryIds: Array<string | number>
    description: string
    iconUrl: string
    tags: string[]
    weightTags: string[]
    sortOrder: number
    isActive: number
    isPinned: number
    websiteStatus: string
    statusReason: string
    lastCheckedAt: string
    detailContent: string
    thumbnail: string
    seoTitle: string
    seoDescription: string
    seoKeywords: string
    trafficMetrics: ReturnType<typeof createDefaultTrafficMetrics>
    screenshots: string[]
    activeTab: string
    detailEditSection: 'basic' | 'status' | 'traffic' | 'content'
}

interface WebsiteAddDraftPayload {
    savedAt: number
    data: WebsiteAddDraftData
}

/**
 * 生成“添加网址”草稿快照（仅用于本地自动保存）。
 */
const buildWebsiteAddDraftData = (): WebsiteAddDraftData => ({
    name: String(editData.name || ''),
    slug: String(editData.slug || ''),
    url: String(editData.url || ''),
    categoryId: editData.categoryId,
    categoryIds: Array.isArray(editData.categoryIds) ? [ ...editData.categoryIds ] : [],
    description: String(editData.description || ''),
    iconUrl: String(editData.iconUrl || ''),
    tags: Array.isArray(editData.tags) ? [ ...editData.tags ] : [],
    weightTags: Array.isArray(editData.weightTags) ? [ ...editData.weightTags ] : [],
    sortOrder: Number(editData.sortOrder || 0),
    isActive: Number(editData.isActive || 0),
    isPinned: Number(editData.isPinned || 0),
    websiteStatus: String(editData.websiteStatus || ''),
    statusReason: String(editData.statusReason || ''),
    lastCheckedAt: String(editData.lastCheckedAt || ''),
    detailContent: String(editData.detailContent || ''),
    thumbnail: String(editData.thumbnail || ''),
    seoTitle: String(editData.seoTitle || ''),
    seoDescription: String(editData.seoDescription || ''),
    seoKeywords: String(editData.seoKeywords || ''),
    trafficMetrics: {
        ...createDefaultTrafficMetrics(),
        ...(editData.trafficMetrics || {}),
        sourceBreakdown: {
            ...createDefaultTrafficMetrics().sourceBreakdown,
            ...(editData.trafficMetrics?.sourceBreakdown || {})
        }
    },
    screenshots: Array.isArray(screenshotList.value) ? [ ...screenshotList.value ] : [],
    activeTab: String(activeTab.value || 'basic'),
    detailEditSection: detailEditSection.value
})

/**
 * 判断当前草稿是否包含有效内容；空草稿不写入本地存储。
 */
const hasWebsiteAddDraftContent = (draft: WebsiteAddDraftData): boolean => {
    if (!draft) return false
    if (
        draft.name.trim() ||
        draft.slug.trim() ||
        draft.url.trim() ||
        draft.description.trim() ||
        draft.iconUrl.trim() ||
        draft.detailContent.trim() ||
        draft.thumbnail.trim() ||
        draft.seoTitle.trim() ||
        draft.seoDescription.trim() ||
        draft.seoKeywords.trim()
    ) {
        return true
    }
    if ((draft.categoryIds || []).length > 0) return true
    if ((draft.tags || []).length > 0 || (draft.weightTags || []).length > 0) return true
    if ((draft.screenshots || []).length > 0) return true
    return false
}

/**
 * 清除“添加网址”本地草稿。
 */
const clearWebsiteAddDraftStorage = () => {
    if (typeof window === 'undefined') return
    window.localStorage.removeItem(WEBSITE_ADD_DRAFT_STORAGE_KEY)
}

/**
 * 立即保存本地草稿（仅新增模式）。
 */
const persistWebsiteAddDraftStorage = () => {
    if (typeof window === 'undefined') return
    if (isEdit.value || websiteAddDraftRestoring.value) return
    const draft = buildWebsiteAddDraftData()
    if (!hasWebsiteAddDraftContent(draft)) {
        clearWebsiteAddDraftStorage()
        return
    }
    const payload: WebsiteAddDraftPayload = {
        savedAt: Date.now(),
        data: draft
    }
    window.localStorage.setItem(WEBSITE_ADD_DRAFT_STORAGE_KEY, JSON.stringify(payload))
}

/**
 * 防抖保存本地草稿，减少频繁写 localStorage。
 */
const schedulePersistWebsiteAddDraftStorage = () => {
    if (typeof window === 'undefined') return
    if (isEdit.value || websiteAddDraftRestoring.value) return
    if (websiteAddDraftSaveTimer) {
        window.clearTimeout(websiteAddDraftSaveTimer)
        websiteAddDraftSaveTimer = null
    }
    websiteAddDraftSaveTimer = window.setTimeout(() => {
        persistWebsiteAddDraftStorage()
        websiteAddDraftSaveTimer = null
    }, 420)
}

/**
 * 应用本地草稿数据到表单（仅新增模式）。
 */
const applyWebsiteAddDraftToForm = (draft: WebsiteAddDraftData) => {
    editData.name = String(draft?.name || '')
    editData.slug = String(draft?.slug || '')
    editData.url = String(draft?.url || '')
    editData.categoryId = draft?.categoryId || ''
    editData.categoryIds = Array.isArray(draft?.categoryIds) ? [ ...draft.categoryIds ] : []
    editData.description = String(draft?.description || '')
    editData.iconUrl = String(draft?.iconUrl || '')
    editData.tags = Array.isArray(draft?.tags) ? [ ...draft.tags ] : []
    editData.weightTags = Array.isArray(draft?.weightTags) ? [ ...draft.weightTags ] : []
    editData.sortOrder = Number(draft?.sortOrder || 0)
    editData.isActive = Number(draft?.isActive || 0) === 1 ? 1 : 0
    editData.isPinned = Number(draft?.isPinned || 0) === 1 ? 1 : 0
    editData.websiteStatus = String(draft?.websiteStatus || 'unchecked')
    editData.statusReason = String(draft?.statusReason || '')
    editData.lastCheckedAt = String(draft?.lastCheckedAt || '')
    editData.detailContent = String(draft?.detailContent || '')
    editData.thumbnail = String(draft?.thumbnail || '')
    editData.seoTitle = String(draft?.seoTitle || '')
    editData.seoDescription = String(draft?.seoDescription || '')
    editData.seoKeywords = String(draft?.seoKeywords || '')
    Object.assign(editData.trafficMetrics, createDefaultTrafficMetrics(), {
        ...(draft?.trafficMetrics || {}),
        sourceBreakdown: {
            ...createDefaultTrafficMetrics().sourceBreakdown,
            ...(draft?.trafficMetrics?.sourceBreakdown || {})
        }
    })
    screenshotList.value = Array.isArray(draft?.screenshots) ? [ ...draft.screenshots ] : []
    activeTab.value = String(draft?.activeTab || 'basic')
    detailEditSection.value =
        draft?.detailEditSection && [ 'basic', 'status', 'traffic', 'content' ].includes(draft.detailEditSection)
            ? draft.detailEditSection
            : 'content'
}

/**
 * 恢复本地草稿（仅新增模式，默认保留 7 天）。
 */
const restoreWebsiteAddDraftStorage = () => {
    if (typeof window === 'undefined') return false
    if (isEdit.value) return false
    const raw = window.localStorage.getItem(WEBSITE_ADD_DRAFT_STORAGE_KEY)
    if (!raw) return false
    try {
        const parsed = JSON.parse(raw) as WebsiteAddDraftPayload
        const savedAt = Number(parsed?.savedAt || 0)
        if (!savedAt || Date.now() - savedAt > WEBSITE_ADD_DRAFT_EXPIRE_MS) {
            clearWebsiteAddDraftStorage()
            return false
        }
        const draftData = parsed?.data
        if (!draftData || !hasWebsiteAddDraftContent(draftData)) {
            clearWebsiteAddDraftStorage()
            return false
        }
        websiteAddDraftRestoring.value = true
        applyWebsiteAddDraftToForm(draftData)
        feedback.msgSuccess('已自动恢复上次未提交的添加草稿')
        return true
    } catch (error) {
        console.warn('恢复添加网址草稿失败:', error)
        clearWebsiteAddDraftStorage()
        return false
    } finally {
        websiteAddDraftRestoring.value = false
    }
}

/**
 * 后台编辑页：站点状态标签文案
 */
const websiteStatusLabel = computed(() => {
    const status = String(editData.websiteStatus || '').trim().toLowerCase()
    if (status === 'active' || status === 'normal') return '正常'
    if (status === 'draft') return '草稿'
    if (status === 'disabled') return '已禁用'
    if (status === 'failed') return '失效'
    return '未检测'
})

/**
 * 后台编辑页：站点状态标签样式
 */
const websiteStatusTagType = computed(() => {
    const status = String(editData.websiteStatus || '').trim().toLowerCase()
    if (status === 'active' || status === 'normal') return 'success'
    if (status === 'draft') return 'info'
    if (status === 'disabled') return 'warning'
    if (status === 'failed') return 'danger'
    return 'info'
})

const editRules: FormRules = {
    name: [{ required: true, message: '请输入网站名称', trigger: 'blur' }],
    url: [{ required: true, message: '请输入网站URL', trigger: 'blur' }],
    categoryIds: [
        {
            required: true,
            validator: (_rule, value, callback) => {
                if (Array.isArray(value) && value.length > 0) {
                    callback()
                    return
                }
                callback(new Error('请至少选择一个分类'))
            },
            trigger: 'change'
        }
    ]
}

// 加载网站详情
/**
 * 加载网站详情
 */
const loadDetail = async (id: string | number) => {
    pageLoading.value = true
    try {
        const data = await uiedWebsiteDetail({ id })
        if (!data) return
        editData.id = data.id
        editData.name = data.name || ''
        editData.slug = data.slug || ''
        editData.url = data.url || ''
        const resolvedCategoryIds = Array.isArray(data.categoryIds)
            ? data.categoryIds
            : String(data.categoryIds || '')
                  .split(/[，,]/)
                  .map((item: string) => Number(item))
                  .filter((item: number) => Number.isInteger(item) && item > 0)
        const fallbackCategoryId = Number(data.categoryId || data.category_id || 0)
        const mergedCategoryIds = Array.from(
            new Set([
                ...resolvedCategoryIds,
                ...(fallbackCategoryId > 0 ? [fallbackCategoryId] : [])
            ])
        )
        editData.categoryIds = mergedCategoryIds
        editData.categoryId = mergedCategoryIds[0] || ''
        editData.description = data.description || ''
        editData.iconUrl = data.iconUrl || data.icon_url || ''
        const parsedTagBundle = splitDisplayAndWeightTags(
            Array.isArray(data.tags)
                ? data.tags
                : String(data.tags || '')
                      .split(/[，,]/)
                      .map((item: string) => item.trim())
                      .filter(Boolean)
        )
        const normalizedWeightTags =
            (Array.isArray(data.weightTags) && data.weightTags.length > 0) ||
            (typeof data.weightTags === 'string' && data.weightTags.trim())
                ? (Array.isArray(data.weightTags)
                      ? data.weightTags
                      : String(data.weightTags || '')
                            .split(/[，,]/)
                            .map((item: string) => item.trim())
                            .filter(Boolean))
                      .map((item: unknown) => normalizeWebsiteWeightTagKey(item))
                      .filter(Boolean)
                : parsedTagBundle.weightTags
        editData.tags = parsedTagBundle.tags
        editData.weightTags = Array.from(new Set(normalizedWeightTags))
        editData.sortOrder = data.order || data.sortOrder || data.sort || 0
        const normalizedStatus = String(data.status || '').trim().toLowerCase()
        const activeValue =
            data.isActive !== undefined && data.isActive !== null
                ? Number(data.isActive)
                : normalizedStatus === 'active' || normalizedStatus === 'normal'
                ? 1
                : 0
        editData.isActive = activeValue === 1 ? 1 : 0
        editData.isPinned = data.isPinned ? 1 : 0
        editData.websiteStatus = normalizedStatus || 'unchecked'
        editData.statusReason = String(data.statusReason || data.status_message || '').trim()
        editData.lastCheckedAt = String(data.lastCheckedAt || data.last_checked_at || '')
        editData.detailContent = data.detailContent || data.detail_content || ''
        editData.thumbnail = data.thumbnail || ''
        editData.seoTitle = data.seoTitle || data.seo_title || ''
        editData.seoDescription = data.seoDescription || data.seo_description || ''
        editData.seoKeywords = data.seoKeywords || data.seo_keywords || ''
        const trafficMetrics = (data.trafficMetrics || data.traffic_metrics || {}) as any
        Object.assign(editData.trafficMetrics, createDefaultTrafficMetrics(), {
            monthlyVisits: Number(
                trafficMetrics.monthlyVisits || trafficMetrics.monthly_visits || 0
            ),
            avgVisitDurationSeconds: Number(
                trafficMetrics.avgVisitDurationSeconds ||
                    trafficMetrics.avg_visit_duration_seconds ||
                    0
            ),
            pagesPerVisit: Number(
                trafficMetrics.pagesPerVisit || trafficMetrics.pages_per_visit || 0
            ),
            bounceRate: Number(trafficMetrics.bounceRate || trafficMetrics.bounce_rate || 0),
            dataSource: trafficMetrics.dataSource || trafficMetrics.data_source || 'manual',
            remark: trafficMetrics.remark || '',
            sourceBreakdown: {
                ...createDefaultTrafficMetrics().sourceBreakdown,
                ...(trafficMetrics.sourceBreakdown || trafficMetrics.trafficSources || {})
            }
        })
        const screenshots = data.screenshots || []
        screenshotList.value = Array.isArray(screenshots) ? [...screenshots] : []
    } catch (error) {
        console.error('获取网站详情失败:', error)
        feedback.msgError('获取网站详情失败')
    } finally {
        pageLoading.value = false
    }
}

// ==================== 缩略图 ====================
const thumbnailPickerRef = ref<InstanceType<typeof MaterialPicker>>()
const openThumbnailPicker = () => {
    thumbnailPickerRef.value?.showPopup(-1)
}
const handleThumbnailSelect = (urls: string | string[]) => {
    const url = Array.isArray(urls) ? urls[0] : urls
    if (url) editData.thumbnail = url
}
const capturingThumbnail = ref(false)

// ==================== 图标 ====================
const iconPickerRef = ref<InstanceType<typeof MaterialPicker>>()

/**
 * 打开图标素材选择器
 */
const openIconPicker = () => {
    iconPickerRef.value?.showPopup(-1)
}

/**
 * 处理图标素材选择结果
 * @param urls 素材中心返回的图片地址
 */
const handleIconSelect = (urls: string | string[]) => {
    const url = Array.isArray(urls) ? urls[0] : urls
    if (url) editData.iconUrl = url
}

/**
 * 解析当前编辑网站 ID（仅编辑态可用）
 */
const getEditingWebsiteId = () => {
    const rawId = route.query.id
    const parsed = Number.parseInt(String(Array.isArray(rawId) ? rawId[0] : rawId || ''), 10)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 0
}

/**
 * 后台手动刷新预览截图（编辑态优先走后端 Playwright 缓存刷新，新增态回退 thum.io）
 */
const handleCaptureThumbnail = async () => {
    if (!editData.url) {
        feedback.msgWarning('请先填写网站URL')
        return
    }
    capturingThumbnail.value = true
    try {
        const websiteId = getEditingWebsiteId()
        if (websiteId > 0) {
            const response = await fetch(`/api/websites/${websiteId}/preview-snapshot?refresh=1`, {
                method: 'GET',
                credentials: 'same-origin',
                headers: { Accept: 'application/json' }
            })
            if (response.ok) {
                const payload = await response.json()
                const previewUrl = String(payload?.url || '').trim()
                if (previewUrl) {
                    editData.thumbnail = previewUrl
                    if (payload?.source === 'playwright_cache') {
                        feedback.msgSuccess('本地截图缓存已刷新')
                    } else if (payload?.source === 'mshots_fallback') {
                        feedback.msgWarning('本地截图失败，已回退到 mShots 截图')
                    } else {
                        feedback.msgSuccess('缩略图已更新')
                    }
                    return
                }
            }
            feedback.msgWarning('本地截图未生成，已改用 API 截图兜底')
        }

        editData.thumbnail = `https://image.thum.io/get/width/1280/crop/800/${editData.url}`
        feedback.msgSuccess('缩略图URL已生成')
    } finally {
        capturingThumbnail.value = false
    }
}

// ==================== 获取图标 ====================
const fetchingIcon = ref(false)

/**
 * 从 SEO 抓取返回中提取字符串字段，兼容 data 包装结构
 */
const resolveSeoField = (source: any, key: string) => {
    const value = source?.[key] ?? source?.data?.[key]
    return String(value || '').trim()
}

/**
 * 回填网站表单字段（支持仅填空/覆盖填充两种模式）
 */
const applySeoToForm = (overwrite = false) => {
    const title = resolveSeoField(seoPreview.value, 'title')
    const description = resolveSeoField(seoPreview.value, 'description')
    const keywords = resolveSeoField(seoPreview.value, 'keywords')
    const favicon = resolveSeoField(seoPreview.value, 'favicon')

    if (title) {
        if (overwrite || !String(editData.name || '').trim()) {
            editData.name = title
        }
        if (overwrite || !String(editData.seoTitle || '').trim()) {
            editData.seoTitle = title
        }
    }

    if (description) {
        if (overwrite || !String(editData.description || '').trim()) {
            editData.description = description
        }
        if (overwrite || !String(editData.seoDescription || '').trim()) {
            editData.seoDescription = description
        }
    }

    if (keywords) {
        if (overwrite || !String(editData.seoKeywords || '').trim()) {
            editData.seoKeywords = keywords
        }
        const parsedKeywordTags = parseSeoKeywordsToTags(keywords)
        if (parsedKeywordTags.length > 0) {
            editData.tags = overwrite
                ? parsedKeywordTags
                : mergeUniqueTags(editData.tags || [], parsedKeywordTags)
        }
    }

    if (favicon && (overwrite || !String(editData.iconUrl || '').trim())) {
        editData.iconUrl = favicon
    }
}

/**
 * 将 SEO 关键词解析为标签数组（兼容中英文逗号、分号、顿号、换行）。
 */
const parseSeoKeywordsToTags = (keywords: string): string[] =>
    String(keywords || '')
        .split(/[，,；;、\n\r\t]/g)
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 30)

/**
 * 合并标签并去重，保留原有顺序。
 */
const mergeUniqueTags = (baseTags: string[], nextTags: string[]) => {
    const merged: string[] = []
    const source = [ ...(Array.isArray(baseTags) ? baseTags : []), ...nextTags ]
    source.forEach((item) => {
        const value = String(item || '').trim()
        if (!value || merged.includes(value)) return
        merged.push(value)
    })
    return merged
}

/**
 * 提取主域名（用于仅主域名重复判定缓存键）。
 */
const normalizeWebsiteUrlForDuplicateCheck = (url: string) => {
    const raw = String(url || '').trim()
    if (!raw) return ''
    let candidate = raw
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
        candidate = `https://${candidate}`
    }
    try {
        const host = String(new URL(candidate).hostname || '')
            .trim()
            .toLowerCase()
            .replace(/\.$/, '')
            .replace(/^www\./, '')
        if (!host) return ''
        if (host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return host
        const segments = host.split('.').filter(Boolean)
        if (segments.length <= 2) return host
        const twoLevelSuffixSet = new Set([
            'com.cn',
            'net.cn',
            'org.cn',
            'gov.cn',
            'edu.cn',
            'co.uk',
            'org.uk',
            'gov.uk',
            'ac.uk',
            'com.au',
            'net.au',
            'org.au',
            'co.jp',
            'com.hk',
            'com.tw'
        ])
        const tailTwo = `${segments[segments.length - 2]}.${segments[segments.length - 1]}`
        if (twoLevelSuffixSet.has(tailTwo) && segments.length >= 3) {
            return `${segments[segments.length - 3]}.${tailTwo}`
        }
        return tailTwo
    } catch {
        return raw
            .toLowerCase()
            .replace(/^https?:\/\//, '')
            .split('/')[0]
            .replace(/^www\./, '')
    }
}

/**
 * 校验当前网址是否重复；silent=true 时仅更新状态不弹提示。
 */
const handleCheckDuplicateUrl = async (silent = true): Promise<boolean> => {
    const normalizedUrl = normalizeWebsiteUrlForDuplicateCheck(String(editData.url || ''))
    if (!normalizedUrl) {
        duplicateUrlInfo.value = null
        lastDuplicateCheckUrl.value = ''
        return false
    }
    if (normalizedUrl === lastDuplicateCheckUrl.value) {
        return Boolean(duplicateUrlInfo.value)
    }
    if (duplicateUrlChecking.value) {
        return Boolean(duplicateUrlInfo.value)
    }

    duplicateUrlChecking.value = true
    try {
        const res = await uiedWebsiteCheckDuplicateUrl({
            url: editData.url,
            excludeId: editData.id || undefined
        })
        const exists = Boolean(res?.exists ?? res?.data?.exists)
        const website = (res?.website || res?.data?.website || null) as DuplicateUrlInfo | null
        duplicateUrlInfo.value =
            exists && website && Number(website.id || 0) > 0
                ? {
                      id: Number(website.id),
                      name: String(website.name || ''),
                      url: String(website.url || ''),
                      status: String(website.status || '')
                  }
                : null
        if (exists && !silent) {
            feedback.msgWarning(
                `检测到重复网址：${duplicateUrlInfo.value?.name || '未命名'}（ID: ${
                    duplicateUrlInfo.value?.id || '-'
                }）`
            )
        }
        if (!exists && !silent) {
            feedback.msgSuccess('未检测到重复网址')
        }
        return exists
    } catch (error: any) {
        if (!silent) {
            feedback.msgError(error?.msg || error?.message || '重复网址校验失败')
        }
        return false
    } finally {
        lastDuplicateCheckUrl.value = normalizedUrl
        duplicateUrlChecking.value = false
    }
}

watch(
    () => editData.url,
    () => {
        duplicateUrlInfo.value = null
        lastDuplicateCheckUrl.value = ''
    }
)

/**
 * 抓取网站 SEO（标题/简介/关键词/favicon），并按模式回填
 */
const handleFetchSeo = async (overwrite = false) => {
    if (!editData.url) {
        feedback.msgWarning('请先填写网站URL')
        return
    }
    fetchingSeo.value = true
    try {
        const isDuplicate = await handleCheckDuplicateUrl(true)
        if (isDuplicate && duplicateUrlInfo.value) {
            feedback.msgWarning(
                `该网址已存在：${duplicateUrlInfo.value.name}（ID: ${duplicateUrlInfo.value.id}）`
            )
        }
        const res = await uiedSeoScraperFetch({ url: editData.url })
        seoPreview.value = {
            title: resolveSeoField(res, 'title'),
            description: resolveSeoField(res, 'description'),
            keywords: resolveSeoField(res, 'keywords'),
            favicon: resolveSeoField(res, 'favicon'),
            h1: resolveSeoField(res, 'h1')
        }
        applySeoToForm(overwrite)
        if (hasSeoPreview.value) {
            feedback.msgSuccess(overwrite ? 'SEO 已覆盖填充' : 'SEO 已抓取并填充空字段')
        } else {
            feedback.msgWarning('已请求成功，但未抓取到可用 SEO 信息')
        }
    } catch (error: any) {
        feedback.msgError(error?.msg || error?.message || 'SEO 抓取失败')
    } finally {
        fetchingSeo.value = false
    }
}

const handleFetchIcon = async () => {
    if (!editData.url) {
        feedback.msgWarning('请先填写网站URL')
        return
    }
    fetchingIcon.value = true
    try {
        const res = await uiedSeoScraperFetch({ url: editData.url })
        const favicon = res?.favicon || res?.data?.favicon
        if (favicon) {
            editData.iconUrl = favicon
            feedback.msgSuccess('图标获取成功')
        } else {
            feedback.msgWarning('未能获取到图标')
        }
    } catch (error: any) {
        feedback.msgError(error?.msg || error?.message || '获取图标失败')
    } finally {
        fetchingIcon.value = false
    }
}

// ==================== AI 对话助手 ====================
const aiGenerating = ref(false)
const aiDraftText = ref('')
const lastGenerateMode = ref<AiGenerateMode>('replace')
const chatPrompt = ref('')
const chatSeq = ref(0)
const chatMessages = ref<ChatMessage[]>([])
const chatMessagesRef = ref<HTMLDivElement | null>(null)
const streamTimer = ref<number | null>(null)
const aiAbortController = ref<AbortController | null>(null)
const aiPromptTemplates = [
    '请用要点列表总结这个网站的核心价值',
    '请输出「适用人群 / 核心功能 / 使用建议」三段式介绍',
    '请补充 3 个常见问题（FAQ）并给出简短回答',
    '请把语气改成更偏商业化推广文案'
]
const aiOutputViewMode = ref<AiOutputViewMode>('raw')

const hasDraft = computed(() => Boolean(aiDraftText.value.trim()))
const chatPromptLength = computed(() => String(chatPrompt.value || '').length)
const aiOutputViewModeTip = computed(() =>
    aiOutputViewMode.value === 'raw'
        ? 'Markdown 原文输出模式'
        : '阅读预览模式（最终落稿仍使用 Markdown）'
)
const lastGenerateModeLabel = computed(() => {
    const map: Record<AiGenerateMode, string> = { replace: '生成', append: '续写', polish: '润色' }
    return map[lastGenerateMode.value] || '生成'
})
const aiDraftPreviewHtml = computed(
    () => renderAiMarkdown(aiDraftText.value) || '<p>（暂无可预览内容）</p>'
)

// 滚动到底部
const scrollChatToBottom = () => {
    nextTick(() => {
        if (chatMessagesRef.value)
            chatMessagesRef.value.scrollTop = chatMessagesRef.value.scrollHeight
    })
}

// 追加消息
const appendChatMessage = (role: ChatRole, content: string, streaming = false) => {
    chatSeq.value++
    const msg: ChatMessage = { id: chatSeq.value, role, content: content.trim(), streaming }
    chatMessages.value.push(msg)
    scrollChatToBottom()
    return msg
}

// 停止流式输出
const stopStream = () => {
    if (streamTimer.value !== null) {
        window.clearInterval(streamTimer.value)
        streamTimer.value = null
    }
    chatMessages.value.forEach((m) => {
        if (m.streaming) m.streaming = false
    })
}

// 流式输出效果
const startStreamReply = (fullText: string, mode?: AiGenerateMode) => {
    stopStream()
    const text = fullText.trim()
    const msg = appendChatMessage('assistant', '', true)
    if (!text) {
        if (mode) {
            lastGenerateMode.value = mode
            aiDraftText.value = ''
        }
        msg.streaming = false
        return Promise.resolve()
    }
    const total = text.length
    const chunkSize = Math.max(1, Math.min(5, Math.ceil(total / 180)))
    let cursor = 0
    return new Promise<void>((resolve) => {
        streamTimer.value = window.setInterval(() => {
            cursor = Math.min(total, cursor + chunkSize)
            msg.content = text.slice(0, cursor)
            if (mode) {
                lastGenerateMode.value = mode
                aiDraftText.value = normalizeDraft(msg.content)
            }
            scrollChatToBottom()
            if (cursor >= total) {
                msg.streaming = false
                stopStream()
                resolve()
            }
        }, 26)
    })
}

const clearChatMessages = () => {
    stopStream()
    chatMessages.value = []
}
const clearAiDraft = () => {
    aiDraftText.value = ''
}

/**
 * 判断异常是否为主动中断（AbortController）
 */
const isAiAbortError = (error: any) =>
    String(error?.name || '') === 'AbortError' ||
    /aborted|abort/i.test(String(error?.message || ''))

/**
 * 手动停止 AI 生成
 */
const handleStopAiGeneration = () => {
    aiAbortController.value?.abort()
    aiAbortController.value = null
    stopStream()
    aiGenerating.value = false
    feedback.msgWarning('已停止本次生成')
}

/**
 * 使用快捷模板填充输入框，提升运营写作效率
 */
const handleUsePromptTemplate = (template: string) => {
    if (aiGenerating.value) return
    const raw = String(template || '').trim()
    if (!raw) return
    chatPrompt.value = chatPrompt.value.trim() ? `${chatPrompt.value}\n${raw}` : raw
}

/**
 * 解析 AI 助手错误提示，给出可执行的排查方向
 */
const resolveAiAssistantErrorMessage = (error: any) => {
    const status = Number(error?.response?.status || error?.status || 0)
    const responseCode = Number(error?.response?.data?.code || 0)
    const bodyMessage = String(
        error?.response?.data?.msg || error?.response?.data?.message || ''
    ).trim()
    const rawMessage = String(error?.msg || error?.message || bodyMessage || '').trim()

    // 商业版 403 已由请求拦截器统一提示，页面层不重复弹窗
    if (status === 403 && responseCode === 403) {
        return ''
    }
    if (status === 403) {
        return '当前版本未授权或无权限访问 AI 写作助手，请检查账号权限与许可证配置'
    }
    if (/token参数为空|token empty|token invalid/i.test(rawMessage)) {
        return '登录状态已失效，请重新登录后台后再使用 AI 写作助手'
    }
    if (/没有可用的 AI 配置/.test(rawMessage)) {
        return '未检测到可用 AI 配置，请先到「系统设置 -> AI配置」启用至少一套配置'
    }
    if (/API Key/i.test(rawMessage)) {
        return 'AI 配置缺少 API Key，请先到「系统设置 -> AI配置」补全并启用配置'
    }
    if (/SSL 证书校验失败|certificate/i.test(rawMessage)) {
        return 'AI 服务证书校验失败，请检查 AI 接口地址或服务器证书链配置'
    }
    return rawMessage || 'AI 处理失败，请稍后重试'
}

/**
 * 转义 HTML，避免 AI 文本直接注入 DOM
 */
const escapeHtmlText = (text: string) =>
    String(text || '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c)
    )

/**
 * 渲染 Markdown 行内语法（加粗、斜体、行内代码、链接）
 */
const renderInlineMarkdown = (text: string) => {
    let html = escapeHtmlText(text || '')
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>')
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>')
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>')
    html = html.replace(/_([^_]+)_/g, '<em>$1</em>')
    html = html.replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    )
    return html
}

/**
 * 将 Markdown 文本转换为安全 HTML（轻量实现，覆盖 AI 助手常见输出）
 */
const renderAiMarkdown = (text: string) => {
    const source = String(text || '')
        .replace(/\r\n/g, '\n')
        .trim()
    if (!source) return ''

    const codeBlocks: string[] = []
    const normalized = source.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang = '', code = '') => {
        const idx = codeBlocks.length
        const safeLang = escapeHtmlText(String(lang || '').trim())
        const safeCode = escapeHtmlText(String(code || '').replace(/\n$/, ''))
        codeBlocks.push(
            `<pre class="ai-md-pre"><code class="ai-md-code" data-lang="${safeLang}">${safeCode}</code></pre>`
        )
        return `__AI_CODE_BLOCK_${idx}__`
    })

    const lines = normalized.split('\n')
    const blocks: string[] = []
    let i = 0
    while (i < lines.length) {
        const rawLine = lines[i]
        const line = rawLine.trim()
        if (!line) {
            i += 1
            continue
        }

        const headingMatch = line.match(/^(#{1,6})\s+(.*)$/)
        if (headingMatch) {
            const level = Math.min(6, headingMatch[1].length)
            blocks.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`)
            i += 1
            continue
        }

        if (/^>\s?/.test(line)) {
            const quoteLines: string[] = []
            while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
                quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
                i += 1
            }
            blocks.push(
                `<blockquote>${quoteLines
                    .map((item) => renderInlineMarkdown(item))
                    .join('<br/>')}</blockquote>`
            )
            continue
        }

        if (/^[-*]\s+/.test(line)) {
            const items: string[] = []
            while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
                items.push(lines[i].trim().replace(/^[-*]\s+/, ''))
                i += 1
            }
            blocks.push(
                `<ul>${items.map((item) => `<li>${renderInlineMarkdown(item)}</li>`).join('')}</ul>`
            )
            continue
        }

        if (/^\d+\.\s+/.test(line)) {
            const items: string[] = []
            while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
                items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
                i += 1
            }
            blocks.push(
                `<ol>${items.map((item) => `<li>${renderInlineMarkdown(item)}</li>`).join('')}</ol>`
            )
            continue
        }

        const paragraphLines: string[] = []
        while (i < lines.length && lines[i].trim()) {
            paragraphLines.push(lines[i])
            i += 1
        }
        blocks.push(
            `<p>${paragraphLines.map((item) => renderInlineMarkdown(item)).join('<br/>')}</p>`
        )
    }

    let html = blocks.join('')
    html = html.replace(/__AI_CODE_BLOCK_(\d+)__/g, (_, idx) => codeBlocks[Number(idx)] || '')
    return html
}

/**
 * 将 AI 草稿（Markdown/纯文本）转换为编辑器 HTML
 */
const markdownTextToHtml = (text: string) => {
    const rendered = renderAiMarkdown(text)
    return rendered || `<p>${escapeHtmlText(text || '').replace(/\n/g, '<br/>')}</p>`
}

// 富文本转纯文本
const toPlainText = (html: string) =>
    (html || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

// 规范化 AI 草稿文本（保留 Markdown 语法）
const normalizeDraft = (text: string) => (text || '').replace(/\r\n/g, '\n').trim()

/**
 * 获取聊天消息的 Markdown 原文（用于直接展示）
 */
const getChatMessageMarkdown = (item: ChatMessage) =>
    String(item?.content || '')
        .replace(/\r\n/g, '\n')
        .trim()

/**
 * 渲染聊天消息预览 HTML（阅读模式）
 */
const renderChatMessagePreviewHtml = (item: ChatMessage) =>
    renderAiMarkdown(getChatMessageMarkdown(item)) || '<p>（暂无可预览内容）</p>'

// 构建 AI 提示
const buildPrompt = (mode: AiGenerateMode, userPrompt = '') => {
    const currentText = toPlainText(editData.detailContent)
    const websiteName = editData.name || '未命名网站'
    const websiteUrl = editData.url || ''
    const websiteDesc = editData.description || ''

    const modeInstructions: Record<AiGenerateMode, string> = {
        replace: '请为这个网站生成一段完整的详情介绍，结构清晰，适合展示在网站详情页。',
        append: '请基于现有内容续写，逻辑连贯，避免重复已有内容。',
        polish: '请在不改变原意前提下润色全文，增强可读性和专业感。'
    }

    let prompt = `网站名称：${websiteName}\n网站地址：${websiteUrl}\n`
    if (websiteDesc) prompt += `网站描述：${websiteDesc}\n`
    if (currentText && mode !== 'replace') prompt += `\n当前正文内容：\n${currentText}\n`
    prompt += `\n${modeInstructions[mode]}\n请使用 Markdown 输出内容（可使用标题、列表、加粗），不要输出解释性前缀，也不要输出推理过程或思考过程。`
    if (userPrompt) prompt += `\n用户额外要求：${userPrompt}`
    return prompt
}

/**
 * 收集最近对话上下文，传给 AI 对话接口提升连续性
 */
const buildAiChatContext = (): ChatStreamContextItem[] =>
    chatMessages.value
        .filter((item) => item.role === 'user' || item.role === 'assistant')
        .map((item) => ({
            role: item.role,
            content: String(item.content || '').trim()
        }))
        .filter((item) => item.content)
        .slice(-6)

/**
 * 解析编辑器 AI 流式地址，兼容本地代理与生产域名部署。
 */
const resolveAiEditorStreamUrl = () => {
    const fallback = '/api/ai/chat/completions/editor'
    const rawBase = String(import.meta.env.VITE_APP_BASE_URL || configs.baseUrl || '')
        .trim()
        .replace(/^['"]|['"]$/g, '')
    if (!rawBase) return fallback
    try {
        const target = new URL(rawBase, window.location.origin)
        if (target.origin !== window.location.origin) {
            // 后台编辑器默认走同源 /api 代理，避免跨域 CORS + credentials 问题
            return fallback
        }
        return new URL('/api/ai/chat/completions/editor', target.origin).toString()
    } catch {
        return fallback
    }
}

/**
 * 兼容解析 SSE delta 内容，支持字符串/数组/对象三种结构。
 */
const normalizeSseDeltaText = (value: unknown): string => {
    if (!value) return ''
    if (typeof value === 'string') return value
    if (Array.isArray(value)) {
        return value
            .map((item) => {
                if (typeof item === 'string') return item
                if (typeof item === 'object' && item !== null && 'text' in item) {
                    const text = (item as { text?: unknown }).text
                    return typeof text === 'string' ? text : ''
                }
                return ''
            })
            .join('')
    }
    if (typeof value === 'object' && value !== null && 'text' in value) {
        const text = (value as { text?: unknown }).text
        return typeof text === 'string' ? text : ''
    }
    return ''
}

/**
 * 拆分流式文本片段，避免突发分块时一次性渲染整段内容
 */
const splitStreamDelta = (text: string): string[] => {
    const source = String(text || '')
    if (!source) return []
    const chunks: string[] = []
    let current = ''
    for (const char of source) {
        current += char
        if (/[\n，。！？；：,]/.test(char) || current.length >= 5) {
            chunks.push(current)
            current = ''
        }
    }
    if (current) chunks.push(current)
    return chunks
}

/**
 * 创建流式渲染节流器：网络突发时按固定节奏输出，保证“流逝感”
 */
const createPacedStreamWriter = (onChunk: (chunk: string) => void, interval = 26) => {
    const queue: string[] = []
    let timer: number | null = null
    let waitResolve: (() => void) | null = null

    const start = () => {
        if (timer !== null) return
        timer = window.setInterval(() => {
            const piece = queue.shift()
            if (piece) {
                onChunk(piece)
                return
            }
            if (timer !== null) {
                window.clearInterval(timer)
                timer = null
            }
            if (waitResolve) {
                const resolver = waitResolve
                waitResolve = null
                resolver()
            }
        }, interval)
    }

    return {
        push: (text: string) => {
            splitStreamDelta(text).forEach((item) => queue.push(item))
            start()
        },
        flush: async () => {
            if (!queue.length && timer === null) return
            await new Promise<void>((resolve) => {
                waitResolve = resolve
                start()
            })
        },
        stop: () => {
            if (timer !== null) {
                window.clearInterval(timer)
                timer = null
            }
            queue.length = 0
            if (waitResolve) {
                const resolver = waitResolve
                waitResolve = null
                resolver()
            }
        }
    }
}

/**
 * 通过 SSE 接口获取 AI 回复（优先使用真实流式输出）
 */
const requestAiDraftBySse = async (mode: AiGenerateMode, userPrompt = '') => {
    const message = buildPrompt(mode, userPrompt)
    const token = getToken()
    const streamUrl = resolveAiEditorStreamUrl()

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream'
    }
    if (token) headers.token = String(token)

    const controller = new AbortController()
    aiAbortController.value = controller
    const response = await fetch(streamUrl, {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        signal: controller.signal,
        body: JSON.stringify({
            message,
            context: buildAiChatContext(),
            stream: true
        })
    })

    if (!response.ok || !response.body) {
        const text = await response.text().catch(() => '')
        throw new Error(text || `AI 流式请求失败（HTTP ${response.status}）`)
    }

    stopStream()
    const assistantMsg = appendChatMessage('assistant', '', true)
    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let mergedText = ''
    let hasChunk = false
    const streamWriter = createPacedStreamWriter((chunk) => {
        hasChunk = true
        mergedText += chunk
        const draft = normalizeDraft(mergedText)
        assistantMsg.content = draft
        aiDraftText.value = draft
        lastGenerateMode.value = mode
        scrollChatToBottom()
    })

    try {
        while (true) {
            const { done, value } = await reader.read()
            buffer += decoder.decode(value || new Uint8Array(), { stream: !done })

            const packets = buffer.split(/\r?\n\r?\n/)
            buffer = packets.pop() || ''
            for (const packet of packets) {
                const trimmedPacket = String(packet || '').trim()
                if (!trimmedPacket) continue

                const dataLine = trimmedPacket
                    .split('\n')
                    .map((line) => line.trim())
                    .filter((line) => line.startsWith('data:'))
                    .map((line) => line.replace(/^data:\s?/, ''))
                    .join('')

                if (dataLine) {
                    if (dataLine === '[DONE]') {
                        await streamWriter.flush()
                        assistantMsg.streaming = false
                        const draft = normalizeDraft(mergedText)
                        if (draft) {
                            aiDraftText.value = draft
                            lastGenerateMode.value = mode
                            assistantMsg.content = draft
                        }
                        return draft
                    }
                    try {
                        const payload = JSON.parse(dataLine)
                        const contentDelta = normalizeSseDeltaText(
                            payload?.choices?.[0]?.delta?.content || payload?.content
                        )
                        // 推理内容不写入正文草稿，避免输出出现“思维链”文本
                        const delta = contentDelta || normalizeSseDeltaText(payload?.reply)
                        if (delta) {
                            streamWriter.push(delta)
                        }
                    } catch (parseError) {
                        console.warn('[uied.website.ai] SSE 片段解析失败', dataLine, parseError)
                    }
                }
            }

            if (done) break
        }
        await streamWriter.flush()
    } catch (error) {
        assistantMsg.streaming = false
        await streamWriter.flush()
        if (hasChunk) {
            const draft = normalizeDraft(mergedText)
            if (draft) {
                aiDraftText.value = draft
                lastGenerateMode.value = mode
                assistantMsg.content = draft
                return draft
            }
        }
        throw error
    } finally {
        if (aiAbortController.value === controller) {
            aiAbortController.value = null
        }
        streamWriter.stop()
        assistantMsg.streaming = false
        reader.releaseLock?.()
    }

    const draft = normalizeDraft(mergedText)
    if (!draft) {
        throw new Error('AI 未返回可用结果，请检查流式接口配置')
    }
    aiDraftText.value = draft
    lastGenerateMode.value = mode
    assistantMsg.content = draft
    return draft
}

/**
 * 请求 AI（优先 SSE 流式，失败后回退普通对话接口）
 */
const requestAiDraft = async (mode: AiGenerateMode, userPrompt = '') => {
    try {
        return await requestAiDraftBySse(mode, userPrompt)
    } catch (sseError) {
        if (isAiAbortError(sseError)) return ''
        console.warn('[uied.website.ai] SSE 失败，回退普通接口', sseError)
    }

    const message = buildPrompt(mode, userPrompt)
    const res = await uiedAiChat({
        message,
        context: buildAiChatContext()
    })
    const reply = res?.reply || res?.content || res?.data?.reply || res?.data?.content || ''
    const draft = normalizeDraft(reply)
    if (!draft) {
        console.warn('[uied.website.ai] 空响应', res)
        feedback.msgWarning('AI 未返回可用结果，请调整模型配置后重试')
        return ''
    }
    await startStreamReply(draft, mode)
    return draft
}

// 快捷生成
const handleAiGenerate = async (mode: AiGenerateMode) => {
    const labels: Record<AiGenerateMode, string> = {
        replace: '请生成完整正文',
        append: '请续写正文',
        polish: '请润色正文'
    }
    appendChatMessage('user', labels[mode])
    aiGenerating.value = true
    try {
        const draft = await requestAiDraft(mode)
        if (draft) feedback.msgSuccess('AI 已返回结果')
    } catch (error: any) {
        if (isAiAbortError(error)) return
        const errorMessage = resolveAiAssistantErrorMessage(error)
        errorMessage && feedback.msgError(errorMessage)
    } finally {
        aiGenerating.value = false
    }
}

// 发送自定义指令
const handleSendChatPrompt = async () => {
    const prompt = chatPrompt.value.trim()
    if (!prompt) {
        feedback.msgWarning('请输入处理诉求')
        return
    }
    const mode: AiGenerateMode = /续写|扩写/.test(prompt)
        ? 'append'
        : /润色|优化|改写/.test(prompt)
        ? 'polish'
        : 'replace'
    appendChatMessage('user', prompt)
    chatPrompt.value = ''
    aiGenerating.value = true
    try {
        const draft = await requestAiDraft(mode, prompt)
        if (draft) feedback.msgSuccess('AI 已返回结果')
    } catch (error: any) {
        if (isAiAbortError(error)) return
        const errorMessage = resolveAiAssistantErrorMessage(error)
        errorMessage && feedback.msgError(errorMessage)
    } finally {
        aiGenerating.value = false
    }
}

// 键盘快捷发送
const handleComposerKeydown = (event: Event | KeyboardEvent) => {
    const keyboardEvent = event as KeyboardEvent
    if (keyboardEvent.key === 'Enter' && !keyboardEvent.shiftKey) {
        keyboardEvent.preventDefault()
        handleSendChatPrompt()
    }
}

// 应用 AI 草稿
const applyAiDraft = (mode: 'replace' | 'append') => {
    const draft = aiDraftText.value.trim()
    if (!draft) {
        feedback.msgWarning('没有可用的 AI 草稿')
        return
    }
    const html = markdownTextToHtml(draft)
    if (mode === 'append' && editData.detailContent.trim()) {
        editData.detailContent = `${editData.detailContent}<p><br/></p>${html}`
    } else {
        editData.detailContent = html
    }
    feedback.msgSuccess(mode === 'append' ? '已追加到正文' : '已替换正文')
}

// 复制草稿
const copyAiDraft = async () => {
    const draft = aiDraftText.value.trim()
    if (!draft) return
    try {
        await navigator.clipboard.writeText(draft)
        feedback.msgSuccess('已复制到剪贴板')
    } catch {
        feedback.msgError('复制失败')
    }
}

// ==================== 提交保存 ====================
type SubmitMode = 'publish' | 'draft'

/**
 * 根据当前表单状态计算网站发布状态。
 */
const resolveWebsiteStatusFromForm = (): string => {
    return Number(editData.isActive) === 1 ? 'active' : 'disabled'
}

/**
 * 提取保存失败提示，优先返回后端业务报错。
 */
const resolveSubmitErrorMessage = (error: any): string => {
    return String(
        error?.msg ||
            error?.message ||
            error?.response?.data?.message ||
            error?.response?.data?.msg ||
            ''
    ).trim()
}

/**
 * 网站字段长度上限（与后端数据库字段保持一致），避免保存时触发 SQL 长度错误。
 */
const WEBSITE_FIELD_LIMITS = {
    name: 200,
    slug: 200,
    url: 500,
    iconUrl: 500,
    seoTitle: 100,
    seoDescription: 300,
    seoKeywords: 200,
    thumbnail: 500
} as const

/**
 * 保存前执行长度保护：超长字段自动截断，并返回提醒文案。
 */
const applyWebsiteLengthGuards = (payload: Record<string, any>) => {
    const notices: string[] = []
    const fieldLabels: Record<keyof typeof WEBSITE_FIELD_LIMITS, string> = {
        name: '网站名称',
        slug: '固定链接',
        url: '网站URL',
        iconUrl: '图标URL',
        seoTitle: 'SEO标题',
        seoDescription: 'SEO描述',
        seoKeywords: 'SEO关键词',
        thumbnail: '缩略图URL'
    }

    ;(Object.keys(WEBSITE_FIELD_LIMITS) as Array<keyof typeof WEBSITE_FIELD_LIMITS>).forEach(
        (field) => {
            const maxLength = WEBSITE_FIELD_LIMITS[field]
            const raw = payload[field]
            if (raw === null || raw === undefined) return
            const normalized = String(raw).trim()
            if (normalized.length <= maxLength) {
                payload[field] = normalized
                return
            }
            payload[field] = normalized.slice(0, maxLength)
            notices.push(`${fieldLabels[field]}超过 ${maxLength} 字符，已自动截断`)
        }
    )

    return notices
}

/** 实际请求规范详情地址，分别提示保存完成与公开可访问。 */
async function reportWebsitePublication(result: { publication?: { url?: string } }, isDraft: boolean) {
    if (isDraft) {
        feedback.msgSuccess('草稿已保存')
        return
    }
    const url = result?.publication?.url
    if (url) {
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 5000)
        try {
            const response = await fetch(url, {
                method: 'HEAD',
                cache: 'no-store',
                signal: controller.signal
            })
            if (response.status === 200 && response.headers.get('x-uied-website-canonical') === url) {
                feedback.msgSuccess('网站已保存，公开详情可访问')
                return
            }
        } catch (_error) {
            // 网络核验失败时保留已保存状态。
        } finally {
            window.clearTimeout(timer)
        }
        feedback.msgWarning('网站已保存，公开详情待核验')
        return
    }
    feedback.msgSuccess('网站已保存')
}

/** 保存网站表单并刷新列表。 */
const handleSubmit = async (mode: SubmitMode = 'publish') => {
    await editFormRef.value?.validate()
    submitLoading.value = true
    try {
        /**
         * 编辑态强制以路由 ID 为准，避免详情加载异常时 editData.id 丢失而误走新增接口。
         */
        const editingWebsiteId = getEditingWebsiteId()
        const screenshots = screenshotList.value.filter((url: string) => url?.trim())
        const normalizedCategoryIds = Array.from(
            new Set(
                (Array.isArray(editData.categoryIds) ? editData.categoryIds : [])
                    .map((item) => Number(item))
                    .filter((item) => Number.isInteger(item) && item > 0)
            )
        )
        if (normalizedCategoryIds.length === 0 && Number(editData.categoryId || 0) > 0) {
            normalizedCategoryIds.push(Number(editData.categoryId))
        }
        if (normalizedCategoryIds.length === 0) {
            feedback.msgWarning('请至少选择一个分类')
            return
        }
        const submitData = {
            ...editData,
            id: editingWebsiteId > 0 ? editingWebsiteId : editData.id,
            categoryIds: normalizedCategoryIds,
            categoryId: normalizedCategoryIds[0],
            slug: String(editData.slug || '').trim() || null,
            tags: Array.from(
                new Set(
                    (Array.isArray(editData.tags) ? editData.tags : [])
                        .map((item) => String(item || '').trim())
                        .filter(Boolean)
                )
            ),
            weightTags: Array.from(
                new Set(
                    (Array.isArray(editData.weightTags) ? editData.weightTags : [])
                        .map((item) => normalizeWebsiteWeightTagKey(item))
                        .filter(Boolean)
                )
            ),
            screenshots,
            thumbnail: editData.thumbnail || null,
            /**
             * 兜底策略：保存/发布时不拦截重复网址，重复提醒仅保留在“获取网站信息”动作。
             * 说明：即使后端仍在旧版本，也通过 allowDuplicate=true 避免编辑保存被误拦截。
             */
            allowDuplicate: true,
            order: editData.sortOrder,
            status: mode === 'draft' ? 'draft' : resolveWebsiteStatusFromForm(),
            trafficMetrics: {
                monthlyVisits: Number(editData.trafficMetrics.monthlyVisits || 0),
                avgVisitDurationSeconds: Number(
                    editData.trafficMetrics.avgVisitDurationSeconds || 0
                ),
                pagesPerVisit: Number(editData.trafficMetrics.pagesPerVisit || 0),
                bounceRate: Number(editData.trafficMetrics.bounceRate || 0),
                dataSource: editData.trafficMetrics.dataSource || 'manual',
                remark: editData.trafficMetrics.remark || '',
                sourceBreakdown: {
                    direct: Number(editData.trafficMetrics.sourceBreakdown.direct || 0),
                    organicSearch: Number(
                        editData.trafficMetrics.sourceBreakdown.organicSearch || 0
                    ),
                    email: Number(editData.trafficMetrics.sourceBreakdown.email || 0),
                    referral: Number(editData.trafficMetrics.sourceBreakdown.referral || 0),
                    social: Number(editData.trafficMetrics.sourceBreakdown.social || 0),
                    displayAds: Number(editData.trafficMetrics.sourceBreakdown.displayAds || 0),
                    others: Number(editData.trafficMetrics.sourceBreakdown.others || 0)
                }
            }
        }
        const lengthGuardNotices = applyWebsiteLengthGuards(submitData)
        if (lengthGuardNotices.length > 0) {
            feedback.msgWarning(lengthGuardNotices.join('；'))
        }
        const editing = editingWebsiteId > 0 || Number(editData.id || 0) > 0
        const result = editing
            ? await uiedWebsiteEdit(submitData)
            : await uiedWebsiteAdd({ ...submitData, idempotent: true })
        if (!editing) clearWebsiteAddDraftStorage()
        await reportWebsitePublication(result, submitData.status === 'draft')
        await goWebsiteListWithRefresh()
    } catch (error: any) {
        feedback.msgError(resolveSubmitErrorMessage(error) || '保存失败')
    } finally {
        submitLoading.value = false
    }
}

/**
 * 保存成功后回到列表并附带刷新标记，避免手动刷新才能看到新数据。
 */
const goWebsiteListWithRefresh = async () => {
    /**
     * 解析可用的网站列表路由：优先使用来源页，其次使用常见列表路径兜底。
     */
    const resolveWebsiteListRoute = () => {
        const fromPath = String(route.query?.from || '').trim()
        const candidates = [fromPath, '/website-manage/website', '/uied/website/index']
        for (const candidate of candidates) {
            if (!candidate) continue
            const resolved = router.resolve(candidate)
            if (!resolved?.matched?.length) continue
            const lastMatchedPath = String(resolved?.matched?.[resolved.matched.length - 1]?.path || '')
            if (lastMatchedPath === '/:pathMatch(.*)*') continue
            if (resolved.path.includes('/uied/website/edit')) continue
            if (resolved.path === '/uied/website') continue
            return {
                path: resolved.path,
                query: resolved.query || {}
            }
        }
        return {
            path: '/website-manage/website',
            query: {}
        }
    }
    const target = resolveWebsiteListRoute()
    await router.push({
        path: target.path,
        query: {
            ...(target.query || {}),
            refresh: String(Date.now())
        }
    })
}

const handleBack = async () => {
    persistWebsiteAddDraftStorage()
    await goWebsiteListWithRefresh()
}

// AI 悬浮菜单事件（编辑器选中文本 → AI 改写）
const aiRewriting = ref(false)
const handleAiHover = async (e: Event) => {
    const { text, editor: ed } = (e as CustomEvent).detail
    if (!text || aiRewriting.value) return
    aiRewriting.value = true
    try {
        const res = await uiedAiChat({
            message: `请优化改写以下文本，保持原意但使其更加专业流畅，直接返回改写后的文本：\n\n${text}`,
            context: '网站详情内容编辑'
        })
        const newText =
            res?.reply ||
            res?.content ||
            res?.reasoningContent ||
            res?.reasoning_content ||
            res?.data?.reply ||
            res?.data?.reasoningContent
        if (newText && ed) {
            ed.insertText(newText)
            feedback.msgSuccess('AI 改写完成')
        }
    } catch (error: any) {
        const errorMessage = resolveAiAssistantErrorMessage(error)
        errorMessage && feedback.msgError(errorMessage)
    } finally {
        aiRewriting.value = false
    }
}

/**
 * 生成离开页面确认文案（AI 正在输出时）
 */
const getAiGeneratingLeaveMessage = () =>
    'AI 写作助手正在生成内容，离开页面会中断本次生成，是否继续离开？'

/**
 * 浏览器刷新/关闭拦截（AI 生成中）
 */
const handlePageBeforeUnload = (event: BeforeUnloadEvent) => {
    persistWebsiteAddDraftStorage()
    if (!aiGenerating.value) return
    event.preventDefault()
    event.returnValue = ''
}

onBeforeRouteLeave(
    (_to: RouteLocationNormalized, _from: RouteLocationNormalized, next: NavigationGuardNext) => {
        if (!aiGenerating.value) {
            persistWebsiteAddDraftStorage()
            next()
            return
        }
        const allowLeave = window.confirm(getAiGeneratingLeaveMessage())
        if (!allowLeave) {
            next(false)
            return
        }
        persistWebsiteAddDraftStorage()
        aiAbortController.value?.abort()
        aiAbortController.value = null
        stopStream()
        aiGenerating.value = false
        next()
    }
)

watch(
    editData,
    () => {
        schedulePersistWebsiteAddDraftStorage()
    },
    { deep: true }
)

watch(
    screenshotList,
    () => {
        schedulePersistWebsiteAddDraftStorage()
    },
    { deep: true }
)

watch([activeTab, detailEditSection], () => {
    schedulePersistWebsiteAddDraftStorage()
})

onMounted(async () => {
    await getCategoryList()
    if (route.query.id) {
        await loadDetail(route.query.id as string)
    } else {
        restoreWebsiteAddDraftStorage()
    }
    window.addEventListener('wangeditor-ai-hover', handleAiHover)
    window.addEventListener('beforeunload', handlePageBeforeUnload)
})

onBeforeUnmount(() => {
    persistWebsiteAddDraftStorage()
    if (websiteAddDraftSaveTimer) {
        window.clearTimeout(websiteAddDraftSaveTimer)
        websiteAddDraftSaveTimer = null
    }
    aiAbortController.value?.abort()
    aiAbortController.value = null
    stopStream()
    window.removeEventListener('wangeditor-ai-hover', handleAiHover)
    window.removeEventListener('beforeunload', handlePageBeforeUnload)
})
</script>

<style scoped>
.form-max-800 {
    max-width: 800px;
}

.form-max-900 {
    max-width: 900px;
}

.w-100 {
    width: 100%;
}

.tooltip-help-icon {
    margin-left: 4px;
    cursor: help;
    color: #909399;
}

.website-url-tools {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 8px;
}

.website-url-tools__tip {
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-secondary);
}

.seo-fetch-preview {
    width: 100%;
    border: 1px solid var(--el-border-color-light);
    border-radius: 10px;
    background: #fafafa;
    padding: 10px 12px;
}

.seo-fetch-preview__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.seo-fetch-preview__title {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--el-text-color-primary);
}

.seo-fetch-preview__favicon {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
}

.seo-fetch-preview__meta {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    line-height: 1.5;
}

.website-edit-footer {
    position: sticky;
    bottom: 0;
    background: #fff;
    padding: 12px 24px;
    border-top: 1px solid #ebeef5;
    text-align: right;
    z-index: 10;
    margin: 0 -20px -20px;
}

.detail-config-grid {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    gap: 12px;
    margin-bottom: 6px;
}

.detail-section-switch {
    margin-bottom: 12px;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
    background: var(--el-fill-color-extra-light);
}

.detail-section-switch :deep(.el-radio-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.detail-config-card {
    border: 1px solid var(--el-border-color-light);
    border-radius: 12px;
    padding: 12px;
    background: #fff;
}
.detail-config-card__title {
    font-size: 13px;
    font-weight: 600;
    color: #303133;
    margin-bottom: 10px;
}
.website-icon-toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 8px;
}
.website-icon-preview {
    border: 1px solid var(--el-border-color-light);
    border-radius: 12px;
    background: #fff;
    overflow: hidden;
    min-height: 156px;
}
.website-icon-preview__toolbar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    background: #fafafa;
}
.website-icon-preview__toolbar .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #d0d7de;
}
.website-icon-preview__url {
    margin-left: 6px;
    font-size: 12px;
    color: #606266;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.website-icon-preview__body {
    min-height: 112px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
}
.website-icon-preview__card {
    width: 72px;
    height: 72px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 18px;
    border: 1px solid var(--el-border-color-lighter);
    background: #fff;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.08);
}
.website-icon-preview__image {
    width: 48px;
    height: 48px;
    display: block;
}
.website-icon-preview__empty {
    min-height: 156px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 16px;
    color: #909399;
    font-size: 13px;
}
.detail-thumbnail-toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 8px;
}
.detail-thumbnail-preview {
    border: 1px solid var(--el-border-color-light);
    border-radius: 12px;
    background: #fff;
    overflow: hidden;
    min-height: 220px;
}
.detail-thumbnail-preview__toolbar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    background: #fafafa;
}
.detail-thumbnail-preview__toolbar .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #d0d7de;
}
.detail-thumbnail-preview__url {
    margin-left: 6px;
    font-size: 12px;
    color: #606266;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.detail-thumbnail-preview__image {
    width: 100%;
    height: 200px;
    display: block;
}
.detail-thumbnail-preview__empty {
    min-height: 220px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 12px;
    color: #909399;
    font-size: 13px;
}

/* AI 编辑器布局 */
.ai-editor-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(340px, 400px);
    gap: 12px;
    align-items: start;
}
.ai-editor-layout__main {
    min-width: 0;
}
.ai-editor-layout__sidebar {
    position: sticky;
    top: 12px;
}
.ai-editor-layout__mode-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 10px;
    background: #fff;
}
.ai-editor-layout__mode-left {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
.ai-editor-layout__mode-tip {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.4;
}
.ai-editor-layout__mode-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
}
.ai-editor-layout__mode-label {
    color: var(--el-text-color-secondary);
    font-size: 12px;
}
.ai-editor-layout__compat {
    border: 1px solid var(--el-border-color);
    border-radius: 10px;
    background: #fff;
    padding: 12px;
}
.ai-editor-layout__compat :deep(.el-textarea__inner) {
    min-height: 560px !important;
    font-family: Menlo, Monaco, Consolas, 'Courier New', monospace;
    line-height: 1.6;
}
.ai-editor-layout__compat-tip {
    margin-top: 8px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.5;
}
.ai-chat {
    border: 1px solid var(--el-border-color-light);
    border-radius: 10px;
    background: #fff;
    padding: 12px;
}
.ai-editor-layout__placeholder {
    height: 560px;
    border: 1px dashed var(--el-border-color);
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--el-text-color-secondary);
    background: #fff;
}
.ai-editor-layout__sidebar {
    min-width: 0;
    position: sticky;
    top: 10px;
}

/* AI 对话面板 */
.ai-chat {
    border: 1px solid var(--el-border-color);
    border-radius: 12px;
    background: #fff;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 680px;
}
.ai-chat__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
}
.ai-chat__header-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: flex-end;
}
.ai-chat__view-switch {
    flex-shrink: 0;
}
.ai-chat__title {
    font-size: 15px;
    font-weight: 600;
}
.ai-chat__sub-title {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}
.ai-chat__shortcut {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
.ai-chat__prompt-templates {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}
.ai-chat__prompt-template {
    cursor: pointer;
    user-select: none;
}
.ai-chat__messages {
    border: 1px solid var(--el-border-color-light);
    border-radius: 10px;
    padding: 10px;
    flex: 1;
    overflow-y: auto;
    background: #fafafa;
}
.ai-chat__message {
    margin-bottom: 8px;
}
.ai-chat__message:last-child {
    margin-bottom: 0;
}
.ai-chat__message-role {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    margin-bottom: 2px;
}
.ai-chat__message-content {
    font-size: 13px;
    line-height: 1.65;
    padding: 10px 12px;
    border-radius: 10px;
}
.ai-chat__message-markdown-plain {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    font-family: inherit;
}
.ai-chat__message-markdown-preview {
    margin: 0;
    line-height: 1.68;
    color: var(--el-text-color-primary);
    font-size: 13px;
    word-break: break-word;
}
.ai-chat__message-markdown-preview :deep(h1),
.ai-chat__message-markdown-preview :deep(h2),
.ai-chat__message-markdown-preview :deep(h3) {
    margin: 0 0 8px;
    font-weight: 600;
}
.ai-chat__message-markdown-preview :deep(p),
.ai-chat__message-markdown-preview :deep(blockquote),
.ai-chat__message-markdown-preview :deep(ul),
.ai-chat__message-markdown-preview :deep(ol) {
    margin: 0 0 8px;
}
.ai-chat__message-markdown-preview :deep(code) {
    background: rgba(15, 23, 42, 0.06);
    border-radius: 4px;
    padding: 1px 4px;
}
.ai-chat__message-markdown-preview :deep(pre) {
    margin: 0 0 8px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.06);
    overflow-x: auto;
}
.ai-chat__message--user .ai-chat__message-content {
    background: #e9f3ff;
}
.ai-chat__message--assistant .ai-chat__message-content {
    background: #f4f6f8;
}
.ai-chat__cursor {
    display: inline-block;
    margin-left: 2px;
    animation: ai-cursor-blink 1s infinite;
}
.ai-chat__empty {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    line-height: 1.7;
    padding: 8px 2px;
}
.ai-chat__composer {
    border: 1px solid var(--el-border-color-light);
    border-radius: 10px;
    padding: 8px;
    background: #fff;
}
.ai-chat__composer-meta {
    margin-top: 6px;
    display: flex;
    justify-content: space-between;
    color: var(--el-text-color-secondary);
    font-size: 12px;
}
.ai-chat__composer-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 8px;
}
.ai-chat__apply-bar {
    border-top: 1px dashed var(--el-border-color-light);
    padding-top: 10px;
}
.ai-chat__draft-preview {
    margin-bottom: 10px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 10px;
    background: #fafafa;
    overflow: hidden;
}
.ai-chat__draft-preview-title {
    padding: 8px 10px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    border-bottom: 1px solid var(--el-border-color-lighter);
    background: #fff;
}
.ai-chat__draft-preview-body {
    margin: 0;
    max-height: 160px;
    overflow-y: auto;
    padding: 10px;
    font-size: 12px;
    line-height: 1.65;
    white-space: pre-wrap;
    word-break: break-word;
    font-family: Menlo, Monaco, Consolas, 'Courier New', monospace;
}
.ai-chat__draft-preview-markdown {
    max-height: 220px;
    overflow-y: auto;
    padding: 10px;
    font-size: 13px;
    line-height: 1.7;
    word-break: break-word;
    color: var(--el-text-color-primary);
}
.ai-chat__draft-preview-markdown :deep(h1),
.ai-chat__draft-preview-markdown :deep(h2),
.ai-chat__draft-preview-markdown :deep(h3) {
    margin: 0 0 8px;
    font-weight: 600;
}
.ai-chat__draft-preview-markdown :deep(p),
.ai-chat__draft-preview-markdown :deep(blockquote),
.ai-chat__draft-preview-markdown :deep(ul),
.ai-chat__draft-preview-markdown :deep(ol) {
    margin: 0 0 8px;
}
.ai-chat__draft-preview-markdown :deep(code) {
    background: rgba(15, 23, 42, 0.06);
    border-radius: 4px;
    padding: 1px 4px;
}
.ai-chat__draft-preview-markdown :deep(pre) {
    margin: 0 0 8px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.06);
    overflow-x: auto;
}

@media (max-width: 1280px) {
    .website-url-tools {
        grid-template-columns: minmax(0, 1fr);
    }
    .website-icon-toolbar {
        grid-template-columns: minmax(0, 1fr);
    }
    .detail-config-grid {
        grid-template-columns: minmax(0, 1fr);
    }
    .detail-thumbnail-toolbar {
        grid-template-columns: minmax(0, 1fr);
    }
    .ai-editor-layout {
        grid-template-columns: minmax(0, 1fr);
    }
    .ai-editor-layout__sidebar {
        position: static;
    }
    .ai-chat__header {
        flex-direction: column;
        align-items: flex-start;
    }
    .ai-chat__header-right {
        width: 100%;
        justify-content: space-between;
    }
}
.ai-chat__apply-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    margin-bottom: 8px;
}

@keyframes ai-cursor-blink {
    0%,
    45% {
        opacity: 1;
    }
    46%,
    100% {
        opacity: 0;
    }
}

@media (max-width: 1400px) {
    .ai-editor-layout {
        grid-template-columns: 1fr;
    }
    .ai-editor-layout__mode-bar {
        flex-direction: column;
        align-items: flex-start;
    }
    .ai-editor-layout__mode-actions {
        width: 100%;
        justify-content: flex-start;
        flex-wrap: wrap;
    }
    .ai-editor-layout__sidebar {
        position: static;
    }
    .ai-chat {
        height: auto;
        min-height: 400px;
    }
}
</style>
