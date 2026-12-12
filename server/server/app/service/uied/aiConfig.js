/**
 * @file service/uied/aiConfig.js
 * @description AI 配置服务
 * @author Tomda
 * @copyright 版权所有 (c) 2026 UIED技术团队
 * @website https://fsuied.com
 * @license MIT
 * @version 1.0.0
 */

'use strict';

const Service = require('egg').Service;
const DEFAULT_ARTICLE_BATCH_IMPORT_PROMPT = `请基于以下公众号文章内容进行专业润色，并直接返回 HTML 正文，不要输出 \`\`\` 代码块。

原始标题：{title}
原始简介：{intro}
作者：{author}
来源链接：{sourceUrl}
原始正文：
{content}

要求：
1. 保留原文核心事实，不编造信息；
2. 优化结构与可读性，可适当增加小标题（h2/h3）；
3. 输出为可直接入库的 HTML 正文；
4. 正文建议 600-2000 字；`;
const DEFAULT_WEBSITE_BATCH_IMPORT_PROMPT = `请为以下网站生成一篇详细的介绍内容，用于网站详情页展示。请直接返回 HTML 格式内容，不要包含 \`\`\` 代码块标记。

网站名称: {websiteName}
网站URL: {websiteUrl}
网站描述: {websiteDescription}
标签: {websiteTags}

要求：
1. 使用 HTML 标签格式化内容（h2, h3, p, ul, li, strong 等）
2. 内容包含：网站简介、主要功能/特点、适用人群、使用场景
3. 内容长度 300-600 字
4. 语言风格专业但易读
5. 不要包含虚假信息，基于网站名称和描述合理推断`;
const DEFAULT_ARTICLE_IMPORT_TEMPLATE_PRESETS = [
  {
    id: 'article_default',
    name: '标准润色',
    description: '保持事实不变，增强可读性',
    model: '',
    promptTemplate: DEFAULT_ARTICLE_BATCH_IMPORT_PROMPT,
    sort: 10,
    enabled: true,
  },
  {
    id: 'article_seo',
    name: 'SEO 优化',
    description: '增强关键词与结构化标题',
    model: '',
    promptTemplate: `${DEFAULT_ARTICLE_BATCH_IMPORT_PROMPT}

额外要求：
5. 在不堆砌关键词的前提下提升 SEO 友好性；
6. 标题与段落中自然包含核心关键词。`,
    sort: 20,
    enabled: true,
  },
  {
    id: 'article_brief',
    name: '精简快读',
    description: '适合快节奏阅读场景',
    model: '',
    promptTemplate: `请将以下公众号文章整理为“精简快读版”，并直接返回 HTML 正文，不要输出 \`\`\` 代码块。

标题：{title}
简介：{intro}
作者：{author}
来源：{sourceUrl}
正文：
{content}

要求：
1. 保留核心事实，不编造信息；
2. 结构为：导语 + 3~5 个重点小节 + 结论；
3. 使用 h2/h3/p/ul/li 等 HTML 标签；
4. 总字数控制在 500-1000 字。`,
    sort: 30,
    enabled: true,
  },
];
const DEFAULT_WEBSITE_IMPORT_TEMPLATE_PRESETS = [
  {
    id: 'website_default',
    name: '标准介绍',
    description: '通用的详情页介绍结构',
    model: '',
    promptTemplate: DEFAULT_WEBSITE_BATCH_IMPORT_PROMPT,
    sort: 10,
    enabled: true,
  },
  {
    id: 'website_conversion',
    name: '转化导向',
    description: '突出价值卖点和使用收益',
    model: '',
    promptTemplate: `${DEFAULT_WEBSITE_BATCH_IMPORT_PROMPT}

额外要求：
6. 强调用户收益、效率提升与典型使用价值；
7. 结尾增加“适合人群”与“推荐理由”小节。`,
    sort: 20,
    enabled: true,
  },
  {
    id: 'website_enterprise',
    name: '企业评估',
    description: '适合 B 端选型场景',
    model: '',
    promptTemplate: `请为以下网站生成“企业选型评估版”介绍，直接返回 HTML 正文，不要输出 \`\`\` 代码块。

网站名称: {websiteName}
网站URL: {websiteUrl}
网站描述: {websiteDescription}
标签: {websiteTags}

要求：
1. 结构包含：产品定位、核心能力、接入与部署、适用场景、风险与限制；
2. 使用 h2/h3/p/ul/li/table 等 HTML 标签；
3. 语言专业客观，避免夸张表述；
4. 正文长度 400-900 字。`,
    sort: 30,
    enabled: true,
  },
];
const DEFAULT_IMPORT_INSECURE_DOMAINS = [
  'mp.weixin.qq.com',
  'weixin.qq.com',
  'mmbiz.qpic.cn',
  'mmbiz.qlogo.cn',
  'res.wx.qq.com',
];

class AiConfigService extends Service {
  /**
   * 获取提供商默认聊天接口地址
   * @param {string} provider - 提供商标识
   * @return {string} 默认 chat completions 地址
   */
  resolveProviderDefaultApiUrl(provider = '') {
    const key = String(provider || '').trim().toLowerCase();
    const defaultMap = {
      openai: 'https://api.openai.com/v1/chat/completions',
      azure: 'https://api.openai.com/v1/chat/completions',
      claude: 'https://api.openai.com/v1/chat/completions',
      deepseek: 'https://api.deepseek.com/v1/chat/completions',
      siliconflow: 'https://api.siliconflow.cn/v1/chat/completions',
      moonshot: 'https://api.moonshot.cn/v1/chat/completions',
      kimi: 'https://api.moonshot.cn/v1/chat/completions',
      doubao: 'https://operator.las.cn-beijing.volces.com/api/v1/chat/completions',
      wenxin: 'https://api.openai.com/v1/chat/completions',
      relay: 'https://api.openai.com/v1/chat/completions',
      other: 'https://api.openai.com/v1/chat/completions',
      qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      glm: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      ollama: 'http://127.0.0.1:11434/v1/chat/completions',
    };
    return defaultMap[key] || defaultMap.siliconflow;
  }

  /**
   * 获取提供商默认模型
   * @param {string} provider - 提供商标识
   * @return {string} 默认模型
   */
  resolveProviderDefaultModel(provider = '') {
    const key = String(provider || '').trim().toLowerCase();
    const modelMap = {
      openai: 'gpt-4o-mini',
      azure: 'gpt-4o-mini',
      claude: 'claude-3-5-sonnet-latest',
      deepseek: 'deepseek-chat',
      siliconflow: 'deepseek-ai/DeepSeek-V3.2',
      moonshot: 'moonshot-v1-8k',
      kimi: 'moonshot-v1-8k',
      doubao: 'doubao-seed-1-6-251015',
      wenxin: 'ernie-4.0-8k',
      relay: 'gpt-4o-mini',
      other: 'gpt-4o-mini',
      qwen: 'qwen-plus',
      glm: 'glm-4-flash',
      ollama: 'qwen2.5:7b',
    };
    return modelMap[key] || modelMap.siliconflow;
  }

  /**
   * 规范化聊天接口地址
   * 兼容只填域名、只填 /v1 的场景，自动补全到 /chat/completions
   * @param {string} provider - 提供商标识
   * @param {string} rawUrl - 原始地址
   * @return {string} 可直接调用的 chat completions 地址
   */
  resolveChatApiUrl(provider = '', rawUrl = '') {
    const input = String(rawUrl || '').trim();
    const fallback = this.resolveProviderDefaultApiUrl(provider);
    if (!input) return fallback;
    if (/\/chat\/completions\/?$/i.test(input)) {
      return input.replace(/\/+$/, '');
    }
    const normalized = input.replace(/\/+$/, '');
    if (/\/v\d+$/i.test(normalized)) {
      return `${normalized}/chat/completions`;
    }
    if (/^https?:\/\//i.test(normalized) && !/\/v\d+\//i.test(normalized)) {
      return `${normalized}/v1/chat/completions`;
    }
    return `${normalized}/chat/completions`;
  }

  /**
   * 规范化模型名称
   * @param {string} provider - 提供商标识
   * @param {string} model - 原始模型
   * @return {string} 可用模型名称
   */
  resolveChatModel(provider = '', model = '') {
    const value = String(model || '').trim();
    if (value) return value;
    return this.resolveProviderDefaultModel(provider);
  }

  /**
   * 规范化模型列表接口地址
   * 兼容输入 chat/completions、/v1 或仅域名的情况，统一转为 /models
   * @param {string} provider - 提供商标识
   * @param {string} rawUrl - 原始 API 地址
   * @return {string} 可直接调用的模型列表地址
   */
  resolveModelsApiUrl(provider = '', rawUrl = '') {
    const input = String(rawUrl || '').trim();
    const fallbackChatUrl = this.resolveProviderDefaultApiUrl(provider);
    const fallbackModelsUrl = fallbackChatUrl.replace(/\/chat\/completions\/?$/i, '/models');
    if (!input) return fallbackModelsUrl;
    if (/\/models\/?$/i.test(input)) {
      return input.replace(/\/+$/, '');
    }
    const normalized = input.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(normalized)) {
      return normalized.replace(/\/chat\/completions$/i, '/models');
    }
    if (/\/v\d+$/i.test(normalized)) {
      return `${normalized}/models`;
    }
    if (/^https?:\/\//i.test(normalized) && !/\/v\d+\//i.test(normalized)) {
      return `${normalized}/v1/models`;
    }
    return `${normalized}/models`;
  }

  /**
   * 提供商内置模型预设（兜底用）
   * 说明：当远程模型拉取失败时，仍可给运营可选模型，避免“模型下拉为空”。
   * @param {string} provider - 提供商标识
   * @return {Array<{label:string,value:string}>} 模型预设列表
   */
  getProviderBuiltinModelPresets(provider = '') {
    const key = String(provider || '').trim().toLowerCase();
    const map = {
      siliconflow: [
        { label: 'DeepSeek-V3.2（通用）', value: 'deepseek-ai/DeepSeek-V3.2' },
        { label: 'DeepSeek-R1（推理）', value: 'deepseek-ai/DeepSeek-R1' },
        { label: 'Qwen3-32B（通用）', value: 'Qwen/Qwen3-32B' },
        { label: 'Qwen3-14B（通用）', value: 'Qwen/Qwen3-14B' },
        { label: 'GLM-4.5（通用）', value: 'zai-org/GLM-4.5' },
        { label: 'Llama-3.3-70B（通用）', value: 'meta-llama/Llama-3.3-70B-Instruct' },
      ],
      openai: [
        { label: 'GPT-4.1', value: 'gpt-4.1' },
        { label: 'GPT-4.1-mini', value: 'gpt-4.1-mini' },
        { label: 'GPT-4o', value: 'gpt-4o' },
        { label: 'GPT-4o-mini', value: 'gpt-4o-mini' },
      ],
      azure: [
        { label: 'GPT-4o-mini（中转示例）', value: 'gpt-4o-mini' },
        { label: 'GPT-4.1-mini（中转示例）', value: 'gpt-4.1-mini' },
      ],
      claude: [
        { label: 'Claude 3.5 Sonnet（中转示例）', value: 'claude-3-5-sonnet-latest' },
        { label: 'Claude 3.7 Sonnet（中转示例）', value: 'claude-3-7-sonnet-latest' },
      ],
      deepseek: [
        { label: 'DeepSeek Chat', value: 'deepseek-chat' },
        { label: 'DeepSeek Reasoner', value: 'deepseek-reasoner' },
      ],
      qwen: [
        { label: 'Qwen Plus', value: 'qwen-plus' },
        { label: 'Qwen Max', value: 'qwen-max' },
        { label: 'Qwen Turbo', value: 'qwen-turbo' },
      ],
      glm: [
        { label: 'GLM-4-Flash', value: 'glm-4-flash' },
        { label: 'GLM-4-Plus', value: 'glm-4-plus' },
      ],
      moonshot: [
        { label: 'Moonshot 8K', value: 'moonshot-v1-8k' },
        { label: 'Moonshot 32K', value: 'moonshot-v1-32k' },
      ],
      kimi: [
        { label: 'Moonshot 8K', value: 'moonshot-v1-8k' },
        { label: 'Moonshot 32K', value: 'moonshot-v1-32k' },
      ],
      doubao: [
        { label: 'Doubao Seed 1.6（官方示例）', value: 'doubao-seed-1-6-251015' },
      ],
      wenxin: [
        { label: 'ERNIE 4.0（中转示例）', value: 'ernie-4.0-8k' },
        { label: 'ERNIE 3.5（中转示例）', value: 'ernie-3.5-8k' },
      ],
      relay: [
        { label: 'GPT-4o-mini（OpenAI兼容示例）', value: 'gpt-4o-mini' },
        { label: 'DeepSeek Chat（OpenAI兼容示例）', value: 'deepseek-chat' },
      ],
      other: [
        { label: 'GPT-4o-mini（OpenAI兼容示例）', value: 'gpt-4o-mini' },
      ],
      ollama: [
        { label: 'qwen2.5:7b', value: 'qwen2.5:7b' },
        { label: 'llama3.1:8b', value: 'llama3.1:8b' },
      ],
    };
    return map[key] || [];
  }

  /**
   * 规范化远程模型列表响应
   * @param {Object|Array} payload - 模型列表接口返回
   * @return {Array<{label:string,value:string,ownedBy:string}>} 标准化后的模型数组
   */
  normalizeRemoteModelList(payload) {
    const rows = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload?.data) ? payload.data : []);
    const result = [];
    const dedup = new Set();
    rows.forEach(item => {
      const value = String(item?.id || item?.model || item?.name || '').trim();
      if (!value) return;
      const dedupKey = value.toLowerCase();
      if (dedup.has(dedupKey)) return;
      dedup.add(dedupKey);
      const ownedBy = String(item?.owned_by || item?.ownedBy || '').trim();
      result.push({
        label: ownedBy ? `${value}（${ownedBy}）` : value,
        value,
        ownedBy,
      });
    });
    return result;
  }

  /**
   * 请求模型列表接口（证书链失败时自动降级重试一次）
   * @param {Object} options - 请求参数
   * @param {string} options.url - 模型列表地址
   * @param {string} options.apiKey - API Key
   * @param {number} [options.timeout=20000] - 超时时间（毫秒）
   * @return {Promise<any>} HTTP 响应
   */
  async requestModelList(options = {}) {
    const { ctx } = this;
    const url = String(options.url || '').trim();
    const apiKey = String(options.apiKey || '').trim();
    const timeout = Number(options.timeout || 20000);
    const baseOptions = {
      method: 'GET',
      dataType: 'json',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      timeout,
    };

    try {
      return await ctx.curl(url, baseOptions);
    } catch (error) {
      if (!this.isTlsCertificateError(error)) {
        throw error;
      }
      ctx.logger.warn(
        `模型列表请求证书校验失败，准备使用不校验证书模式重试一次: ${error?.message || error}`
      );
      try {
        return await ctx.curl(url, {
          ...baseOptions,
          rejectUnauthorized: false,
        });
      } catch (retryError) {
        if (!this.isTlsCertificateError(retryError) || String(this.app.config.env || '').trim() === 'prod') {
          throw retryError;
        }
        ctx.logger.warn(
          `模型列表不校验证书重试仍失败，准备在开发环境使用 NODE_TLS_REJECT_UNAUTHORIZED=0 再重试一次: ${retryError?.message || retryError}`
        );
        const prevTlsEnv = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
        process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
        try {
          return await ctx.curl(url, baseOptions);
        } finally {
          if (prevTlsEnv === undefined) {
            delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
          } else {
            process.env.NODE_TLS_REJECT_UNAUTHORIZED = prevTlsEnv;
          }
        }
      }
    }
  }

  /**
   * 获取可用模型列表
   * 优先拉取远程接口，失败时自动回退到内置预设，保证后台可用性。
   * @param {string} provider - 提供商
   * @param {string} apiKey - API Key
   * @param {string} apiUrl - API 地址
   * @param {Object} [options={}] - 附加参数
   * @param {string} [options.type='text'] - 模型类型
   * @param {string} [options.subType='chat'] - 模型子类型
   * @return {Promise<{source:string,requestUrl:string,total:number,models:Array<Object>,message?:string}>}
   */
  async listModels(provider, apiKey, apiUrl, options = {}) {
    const providerKey = String(provider || '').trim().toLowerCase() || 'siliconflow';
    const token = String(apiKey || '').trim();
    if (!token) {
      throw new Error('请先填写 API Key');
    }

    const requestUrl = this.resolveModelsApiUrl(providerKey, apiUrl);
    const query = [];
    const type = String(options.type || '').trim();
    const subType = String(options.subType || '').trim();
    // SiliconFlow 文档支持 type/sub_type 过滤，可优先拉取文本对话模型
    if (providerKey === 'siliconflow') {
      query.push(`type=${encodeURIComponent(type || 'text')}`);
      query.push(`sub_type=${encodeURIComponent(subType || 'chat')}`);
    }
    const url = query.length > 0 ? `${requestUrl}?${query.join('&')}` : requestUrl;

    try {
      const response = await this.requestModelList({
        url,
        apiKey: token,
        timeout: 20000,
      });
      if (Number(response?.status || 500) !== 200) {
        throw new Error(`模型列表接口返回异常状态：${response?.status || 500}`);
      }
      const models = this.normalizeRemoteModelList(response?.data || {});
      if (models.length > 0) {
        return {
          source: 'remote',
          requestUrl,
          total: models.length,
          models,
        };
      }
      const fallbackModels = this.getProviderBuiltinModelPresets(providerKey).map(item => ({
        label: item.label,
        value: item.value,
        ownedBy: '',
      }));
      return {
        source: 'fallback',
        requestUrl,
        total: fallbackModels.length,
        models: fallbackModels,
        message: '接口返回为空，已自动回退到内置预设模型',
      };
    } catch (error) {
      const fallbackModels = this.getProviderBuiltinModelPresets(providerKey).map(item => ({
        label: item.label,
        value: item.value,
        ownedBy: '',
      }));
      if (fallbackModels.length > 0) {
        return {
          source: 'fallback',
          requestUrl,
          total: fallbackModels.length,
          models: fallbackModels,
          message: `远程拉取失败，已使用预设模型：${error?.message || 'unknown error'}`,
        };
      }
      throw error;
    }
  }

  /**
   * AI 配置高级参数设置键（存放在 uied_site_setting）
   * 说明：避免频繁改动 uied_ai_config 表结构，先用 JSON 做兼容扩展
   * @return {string} 设置键名
   */
  getAiConfigAdvancedSettingKey() {
    return 'ai_config_advanced_map';
  }

  /**
   * 规范化 AI 配置高级参数
   * @param {Object} payload - 原始参数
   * @param {Object} [fallback={}] - 兜底参数
   * @return {{modelPreset:string, reasoningEnabled:boolean, reasoningModel:string, thinkingBudget:number}}
   */
  normalizeAiConfigAdvanced(payload = {}, fallback = {}) {
    const source = payload && typeof payload === 'object' ? payload : {};
    const base = fallback && typeof fallback === 'object' ? fallback : {};
    const parseBool = value => {
      if (value === undefined || value === null || value === '') return undefined;
      if (typeof value === 'boolean') return value;
      if (typeof value === 'number') return value === 1;
      return [ '1', 'true', 'yes', 'on' ].includes(String(value).trim().toLowerCase());
    };
    const parseBudget = value => {
      const parsed = Number.parseInt(String(value ?? ''), 10);
      if (!Number.isInteger(parsed)) return undefined;
      return Math.max(0, Math.min(parsed, 65536));
    };
    const normalized = {
      modelPreset: String(
        source.modelPreset !== undefined ? source.modelPreset : (base.modelPreset || '')
      ).trim(),
      reasoningEnabled: base.reasoningEnabled === true,
      reasoningModel: String(
        source.reasoningModel !== undefined ? source.reasoningModel : (base.reasoningModel || '')
      ).trim(),
      thinkingBudget: Number.isInteger(Number(base.thinkingBudget))
        ? Math.max(0, Math.min(Number(base.thinkingBudget), 65536))
        : 0,
    };
    const reasoningEnabled = parseBool(source.reasoningEnabled);
    if (reasoningEnabled !== undefined) {
      normalized.reasoningEnabled = reasoningEnabled;
    }
    const thinkingBudget = parseBudget(source.thinkingBudget);
    if (thinkingBudget !== undefined) {
      normalized.thinkingBudget = thinkingBudget;
    }
    return normalized;
  }

  /**
   * 读取 AI 配置高级参数映射表
   * @return {Promise<Object>} 以配置ID为键的高级配置映射
   */
  async getAiConfigAdvancedMap() {
    const { app } = this;
    const [ setting ] = await app.model.query(
      'SELECT `value` FROM uied_site_setting WHERE `key` = ? LIMIT 1',
      {
        replacements: [ this.getAiConfigAdvancedSettingKey() ],
        type: app.Sequelize.QueryTypes.SELECT,
      }
    );
    if (!setting || !setting.value) return {};
    try {
      const parsed = JSON.parse(setting.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  /**
   * 保存 AI 配置高级参数映射表
   * @param {Object} data - 以配置ID为键的高级配置映射
   * @return {Promise<void>}
   */
  async saveAiConfigAdvancedMap(data = {}) {
    const { app } = this;
    const now = Math.floor(Date.now() / 1000);
    const value = JSON.stringify(data || {});
    await app.model.query(
      `INSERT INTO uied_site_setting (\`key\`, \`value\`, create_time, update_time)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), update_time = VALUES(update_time)`,
      {
        replacements: [ this.getAiConfigAdvancedSettingKey(), value, now, now ],
        type: app.Sequelize.QueryTypes.INSERT,
      }
    );
  }

  /**
   * 保存单个 AI 配置的高级参数
   * @param {number} configId - 配置ID
   * @param {Object} payload - 高级参数
   * @return {Promise<Object>} 保存后的高级参数
   */
  async saveAiConfigAdvancedById(configId, payload = {}) {
    const id = Number(configId || 0);
    if (!id) return this.normalizeAiConfigAdvanced(payload);
    const advancedMap = await this.getAiConfigAdvancedMap();
    const current = advancedMap[String(id)] || {};
    const nextValue = this.normalizeAiConfigAdvanced(payload, current);
    advancedMap[String(id)] = nextValue;
    await this.saveAiConfigAdvancedMap(advancedMap);
    return nextValue;
  }

  /**
   * 为配置对象附加高级参数
   * @param {Object} item - 基础配置对象
   * @param {Object} advancedMap - 高级参数映射
   * @return {Object} 合并后的配置对象
   */
  attachAiConfigAdvanced(item = {}, advancedMap = {}) {
    const configId = Number(item.id || 0);
    const extra = this.normalizeAiConfigAdvanced(
      advancedMap && typeof advancedMap === 'object' ? advancedMap[String(configId)] : {}
    );
    return {
      ...item,
      ...extra,
    };
  }

  /**
   * 判断请求参数是否携带 AI 配置高级字段
   * @param {Object} payload - 请求参数
   * @return {boolean} 是否包含高级字段
   */
  hasAiConfigAdvancedPayload(payload = {}) {
    const source = payload && typeof payload === 'object' ? payload : {};
    // 控制器会给未提交的字段补 undefined。显式关闭、清空和零预算仍需写入。
    return [ 'modelPreset', 'reasoningEnabled', 'reasoningModel', 'thinkingBudget' ]
      .some(key => Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined);
  }

  /**
   * 将思考模型参数注入请求体（兼容 OpenAI 风格扩展字段）
   * @param {Object} config - AI 配置（可能已含高级参数）
   * @param {Object} requestData - 原始请求体
   * @return {Object} 最终请求体
   */
  buildChatRequestData(config = {}, requestData = {}) {
    const advanced = this.normalizeAiConfigAdvanced(config);
    const nextData = { ...(requestData || {}) };
    const provider = String(config.provider || '').trim().toLowerCase();
    if (advanced.reasoningEnabled && advanced.reasoningModel) {
      nextData.model = advanced.reasoningModel;
    }
    if (
      advanced.reasoningEnabled &&
      provider === 'siliconflow' &&
      Number(advanced.thinkingBudget || 0) > 0
    ) {
      nextData.thinking_budget = Number(advanced.thinkingBudget);
    }
    // SiliconFlow 推理模式兼容：显式透传 enable_thinking，避免仅切模型但服务端未进入推理流。
    if (
      provider === 'siliconflow' &&
      !Object.prototype.hasOwnProperty.call(nextData, 'enable_thinking')
    ) {
      nextData.enable_thinking = !!advanced.reasoningEnabled;
    }
    return nextData;
  }

  /**
   * 获取所有已启用 AI 配置（默认配置优先）
   * @return {Promise<Array<{id:number,name:string,provider:string,apiUrl:string,apiKey:string,model:string,isDefault:boolean}>>}
   */
  async getEnabledConfigs() {
    const { app } = this;
    const rows = await app.model.query(
      'SELECT * FROM uied_ai_config WHERE is_enabled = 1 ORDER BY is_default DESC, id DESC',
      { type: app.Sequelize.QueryTypes.SELECT }
    );
    const advancedMap = await this.getAiConfigAdvancedMap();
    return (rows || []).map(item => this.attachAiConfigAdvanced({
      id: Number(item.id || 0),
      name: String(item.name || ''),
      provider: String(item.provider || ''),
      apiUrl: String(item.api_url || ''),
      apiKey: String(item.api_key || ''),
      model: String(item.model || ''),
      isDefault: Number(item.is_default || 0) === 1,
    }, advancedMap));
  }

  /**
   * 判断错误是否为连接类问题
   * @param {Error|any} error - 异常对象
   * @return {boolean} 是否连接类错误
   */
  isNetworkError(error) {
    const text = String(error?.message || error || '').toLowerCase();
    return (
      text.includes('connect timeout') ||
      text.includes('socket hang up') ||
      text.includes('econnrefused') ||
      text.includes('enotfound') ||
      text.includes('timed out') ||
      text.includes('network error')
    );
  }

  /**
   * 判断错误是否为 TLS 证书链校验问题
   * @param {Error|any} error - 异常对象
   * @return {boolean} 是否证书校验错误
   */
  isTlsCertificateError(error) {
    const text = String(error?.message || error || '').toLowerCase();
    return (
      text.includes('unable to get local issuer certificate') ||
      text.includes('unable to verify the first certificate') ||
      text.includes('self signed certificate') ||
      text.includes('self-signed certificate') ||
      text.includes('certificate has expired') ||
      text.includes('hostname/ip does not match certificate')
    );
  }

  /**
   * 调用聊天补全接口（证书链失败时自动降级重试一次）
   * 说明：仅在 TLS 校验错误时，使用 rejectUnauthorized=false 进行一次兜底重试
   * @param {Object} options - 请求参数
   * @param {string} options.url - 请求地址
   * @param {string} options.apiKey - API Key
   * @param {Object} options.data - 请求体
   * @param {number} [options.timeout=30000] - 超时时间（毫秒）
   * @param {boolean} [options.streaming=false] - 是否以流式模式返回上游响应流
   * @return {Promise<any>} HTTP 响应
   */
  async requestChatCompletions(options = {}) {
    const { ctx } = this;
    const url = String(options.url || '').trim();
    const apiKey = String(options.apiKey || '').trim();
    const timeout = Number(options.timeout || 30000);
    const streaming = options.streaming === true;
    const data = options.data || {};
    const baseOptions = {
      method: 'POST',
      contentType: 'json',
      data,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: streaming ? 'text/event-stream' : 'application/json',
      },
      timeout,
      dataType: streaming ? 'text' : 'json',
      streaming,
    };

    try {
      return await ctx.curl(url, baseOptions);
    } catch (error) {
      if (!this.isTlsCertificateError(error)) {
        throw error;
      }
      ctx.logger.warn(
        `AI 请求证书校验失败，准备使用不校验证书模式重试一次: ${error?.message || error}`
      );
      try {
        return await ctx.curl(url, {
          ...baseOptions,
          rejectUnauthorized: false,
        });
      } catch (retryError) {
        if (!this.isTlsCertificateError(retryError) || String(this.app.config.env || '').trim() === 'prod') {
          throw retryError;
        }
        ctx.logger.warn(
          `AI 不校验证书重试仍失败，准备在开发环境使用 NODE_TLS_REJECT_UNAUTHORIZED=0 再重试一次: ${retryError?.message || retryError}`
        );
        const prevTlsEnv = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
        process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
        try {
          return await ctx.curl(url, baseOptions);
        } finally {
          if (prevTlsEnv === undefined) {
            delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
          } else {
            process.env.NODE_TLS_REJECT_UNAUTHORIZED = prevTlsEnv;
          }
        }
      }
    }
  }

  /**
   * 将 AI 异常转换为更可读的中文提示
   * @param {Error|any} error - 原始异常
   * @param {Array<{name:string,provider:string}>} configs - 已尝试的配置列表
   * @return {string} 可读错误文案
   */
  formatChatError(error, configs = []) {
    const message = String(error?.message || error || '').trim();
    const configHint = configs.length
      ? `已尝试配置：${configs.map(item => `${item.name || '未命名'}(${item.provider || 'unknown'})`).join('、')}`
      : '请检查 AI 助手配置';
    if (!message) {
      return `AI 对话失败。${configHint}`;
    }
    if (this.isTlsCertificateError(error)) {
      return `AI 处理失败：SSL 证书校验失败。${configHint}`;
    }
    if (this.isNetworkError(error)) {
      return `AI 处理失败：连接超时或网络不可达。${configHint}`;
    }
    if (/401|unauthorized|invalid api key/i.test(message)) {
      return `AI 处理失败：API Key 无效或已失效。${configHint}`;
    }
    if (/429|rate limit|too many requests/i.test(message)) {
      return `AI 处理失败：请求过于频繁，请稍后重试。${configHint}`;
    }
    return `AI 处理失败：${message}`;
  }

  /**
   * 获取所有 AI 配置
   */
  async list() {
    const { app } = this;

    const configs = await app.model.query(
      'SELECT * FROM uied_ai_config ORDER BY create_time DESC',
      { type: app.Sequelize.QueryTypes.SELECT }
    );

    const advancedMap = await this.getAiConfigAdvancedMap();
    // 隐藏 API Key 的部分内容
    return configs.map(c => this.attachAiConfigAdvanced({
      id: c.id,
      name: c.name,
      provider: c.provider,
      apiUrl: c.api_url,
      apiKey: c.api_key ? `${c.api_key.slice(0, 8)}...${c.api_key.slice(-4)}` : '',
      model: c.model,
      enabled: c.is_enabled === 1,
      isDefault: c.is_default === 1,
      createdAt: c.create_time,
    }, advancedMap));
  }

  /**
   * 获取默认启用的 AI 配置
   */
  async getDefault() {
    const { app } = this;

    let [ config ] = await app.model.query(
      'SELECT * FROM uied_ai_config WHERE is_enabled = 1 AND is_default = 1 LIMIT 1',
      { type: app.Sequelize.QueryTypes.SELECT }
    );

    if (!config) {
      [ config ] = await app.model.query(
        'SELECT * FROM uied_ai_config WHERE is_enabled = 1 LIMIT 1',
        { type: app.Sequelize.QueryTypes.SELECT }
      );
    }

    if (!config) return null;

    const advancedMap = await this.getAiConfigAdvancedMap();
    return this.attachAiConfigAdvanced({
      id: config.id,
      name: config.name,
      provider: config.provider,
      apiUrl: config.api_url,
      apiKey: config.api_key,
      model: config.model,
    }, advancedMap);
  }

  /**
   * 按 ID 获取 AI 配置详情（后台编辑使用，返回完整 API Key）
   * @param {number|string} id - 配置ID
   * @return {Promise<Object|null>} 配置详情
   */
  async getDetail(id) {
    const { app } = this;
    const configId = Number.parseInt(String(id || ''), 10);
    if (!configId) return null;
    const [ config ] = await app.model.query(
      'SELECT * FROM uied_ai_config WHERE id = ? LIMIT 1',
      { replacements: [ configId ], type: app.Sequelize.QueryTypes.SELECT }
    );
    if (!config) return null;
    const advancedMap = await this.getAiConfigAdvancedMap();
    return this.attachAiConfigAdvanced({
      id: Number(config.id || 0),
      name: String(config.name || ''),
      provider: String(config.provider || ''),
      apiUrl: String(config.api_url || ''),
      apiKey: String(config.api_key || ''),
      model: String(config.model || ''),
      enabled: Number(config.is_enabled || 0) === 1,
      isDefault: Number(config.is_default || 0) === 1,
      createdAt: Number(config.create_time || 0),
    }, advancedMap);
  }

  /**
   * 创建 AI 配置
   */
  async add(data) {
    const { app } = this;
    const now = Math.floor(Date.now() / 1000);

    // 如果设为默认，取消其他默认配置
    if (data.isDefault) {
      await app.model.query(
        'UPDATE uied_ai_config SET is_default = 0',
        { type: app.Sequelize.QueryTypes.UPDATE }
      );
    }

    const [ result ] = await app.model.query(
      `INSERT INTO uied_ai_config (name, provider, api_url, api_key, model, is_enabled, is_default, create_time, update_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      {
        replacements: [
          data.name,
          data.provider || 'siliconflow',
          data.apiUrl,
          data.apiKey,
          data.model,
          data.enabled !== false ? 1 : 0,
          data.isDefault ? 1 : 0,
          now,
          now,
        ],
        type: app.Sequelize.QueryTypes.INSERT,
      }
    );

    if (this.hasAiConfigAdvancedPayload(data)) {
      await this.saveAiConfigAdvancedById(result, data);
    }
    return { id: result, ...data };
  }

  /**
   * 更新 AI 配置
   */
  async edit(data) {
    const { app } = this;
    const now = Math.floor(Date.now() / 1000);

    // 如果设为默认，取消其他默认配置
    if (data.isDefault) {
      await app.model.query(
        'UPDATE uied_ai_config SET is_default = 0 WHERE id != ?',
        { replacements: [ data.id ], type: app.Sequelize.QueryTypes.UPDATE }
      );
    }

    const updates = [];
    const values = [];

    if (data.name !== undefined) { updates.push('name = ?'); values.push(data.name); }
    if (data.provider !== undefined) { updates.push('provider = ?'); values.push(data.provider); }
    if (data.apiUrl !== undefined) { updates.push('api_url = ?'); values.push(data.apiUrl); }
    if (data.apiKey !== undefined) { updates.push('api_key = ?'); values.push(data.apiKey); }
    if (data.model !== undefined) { updates.push('model = ?'); values.push(data.model); }
    if (data.enabled !== undefined) { updates.push('is_enabled = ?'); values.push(data.enabled ? 1 : 0); }
    if (data.isDefault !== undefined) { updates.push('is_default = ?'); values.push(data.isDefault ? 1 : 0); }

    updates.push('update_time = ?');
    values.push(now);
    values.push(data.id);

    await app.model.query(
      `UPDATE uied_ai_config SET ${updates.join(', ')} WHERE id = ?`,
      { replacements: values, type: app.Sequelize.QueryTypes.UPDATE }
    );

    if (this.hasAiConfigAdvancedPayload(data)) {
      await this.saveAiConfigAdvancedById(data.id, data);
    }

    return data;
  }

  /**
   * 删除 AI 配置
   */
  async del(id) {
    const { app } = this;
    const configId = Number(id || 0);

    await app.model.query(
      'DELETE FROM uied_ai_config WHERE id = ?',
      { replacements: [ configId ], type: app.Sequelize.QueryTypes.DELETE }
    );

    if (configId) {
      const advancedMap = await this.getAiConfigAdvancedMap();
      if (advancedMap[String(configId)] !== undefined) {
        delete advancedMap[String(configId)];
        await this.saveAiConfigAdvancedMap(advancedMap);
      }
    }
  }

  /**
   * 获取当前 AI 配置（用于前端页面）
   */
  async getConfig() {
    const { app } = this;

    // 获取默认配置或第一个配置
    let [ config ] = await app.model.query(
      'SELECT * FROM uied_ai_config WHERE is_default = 1 LIMIT 1',
      { type: app.Sequelize.QueryTypes.SELECT }
    );

    if (!config) {
      [ config ] = await app.model.query(
        'SELECT * FROM uied_ai_config LIMIT 1',
        { type: app.Sequelize.QueryTypes.SELECT }
      );
    }

    if (!config) {
      return {
        enabled: false,
        provider: 'siliconflow',
        apiKey: '',
        apiUrl: 'https://api.siliconflow.cn/v1/chat/completions',
        model: 'deepseek-ai/DeepSeek-V3.2',
        modelPreset: 'siliconflow.chat.deepseek-v3.2',
        reasoningEnabled: false,
        reasoningModel: '',
        thinkingBudget: 0,
        maxTokens: 2000,
        temperature: 0.7,
      };
    }

    const provider = String(config.provider || 'siliconflow').trim().toLowerCase() || 'siliconflow';
    const advancedMap = await this.getAiConfigAdvancedMap();
    return this.attachAiConfigAdvanced({
      id: config.id,
      enabled: config.is_enabled === 1,
      provider,
      apiKey: config.api_key || '',
      apiUrl: this.resolveChatApiUrl(provider, config.api_url || ''),
      model: this.resolveChatModel(provider, config.model || ''),
      maxTokens: 2000,
      temperature: 0.7,
    }, advancedMap);
  }

  /**
   * 保存 AI 配置（用于前端页面）
   */
  async saveConfig(data) {
    const { app } = this;
    const now = Math.floor(Date.now() / 1000);

    // 检查是否有现有配置
    const [ existing ] = await app.model.query(
      'SELECT id FROM uied_ai_config WHERE is_default = 1 LIMIT 1',
      { type: app.Sequelize.QueryTypes.SELECT }
    );

    if (existing) {
      // 更新现有配置
      await app.model.query(
        `UPDATE uied_ai_config SET 
          provider = ?, api_url = ?, api_key = ?, model = ?, is_enabled = ?, update_time = ?
         WHERE id = ?`,
        {
          replacements: [
            data.provider || 'siliconflow',
            data.apiUrl || '',
            data.apiKey || '',
            data.model || this.resolveProviderDefaultModel(data.provider || 'siliconflow'),
            data.enabled ? 1 : 0,
            now,
            existing.id,
          ],
          type: app.Sequelize.QueryTypes.UPDATE,
        }
      );
      if (this.hasAiConfigAdvancedPayload(data)) {
        await this.saveAiConfigAdvancedById(existing.id, data);
      }
      return { id: existing.id, ...data };
    }
    // 创建新配置
    const [ result ] = await app.model.query(
      `INSERT INTO uied_ai_config (name, provider, api_url, api_key, model, is_enabled, is_default, create_time, update_time)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      {
        replacements: [
          'default',
          data.provider || 'siliconflow',
          data.apiUrl || '',
          data.apiKey || '',
          data.model || this.resolveProviderDefaultModel(data.provider || 'siliconflow'),
          data.enabled ? 1 : 0,
          now,
          now,
        ],
        type: app.Sequelize.QueryTypes.INSERT,
      }
    );
    if (this.hasAiConfigAdvancedPayload(data)) {
      await this.saveAiConfigAdvancedById(result, data);
    }
    return { id: result, ...data };

  }

  /**
   * 测试 AI 连接
   */
  async testConnection(provider, apiKey, apiUrl, options = {}) {
    if (!apiKey) {
      return { success: false, message: '请提供 API Key' };
    }

    try {
      const testUrl = this.resolveChatApiUrl(provider, apiUrl);
      const testModel = this.resolveChatModel(provider, options.model || '');
      const requestConfig = {
        provider: String(provider || '').trim().toLowerCase(),
        reasoningEnabled: !!options.reasoningEnabled,
        reasoningModel: String(options.reasoningModel || '').trim(),
        thinkingBudget: Number.parseInt(String(options.thinkingBudget ?? ''), 10) || 0,
      };

      const response = await this.requestChatCompletions({
        url: testUrl,
        apiKey,
        data: this.buildChatRequestData(requestConfig, {
          model: testModel,
          messages: [{ role: 'user', content: 'Hello' }],
          max_tokens: 5,
        }),
        timeout: 10000,
      });

      if (response.status === 200) {
        return { success: true };
      }
      return { success: false, message: `API 返回错误: ${response.status}` };

    } catch (error) {
      return { success: false, message: error.message || '连接失败' };
    }
  }

  /**
   * AI 生成网站信息
   */
  async generateWebsiteInfo(url, testMode = false) {
    const { ctx } = this;

    // 测试模式 - 返回模拟数据
    if (testMode) {
      let domain = '';
      try {
        const urlObj = new URL(url);
        domain = urlObj.hostname.replace('www.', '');
      } catch (error) {
        domain = url;
      }

      return {
        name: `${domain} 网站`,
        description: `这是 ${domain} 的网站描述。该网站提供优质的服务和内容，是用户的理想选择。`,
        tags: '工具,在线服务,推荐',
      };
    }

    // 获取 AI 配置
    const config = await this.getDefault();
    if (!config) {
      throw new Error('没有可用的 AI 配置，请先在系统设置中配置 AI');
    }
    const requestUrl = this.resolveChatApiUrl(config.provider, config.apiUrl);
    const requestModel = this.resolveChatModel(config.provider, config.model);

    // 构建提示词
    const prompt = `请根据以下网站URL，生成网站的相关信息。请直接返回JSON格式，不要有其他内容。

网站URL: ${url}

请返回以下JSON格式（确保是有效的JSON）:
{
  "name": "网站名称（简短，2-10个字）",
  "description": "网站描述（50-100字，描述网站的主要功能和特点）",
  "tags": ["标签1", "标签2", "标签3"]
}`;

    const startTime = Date.now();
    let tokensUsed = 0;

    try {
      // 调用 AI API
      const response = await this.requestChatCompletions({
        url: requestUrl,
        apiKey: config.apiKey,
        data: this.buildChatRequestData(config, {
          model: requestModel,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          max_tokens: 500,
        }),
        timeout: 30000,
      });

      if (response.status !== 200) {
        throw new Error('AI API 调用失败');
      }

      const content = response.data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('AI 返回内容为空');
      }

      tokensUsed = response.data.usage?.total_tokens || 0;

      // 解析 JSON
      let jsonStr = content;
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1].trim();
      }

      const result = JSON.parse(jsonStr);
      const generated = {
        name: result.name || '',
        description: result.description || '',
        tags: Array.isArray(result.tags) ? result.tags.join(',') : '',
      };

      // 记录成功日志
      const durationMs = Date.now() - startTime;
      try {
        await ctx.service.uied.aiUsageLog.add({
          configId: config.id || 0,
          featureType: 'generate',
          requestContent: `生成网站信息: ${url}`,
          responseStatus: 'success',
          tokensUsed,
          durationMs,
        });
      } catch (logErr) {
        ctx.logger.error('AI日志记录失败:', logErr);
      }

      return generated;
    } catch (error) {
      // 记录失败日志
      const durationMs = Date.now() - startTime;
      try {
        await ctx.service.uied.aiUsageLog.add({
          configId: config.id || 0,
          featureType: 'generate',
          requestContent: `生成网站信息: ${url}`,
          responseStatus: 'failed',
          errorMessage: error.message || 'AI 生成失败',
          tokensUsed: 0,
          durationMs,
        });
      } catch (logErr) {
        ctx.logger.error('AI日志记录失败:', logErr);
      }
      throw error;
    }
  }

  /**
   * 获取“批量导入文章/网址”AI 配置默认值
   * @return {{
   *  articleBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  websiteBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  network: {allowInsecureTls: boolean, insecureDomains: Array<string>}
   * }}
   */
  getDefaultImportConfig() {
    return {
      articleBatchImport: {
        enabled: true,
        model: '',
        promptTemplate: DEFAULT_ARTICLE_BATCH_IMPORT_PROMPT,
      },
      websiteBatchImport: {
        enabled: true,
        model: '',
        promptTemplate: DEFAULT_WEBSITE_BATCH_IMPORT_PROMPT,
      },
      network: {
        allowInsecureTls: true,
        insecureDomains: [ ...DEFAULT_IMPORT_INSECURE_DOMAINS ],
      },
    };
  }

  /**
   * 规范化域名白名单（支持数组/逗号文本/换行文本）
   * @param {Array<string>|string} input - 原始输入
   * @param {Array<string>} fallback - 默认值
   * @return {Array<string>}
   */
  normalizeInsecureDomainList(input, fallback = []) {
    const source = Array.isArray(input) ? input : String(input || '')
      .split(/[\n,;\s]+/);
    const list = source
      .map(item => String(item || '').trim().toLowerCase())
      .filter(Boolean)
      .map(item => item.replace(/^https?:\/\//, ''))
      .map(item => item.replace(/\/+$/, ''))
      .filter(item => /^[a-z0-9.-]+$/.test(item));
    const merged = list.length
      ? list
      : (Array.isArray(fallback) ? fallback.map(item => String(item || '').trim().toLowerCase()).filter(Boolean) : []);
    return Array.from(new Set(merged));
  }

  /**
   * 规范化导入网络配置（证书容错）
   * @param {Object} networkConfig - 原始网络配置
   * @param {{allowInsecureTls:boolean,insecureDomains:Array<string>}} defaultConfig - 默认配置
   * @return {{allowInsecureTls:boolean,insecureDomains:Array<string>}}
   */
  normalizeImportNetworkConfig(networkConfig = {}, defaultConfig = {}) {
    const source = networkConfig && typeof networkConfig === 'object' ? networkConfig : {};
    const allowInsecureTls = source.allowInsecureTls !== undefined
      ? Boolean(source.allowInsecureTls)
      : Boolean(defaultConfig.allowInsecureTls);
    const insecureDomains = this.normalizeInsecureDomainList(
      source.insecureDomains,
      defaultConfig.insecureDomains || []
    );
    return {
      allowInsecureTls,
      insecureDomains,
    };
  }

  /**
   * 规范化单个导入模块配置，兼容历史字段命名
   * @param {Object} moduleConfig - 模块配置
   * @param {{enabled:boolean,model:string,promptTemplate:string}} defaultConfig - 默认配置
   * @return {{enabled:boolean,model:string,promptTemplate:string}}
   */
  normalizeImportModuleConfig(moduleConfig = {}, defaultConfig = {}) {
    const source = moduleConfig && typeof moduleConfig === 'object' ? moduleConfig : {};
    const enabled = source.enabled !== false;
    const model = String(source.model || source.aiModel || defaultConfig.model || '').trim();
    const promptTemplate = String(
      source.promptTemplate
      || source.aiPromptTemplate
      || defaultConfig.promptTemplate
      || ''
    ).trim();
    return {
      enabled,
      model,
      promptTemplate: promptTemplate || String(defaultConfig.promptTemplate || '').trim(),
    };
  }

  /**
   * 规范化导入配置
   * @param {Object} config - 原始配置
   * @return {{
   *  articleBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  websiteBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  network: {allowInsecureTls: boolean, insecureDomains: Array<string>}
   * }}
   */
  normalizeImportConfig(config = {}) {
    const defaults = this.getDefaultImportConfig();
    const source = config && typeof config === 'object' ? config : {};
    const networkSource = source.network && typeof source.network === 'object'
      ? source.network
      : (source.remoteImageTransfer && typeof source.remoteImageTransfer === 'object' ? source.remoteImageTransfer : {});
    return {
      articleBatchImport: this.normalizeImportModuleConfig(
        source.articleBatchImport,
        defaults.articleBatchImport
      ),
      websiteBatchImport: this.normalizeImportModuleConfig(
        source.websiteBatchImport,
        defaults.websiteBatchImport
      ),
      network: this.normalizeImportNetworkConfig(
        networkSource,
        defaults.network
      ),
    };
  }

  /**
   * 获取“批量导入”AI 配置（AI 助手管理中心化配置）
   * @return {Promise<{
   *  articleBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  websiteBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  network: {allowInsecureTls: boolean, insecureDomains: Array<string>}
   * }>}
   */
  async getImportConfig() {
    const setting = await this.ctx.service.uied.setting.get('aiImportConfig');
    return this.normalizeImportConfig(setting || {});
  }

  /**
   * 保存“批量导入”AI 配置
   * @param {Object} data - 导入配置
   * @return {Promise<{
   *  articleBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  websiteBatchImport: {enabled: boolean, model: string, promptTemplate: string},
   *  network: {allowInsecureTls: boolean, insecureDomains: Array<string>}
   * }>}
   */
  async saveImportConfig(data = {}) {
    const normalized = this.normalizeImportConfig(data);
    await this.ctx.service.uied.setting.save({
      aiImportConfig: normalized,
    });
    return normalized;
  }

  /**
   * 获取“导入模板库”默认配置
   * @return {{article: Array<Object>, website: Array<Object>}}
   */
  getDefaultImportTemplatePresets() {
    const clone = value => JSON.parse(JSON.stringify(value));
    return {
      article: clone(DEFAULT_ARTICLE_IMPORT_TEMPLATE_PRESETS),
      website: clone(DEFAULT_WEBSITE_IMPORT_TEMPLATE_PRESETS),
    };
  }

  /**
   * 规范化单个模板项
   * @param {Object} item 模板项
   * @param {number} index 模板索引
   * @param {'article'|'website'} moduleType 模块类型
   * @param {Object} fallback 默认模板
   * @return {{id:string,name:string,description:string,model:string,promptTemplate:string,sort:number,enabled:boolean}}
   */
  normalizeImportTemplatePresetItem(item = {}, index = 0, moduleType = 'article', fallback = {}) {
    const source = item && typeof item === 'object' ? item : {};
    const fallbackPrompt = String(fallback?.promptTemplate || '').trim();
    const fallbackId = `${moduleType}_preset_${index + 1}`;
    const normalizedId = String(source.id || '').trim().slice(0, 64) || fallbackId;
    const normalizedName = String(source.name || '').trim().slice(0, 60) || `模板 ${index + 1}`;
    const normalizedDescription = String(source.description || '').trim().slice(0, 120);
    const normalizedModel = String(source.model || '').trim().slice(0, 120);
    const normalizedPrompt = String(source.promptTemplate || '').trim().slice(0, 12000) || fallbackPrompt;
    const normalizedSort = Number.isFinite(Number(source.sort))
      ? Number(source.sort)
      : (index + 1) * 10;
    return {
      id: normalizedId,
      name: normalizedName,
      description: normalizedDescription,
      model: normalizedModel,
      promptTemplate: normalizedPrompt,
      sort: normalizedSort,
      enabled: source.enabled !== false,
    };
  }

  /**
   * 规范化指定模块模板列表（去重、排序、兜底默认模板）
   * @param {Array<Object>} list 模板列表
   * @param {'article'|'website'} moduleType 模块类型
   * @return {Array<Object>}
   */
  normalizeImportTemplatePresetList(list = [], moduleType = 'article') {
    const defaults = this.getDefaultImportTemplatePresets()[moduleType] || [];
    const sourceList = Array.isArray(list) ? list : [];
    const normalizedList = sourceList.map((item, index) =>
      this.normalizeImportTemplatePresetItem(item, index, moduleType, defaults[index] || defaults[0] || {})
    );
    const finalList = normalizedList.length > 0
      ? normalizedList
      : defaults.map((item, index) =>
        this.normalizeImportTemplatePresetItem(item, index, moduleType, defaults[index] || defaults[0] || {})
      );
    const idSet = new Set();
    finalList.forEach((item, index) => {
      let presetId = String(item.id || '').trim();
      if (!presetId || idSet.has(presetId)) {
        presetId = `${moduleType}_preset_${index + 1}`;
      }
      idSet.add(presetId);
      item.id = presetId;
    });
    return finalList
      .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
      .map((item, index) => ({
        ...item,
        sort: (index + 1) * 10,
      }));
  }

  /**
   * 规范化导入模板库配置
   * @param {Object} data 原始配置
   * @return {{article: Array<Object>, website: Array<Object>}}
   */
  normalizeImportTemplatePresets(data = {}) {
    const source = data && typeof data === 'object' ? data : {};
    return {
      article: this.normalizeImportTemplatePresetList(source.article, 'article'),
      website: this.normalizeImportTemplatePresetList(source.website, 'website'),
    };
  }

  /**
   * 获取导入模板库（后台可配置）
   * @return {Promise<{article: Array<Object>, website: Array<Object>}>}
   */
  async getImportTemplatePresets() {
    const setting = await this.ctx.service.uied.setting.get('aiImportTemplatePresets');
    return this.normalizeImportTemplatePresets(setting || {});
  }

  /**
   * 保存导入模板库
   * @param {Object} data 模板库配置
   * @return {Promise<{article: Array<Object>, website: Array<Object>}>}
   */
  async saveImportTemplatePresets(data = {}) {
    const normalized = this.normalizeImportTemplatePresets(data);
    await this.ctx.service.uied.setting.save({
      aiImportTemplatePresets: normalized,
    });
    return normalized;
  }

  /**
   * 获取 AI 功能开关配置
   * 从 uied_site_setting 表读取 ai_feature_toggle 配置
   * 未配置时返回默认值（全部启用）
   */
  async getFeatureToggle() {
    const { app } = this;

    const defaultToggle = {
      aiEnabled: true,
      aiSearch: true,
      aiGenerate: true,
      aiChat: true,
    };

    const [ setting ] = await app.model.query(
      'SELECT `value` FROM uied_site_setting WHERE `key` = ?',
      { replacements: [ 'ai_feature_toggle' ], type: app.Sequelize.QueryTypes.SELECT }
    );

    if (!setting) return defaultToggle;

    try {
      const parsed = JSON.parse(setting.value);
      return {
        aiEnabled: parsed.aiEnabled !== undefined ? parsed.aiEnabled : defaultToggle.aiEnabled,
        aiSearch: parsed.aiSearch !== undefined ? parsed.aiSearch : defaultToggle.aiSearch,
        aiGenerate: parsed.aiGenerate !== undefined ? parsed.aiGenerate : defaultToggle.aiGenerate,
        aiChat: parsed.aiChat !== undefined ? parsed.aiChat : defaultToggle.aiChat,
      };
    } catch (error) {
      return defaultToggle;
    }
  }

  /**
   * 保存 AI 功能开关配置
   * 使用 INSERT ... ON DUPLICATE KEY UPDATE 确保幂等
   */
  async saveFeatureToggle(data) {
    const { app } = this;
    const now = Math.floor(Date.now() / 1000);

    const toggleData = {
      aiEnabled: !!data.aiEnabled,
      aiSearch: !!data.aiSearch,
      aiGenerate: !!data.aiGenerate,
      aiChat: !!data.aiChat,
    };

    const valueStr = JSON.stringify(toggleData);

    await app.model.query(
      `INSERT INTO uied_site_setting (\`key\`, \`value\`, create_time, update_time)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE \`value\` = ?, update_time = ?`,
      {
        replacements: [ 'ai_feature_toggle', valueStr, now, now, valueStr, now ],
        type: app.Sequelize.QueryTypes.INSERT,
      }
    );

    return toggleData;
  }

  /**
   * 批量生成网站信息
   * 遍历网站列表，逐个调用 AI 生成描述和标签
   * 失败项记录错误继续处理，不持久化结果（等待确认）
   * @param {number[]} websiteIds - 要生成的网站 ID 列表
   * @param {string[]} fields - 要生成的字段列表，如 ['description', 'tags']
   * @return {Object} 包含 taskId、total 和 results 的结果对象
   */
  async batchGenerate(websiteIds, fields = [ 'description', 'tags' ]) {
    const { ctx, app } = this;
    const taskId = `batch_${Date.now()}`;
    const results = [];

    // 获取默认 AI 配置（用于日志记录 configId）
    const config = await this.getDefault();
    const configId = config?.id || 0;

    // 查询所有目标网站的基本信息
    const websites = await app.model.query(
      'SELECT id, name, url, description, tags FROM uied_website WHERE id IN (?) AND is_delete = 0',
      { replacements: [ websiteIds.length > 0 ? websiteIds : [ 0 ] ], type: app.Sequelize.QueryTypes.SELECT }
    );

    // 建立 id -> website 映射，方便查找
    const websiteMap = {};
    for (const w of websites) {
      websiteMap[w.id] = w;
    }

    // 逐个处理每个网站
    for (const websiteId of websiteIds) {
      const website = websiteMap[websiteId];

      // 网站不存在的情况
      if (!website) {
        results.push({
          websiteId,
          name: '',
          status: 'failed',
          error: '网站不存在或已删除',
        });
        continue;
      }

      const startTime = Date.now();
      try {
        // 调用现有的 generateWebsiteInfo 方法生成信息
        const generated = await this.generateWebsiteInfo(website.url);

        const result = {
          websiteId: website.id,
          name: website.name,
          status: 'success',
        };

        // 根据请求的字段返回对应的生成结果
        if (fields.includes('description')) {
          result.description = generated.description || '';
        }
        if (fields.includes('tags')) {
          result.tags = generated.tags || '';
        }

        results.push(result);

        // 记录成功的 AI 使用日志
        const durationMs = Date.now() - startTime;
        try {
          await ctx.service.uied.aiUsageLog.add({
            configId,
            featureType: 'batch_generate',
            requestContent: `批量生成: ${website.name} (${website.url})`,
            responseStatus: 'success',
            tokensUsed: 0,
            durationMs,
          });
        } catch (logErr) {
          // 日志记录失败不影响主流程
          ctx.logger.error('批量生成日志记录失败:', logErr);
        }
      } catch (error) {
        // 失败项记录错误，继续处理下一个
        results.push({
          websiteId: website.id,
          name: website.name,
          status: 'failed',
          error: error.message || 'AI 生成失败',
        });

        // 记录失败的 AI 使用日志
        const durationMs = Date.now() - startTime;
        try {
          await ctx.service.uied.aiUsageLog.add({
            configId,
            featureType: 'batch_generate',
            requestContent: `批量生成: ${website.name} (${website.url})`,
            responseStatus: 'failed',
            errorMessage: error.message || 'AI 生成失败',
            tokensUsed: 0,
            durationMs,
          });
        } catch (logErr) {
          ctx.logger.error('批量生成日志记录失败:', logErr);
        }
      }
    }

    return {
      taskId,
      total: websiteIds.length,
      results,
    };
  }

  /**
   * 批量确认生成结果
   * 将管理员确认的批量生成结果保存到数据库
   * @param {Array<{websiteId: number, description?: string, tags?: string}>} results - 确认的结果列表
   * @return {Object} 包含 updated（成功数）和 failed（失败数）的结果
   */
  async batchConfirm(results) {
    const { app } = this;
    const now = Math.floor(Date.now() / 1000);
    let updated = 0;
    let failed = 0;

    for (const item of results) {
      try {
        const updates = [];
        const values = [];

        if (item.description !== undefined) {
          updates.push('description = ?');
          values.push(item.description);
        }
        if (item.tags !== undefined) {
          updates.push('tags = ?');
          values.push(item.tags);
        }

        // 没有需要更新的字段则跳过
        if (updates.length === 0) {
          continue;
        }

        updates.push('update_time = ?');
        values.push(now);
        values.push(item.websiteId);

        await app.model.query(
          `UPDATE uied_website SET ${updates.join(', ')} WHERE id = ? AND is_delete = 0`,
          { replacements: values, type: app.Sequelize.QueryTypes.UPDATE }
        );

        updated++;
      } catch (error) {
        failed++;
      }
    }

    return { updated, failed };
  }

  /**
   * 构建网站详情生成提示词（支持批量导入时自定义模板）。
   * 可用占位符：{websiteName} {websiteUrl} {websiteDescription} {websiteTags}
   * @param {Object} website 网站信息
   * @param {string[]} tags 标签列表
   * @param {string} promptTemplateOverride 自定义提示词模板
   * @return {string}
   */
  buildWebsiteDetailPrompt(website = {}, tags = [], promptTemplateOverride = '') {
    const defaultPrompt = `请为以下网站生成一篇详细的介绍内容，用于网站详情页展示。请直接返回 HTML 格式内容，不要包含 \`\`\` 代码块标记。

网站名称: {websiteName}
网站URL: {websiteUrl}
网站描述: {websiteDescription}
标签: {websiteTags}

要求：
1. 使用 HTML 标签格式化内容（h2, h3, p, ul, li, strong 等）
2. 内容包含：网站简介、主要功能/特点、适用人群、使用场景
3. 内容长度 300-600 字
4. 语言风格专业但易读
5. 不要包含虚假信息，基于网站名称和描述合理推断`;
    const template = String(promptTemplateOverride || '').trim() || defaultPrompt;
    const safeTemplate = template.slice(0, 6000);
    const variableMap = {
      websiteName: String(website?.name || '').trim() || '未命名网站',
      websiteUrl: String(website?.url || '').trim() || '',
      websiteDescription: String(website?.description || '').trim() || '无',
      websiteTags: Array.isArray(tags) && tags.length > 0 ? tags.join(', ') : '无',
    };
    return safeTemplate.replace(/\{(websiteName|websiteUrl|websiteDescription|websiteTags)\}/g, (_, key) => {
      return String(variableMap[key] || '');
    });
  }

  /**
   * AI 生成网站详情内容
   * 根据网站信息生成富文本 HTML 详情内容
   * @param {number} websiteId - 网站ID
   * @param {{modelOverride?: string, promptTemplateOverride?: string}} [options] 生成参数
   * @return {Object} 包含 content 的结果
   */
  async generateDetailContent(websiteId, options = {}) {
    const { ctx, app } = this;

    // 获取网站信息
    const [ website ] = await app.model.query(
      'SELECT id, name, url, description, tags FROM uied_website WHERE id = ? AND is_delete = 0',
      { replacements: [ websiteId ], type: app.Sequelize.QueryTypes.SELECT }
    );

    if (!website) {
      throw new Error('网站不存在');
    }

    // 获取 AI 配置
    const config = await this.getDefault();
    if (!config) {
      throw new Error('没有可用的 AI 配置，请先在系统设置中配置 AI');
    }
    const requestUrl = this.resolveChatApiUrl(config.provider, config.apiUrl);
    const modelOverride = String(options?.modelOverride || '').trim();
    const promptTemplateOverride = String(options?.promptTemplateOverride || '').trim();
    const requestModel = this.resolveChatModel(config.provider, modelOverride || config.model);

    const tags = website.tags ? (() => { try { return JSON.parse(website.tags); } catch (error) { return []; } })() : [];
    const prompt = this.buildWebsiteDetailPrompt(website, tags, promptTemplateOverride);

    const startTime = Date.now();

    try {
      const response = await this.requestChatCompletions({
        url: requestUrl,
        apiKey: config.apiKey,
        data: this.buildChatRequestData(config, {
          model: requestModel,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          max_tokens: 2000,
        }),
        timeout: 60000,
      });

      if (response.status !== 200) {
        throw new Error('AI API 调用失败');
      }

      let content = response.data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('AI 返回内容为空');
      }

      // 清理可能的代码块标记
      content = content.replace(/^```html?\s*/i, '').replace(/\s*```$/i, '').trim();

      const tokensUsed = response.data.usage?.total_tokens || 0;
      const durationMs = Date.now() - startTime;

      try {
        await ctx.service.uied.aiUsageLog.add({
          configId: config.id || 0,
          featureType: 'generate_detail',
          requestContent: `生成详情内容: ${website.name}`,
          responseStatus: 'success',
          tokensUsed,
          durationMs,
        });
      } catch (logErr) {
        ctx.logger.error('AI日志记录失败:', logErr);
      }

      return { content };
    } catch (error) {
      const durationMs = Date.now() - startTime;
      try {
        await ctx.service.uied.aiUsageLog.add({
          configId: config.id || 0,
          featureType: 'generate_detail',
          requestContent: `生成详情内容: ${website.name}`,
          responseStatus: 'failed',
          errorMessage: error.message || 'AI 生成失败',
          tokensUsed: 0,
          durationMs,
        });
      } catch (logErr) {
        ctx.logger.error('AI日志记录失败:', logErr);
      }
      throw error;
    }
  }

  /**
   * AI 对话
   */
  async chat(message, context = []) {
    const { ctx } = this;
    const enabledConfigs = await this.getEnabledConfigs();
    if (!enabledConfigs.length) {
      throw new Error('没有可用的 AI 配置');
    }
    const availableConfigs = enabledConfigs.filter(item => String(item.apiKey || '').trim());
    if (!availableConfigs.length) {
      throw new Error('AI 配置缺少 API Key，请先在后台 AI 助手管理中补全并启用配置');
    }
    const safeMessage = String(message || '').trim();
    if (!safeMessage) {
      throw new Error('请提供消息内容');
    }
    const safeContext = Array.isArray(context)
      ? context
        .map(item => ({
          role: String(item?.role || '').trim(),
          content: String(item?.content || '').trim(),
        }))
        .filter(item => [ 'system', 'user', 'assistant' ].includes(item.role) && item.content)
        .slice(-6)
      : [];

    const systemPrompt = '你是 UIED 设计导航的 AI 助手，专注于帮助设计师解决问题。';
    const messages = [
      { role: 'system', content: systemPrompt },
      ...safeContext,
      { role: 'user', content: safeMessage },
    ];

    const startTime = Date.now();
    let finalError = null;
    let successConfigId = 0;

    for (let i = 0; i < availableConfigs.length; i += 1) {
      const config = availableConfigs[i];
      const requestUrl = this.resolveChatApiUrl(config.provider, config.apiUrl);
      const requestModel = this.resolveChatModel(config.provider, config.model);
      try {
        const response = await this.requestChatCompletions({
          url: requestUrl,
          apiKey: config.apiKey,
          data: this.buildChatRequestData(config, {
            model: requestModel,
            messages,
            temperature: 0.7,
            max_tokens: 1200,
          }),
          // 详情页写作/润色场景耗时较长，适当放宽超时避免后台已生成但管理端先超时
          timeout: 90000,
        });

        if (response.status !== 200) {
          throw new Error(`AI 服务返回异常状态：${response.status}`);
        }

        const content = String(response.data?.choices?.[0]?.message?.content || '').trim();
        const reasoningContent = String(
          response.data?.choices?.[0]?.message?.reasoning_content || ''
        ).trim();
        if (!content) {
          if (reasoningContent) {
            ctx.logger.warn(
              `AI 对话仅返回 reasoning_content，使用推理内容作为兜底输出: configId=${config.id}, provider=${config.provider}`
            );
          } else {
            throw new Error('AI 返回内容为空');
          }
        }

        const tokensUsed = Number(response.data?.usage?.total_tokens || 0);
        const durationMs = Date.now() - startTime;
        successConfigId = Number(config.id || 0);
        if (i > 0) {
          ctx.logger.warn(
            `ai chat fallback success: using config=${successConfigId}, provider=${config.provider}`
          );
        }

        // 记录成功日志
        try {
          await ctx.service.uied.aiUsageLog.add({
            configId: successConfigId,
            featureType: 'chat',
            requestContent: safeMessage.substring(0, 200),
            responseStatus: 'success',
            tokensUsed,
            durationMs,
          });
        } catch (logErr) {
          ctx.logger.error('AI日志记录失败:', logErr);
        }

        return {
          reply: content || reasoningContent,
          reasoningContent: reasoningContent || '',
          usage: response.data?.usage || null,
        };
      } catch (error) {
        finalError = error;
        ctx.logger.error(
          `AI对话请求失败: configId=${config.id}, provider=${config.provider}, error=${error.message || error}`
        );
        if (i < availableConfigs.length - 1) {
          continue;
        }
      }
    }

    const durationMs = Date.now() - startTime;
    const errorMessage = this.formatChatError(finalError, availableConfigs);

    // 记录失败日志
    try {
      await ctx.service.uied.aiUsageLog.add({
        configId: successConfigId || Number(availableConfigs[0]?.id || 0),
        featureType: 'chat',
        requestContent: safeMessage.substring(0, 200),
        responseStatus: 'failed',
        errorMessage,
        tokensUsed: 0,
        durationMs,
      });
    } catch (logErr) {
      ctx.logger.error('AI日志记录失败:', logErr);
    }
    throw new Error(errorMessage);
  }
}

module.exports = AiConfigService;
