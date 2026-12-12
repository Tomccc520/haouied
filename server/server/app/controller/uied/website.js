/**
 * @file controller/uied/website.js
 * @description UIED 网站管理控制器
 * @author Tomda
 * @copyright 版权所有 (c) 2026 UIED技术团队
 * @website https://fsuied.com
 * @license MIT
 * @version 1.0.0
 */

'use strict';

const baseController = require('../baseController');

class WebsiteController extends baseController {
  /**
   * 获取网站列表（分页）
   */
  async list() {
    const { ctx } = this;
    try {
      const {
        pageNo = 1,
        pageSize = 15,
        categoryId,
        categoryIds,
        keyword,
        status,
        statusList,
        flagList,
        sortBy,
        includeChildren,
        hasDetailContent,
        hasThumbnail,
        recycleBin,
        includeContent,
        afterId,
      } = ctx.query;
      const result = await ctx.service.uied.website.list({
        page: parseInt(pageNo),
        pageSize: parseInt(pageSize),
        categoryId,
        categoryIds,
        keyword,
        status,
        statusList,
        flagList,
        sortBy,
        includeChildren: includeChildren === 'true' || includeChildren === '1',
        hasDetailContent,
        hasThumbnail,
        recycleBin,
        includeContent: includeContent === '1',
        afterId: Number(afterId),
      });
      this.result({ data: result });
    } catch (error) {
      ctx.logger.error('获取网站列表失败:', error);
      this.result({ code: 500, message: '获取网站列表失败' });
    }
  }

  /**
   * 获取网站详情
   */
  async detail() {
    const { ctx } = this;
    try {
      const { id, slug } = ctx.query;
      if (!id && !slug) {
        return this.result({ code: 400, message: '缺少网站ID或slug' });
      }
      const result = await ctx.service.uied.website.detail(id, slug);
      if (!result) {
        return this.result({ code: 404, message: '网站不存在' });
      }
      this.result({ data: result });
    } catch (error) {
      ctx.logger.error('获取网站详情失败:', error);
      this.result({ code: 500, message: '获取网站详情失败' });
    }
  }

  /** 保存结果独立于公开页核验，后台用返回的规范地址检查访问。 */
  async withPublicationState(data) {
    const { ctx } = this;
    const publication = { state: 'saved', url: '' };
    if (data?.id && ctx.service.uied.websiteSeo) {
      try {
        const origin = ctx.service.uied.seoCenter.resolveSiteOrigin();
        const meta = await ctx.service.uied.websiteSeo.metadata(String(data.id), origin);
        publication.url = meta?.canonical || '';
      } catch (error) {
        ctx.logger.warn('网站已保存，暂时无法获取公开地址：%s', error.message);
      }
    }
    return { ...data, publication };
  }

  /**
   * 创建网站
   */
  async add() {
    const { ctx } = this;
    try {
      const data = ctx.request.body || {};
      const normalizedCategoryIds = Array.from(
        new Set(
          (Array.isArray(data.categoryIds)
            ? data.categoryIds
            : String(data.categoryIds || '').split(/[，,]/))
            .map(item => Number.parseInt(String(item || '').trim(), 10))
            .filter(item => Number.isInteger(item) && item > 0)
        )
      );
      if (!data.categoryId && normalizedCategoryIds.length > 0) {
        data.categoryId = normalizedCategoryIds[0];
      }
      if (normalizedCategoryIds.length > 0) {
        data.categoryIds = normalizedCategoryIds;
      }
      const normalizedStatus = String(data?.status || '').trim().toLowerCase();
      const isDraft = normalizedStatus === 'draft';
      if (!data.categoryId && normalizedCategoryIds.length === 0) {
        return this.result({ code: 400, message: '请选择所属分类' });
      }
      if (!isDraft && (!data.name || !data.url)) {
        return this.result({ code: 400, message: '发布网站时，名称和URL不能为空' });
      }
      const result = await ctx.service.uied.website.add(data);
      this.result({ data: await this.withPublicationState(result), message: '创建成功' });
    } catch (error) {
      ctx.logger.error('创建网站失败:', error);
      const rawMessage = String(error?.message || '').trim();
      if (rawMessage.includes('已存在')) {
        return this.result({ code: 400, message: error.message });
      }
      if (/Data too long for column/i.test(rawMessage)) {
        return this.result({ code: 400, message: '字段内容过长，请缩短后重试' });
      }
      if (/Incorrect integer value|cannot be null/i.test(rawMessage)) {
        return this.result({ code: 400, message: '分类或必填字段格式不正确，请检查后重试' });
      }
      this.result({ code: 500, message: rawMessage || '创建网站失败' });
    }
  }


  /**
   * 更新网站
   */
  async edit() {
    const { ctx } = this;
    try {
      const data = ctx.request.body || {};
      const normalizedCategoryIds = Array.from(
        new Set(
          (Array.isArray(data.categoryIds)
            ? data.categoryIds
            : String(data.categoryIds || '').split(/[，,]/))
            .map(item => Number.parseInt(String(item || '').trim(), 10))
            .filter(item => Number.isInteger(item) && item > 0)
        )
      );
      if (!data.categoryId && normalizedCategoryIds.length > 0) {
        data.categoryId = normalizedCategoryIds[0];
      }
      if (normalizedCategoryIds.length > 0) {
        data.categoryIds = normalizedCategoryIds;
      }
      if (!data.id) {
        return this.result({ code: 400, message: '缺少网站ID' });
      }
      const result = await ctx.service.uied.website.edit(data);
      this.result({ data: await this.withPublicationState(result), message: '更新成功' });
    } catch (error) {
      if ([ 400, 409 ].includes(error.status)) {
        return this.result({ code: error.status, status: error.status, message: error.message });
      }
      ctx.logger.error('更新网站失败:', error);
      const rawMessage = String(error?.message || '').trim();
      if (rawMessage.includes('已存在') || rawMessage.includes('不存在')) {
        return this.result({ code: 400, message: error.message });
      }
      if (/Data too long for column/i.test(rawMessage)) {
        return this.result({ code: 400, message: '字段内容过长，请缩短后重试' });
      }
      this.result({ code: 500, message: rawMessage || '更新网站失败' });
    }
  }

  /**
   * 校验网址是否重复（用于后台添加网站时实时提示）
   */
  async checkDuplicateUrl() {
    const { ctx } = this;
    try {
      const { url, excludeId } = ctx.query;
      const normalizedUrl = String(url || '').trim();
      if (!normalizedUrl) {
        return this.result({ code: 400, message: '缺少网址URL' });
      }
      const duplicate = await ctx.service.uied.website.findDuplicateWebsiteByUrl(normalizedUrl, {
        excludeId: Number.parseInt(String(excludeId || 0), 10),
      });
      this.result({
        data: {
          exists: Boolean(duplicate),
          website: duplicate || null,
        },
      });
    } catch (error) {
      ctx.logger.error('校验重复网址失败:', error);
      this.result({ code: 500, message: '校验重复网址失败' });
    }
  }

  /**
   * 批量导入网址（支持：抓取网站信息、AI 生成详情内容）
   */
  async batchImport() {
    const { ctx } = this;
    try {
      const payload = ctx.request.body || {};
      const result = await ctx.service.uied.website.batchImport(payload);
      this.result({
        data: result,
        message: `导入完成：新增 ${result.created} 条，跳过 ${result.skipped} 条，失败 ${result.failed} 条`,
      });
    } catch (error) {
      ctx.logger.error('批量导入网址失败:', error);
      const message = String(error?.message || '').trim();
      this.result({ code: 500, message: message || '批量导入失败' });
    }
  }

  /**
   * 批量 AI 生成网站详情正文
   */
  async batchGenerateDetailContent() {
    const { ctx } = this;
    try {
      const payload = ctx.request.body || {};
      const result = await ctx.service.uied.website.batchGenerateDetailContent(payload);
      this.result({
        data: result,
        message: `批量生成完成：成功 ${result.success} 条，跳过 ${result.skipped} 条，失败 ${result.failed} 条`,
      });
    } catch (error) {
      ctx.logger.error('批量 AI 生成网站详情正文失败:', error);
      const message = String(error?.message || '').trim();
      this.result({ code: 500, message: message || '批量 AI 生成失败' });
    }
  }

  /**
   * 批量处理网站权重标签
   */
  async batchWeightTags() {
    const { ctx } = this;
    try {
      const payload = ctx.request.body || {};
      const result = await ctx.service.uied.website.batchUpdateWeightTags(payload);
      this.result({
        data: result,
        message: `处理完成：更新 ${result.updated} 条，跳过 ${result.skipped} 条`,
      });
    } catch (error) {
      ctx.logger.error('批量处理网站权重标签失败:', error);
      const message = String(error?.message || '').trim();
      this.result({ code: 500, message: message || '批量处理网站权重标签失败' });
    }
  }

  /**
   * 批量移动网站分类与标签
   */
  async batchMove() {
    const { ctx } = this;
    try {
      const payload = ctx.request.body || {};
      const result = await ctx.service.uied.website.batchMove(payload);
      this.result({
        data: result,
        message: '批量移动成功',
      });
    } catch (error) {
      ctx.logger.error('批量移动网站失败:', error);
      this.result({ code: 500, message: String(error?.message || '批量移动失败') });
    }
  }

  /**
   * 一键清空网站回收站（支持筛选条件）
   */
  async clearRecycle() {
    const { ctx } = this;
    try {
      const payload = ctx.request.body || {};
      const result = await ctx.service.uied.website.clearRecycle(payload);
      this.result({
        data: result,
        message: `已清空 ${Number(result?.deleted || 0)} 个网站`,
      });
    } catch (error) {
      ctx.logger.error('清空网站回收站失败:', error);
      this.result({ code: 500, message: String(error?.message || '清空回收站失败') });
    }
  }

  /**
   * 删除网站
   */
  async del() {
    const { ctx } = this;
    try {
      const { id } = ctx.request.body;
      if (!id) {
        return this.result({ code: 400, message: '缺少网站ID' });
      }
      await ctx.service.uied.website.del(id);
      this.result({ message: '已移入回收站' });
    } catch (error) {
      ctx.logger.error('删除网站失败:', error);
      this.result({ code: 500, message: '删除网站失败' });
    }
  }

  /**
   * 批量删除网站
   */
  async batchDel() {
    const { ctx } = this;
    try {
      const { ids } = ctx.request.body;
      if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return this.result({ code: 400, message: '请选择要删除的网站' });
      }
      await ctx.service.uied.website.batchDel(ids);
      this.result({ message: `已移入回收站 ${ids.length} 个网站` });
    } catch (error) {
      ctx.logger.error('批量删除失败:', error);
      this.result({ code: 500, message: '批量删除失败' });
    }
  }

  /**
   * 恢复网站（回收站 -> 正常）
   */
  async restore() {
    const { ctx } = this;
    try {
      const { id } = ctx.request.body || {};
      if (!id) {
        return this.result({ code: 400, message: '缺少网站ID' });
      }
      await ctx.service.uied.website.restore(id);
      this.result({ message: '恢复成功' });
    } catch (error) {
      ctx.logger.error('恢复网站失败:', error);
      this.result({ code: 500, message: '恢复网站失败' });
    }
  }

  /**
   * 批量恢复网站
   */
  async batchRestore() {
    const { ctx } = this;
    try {
      const { ids } = ctx.request.body || {};
      if (!Array.isArray(ids) || ids.length === 0) {
        return this.result({ code: 400, message: '请选择要恢复的网站' });
      }
      await ctx.service.uied.website.batchRestore(ids);
      this.result({ message: `成功恢复 ${ids.length} 个网站` });
    } catch (error) {
      ctx.logger.error('批量恢复网站失败:', error);
      this.result({ code: 500, message: '批量恢复网站失败' });
    }
  }

  /**
   * 彻底删除网站（仅回收站）
   */
  async realDelete() {
    const { ctx } = this;
    try {
      const { id } = ctx.request.body || {};
      if (!id) {
        return this.result({ code: 400, message: '缺少网站ID' });
      }
      await ctx.service.uied.website.realDelete(id);
      this.result({ message: '彻底删除成功' });
    } catch (error) {
      ctx.logger.error('彻底删除网站失败:', error);
      this.result({ code: 500, message: '彻底删除网站失败' });
    }
  }

  /**
   * 批量彻底删除网站（仅回收站）
   */
  async batchRealDelete() {
    const { ctx } = this;
    try {
      const { ids } = ctx.request.body || {};
      if (!Array.isArray(ids) || ids.length === 0) {
        return this.result({ code: 400, message: '请选择要彻底删除的网站' });
      }
      await ctx.service.uied.website.batchRealDelete(ids);
      this.result({ message: `成功彻底删除 ${ids.length} 个网站` });
    } catch (error) {
      ctx.logger.error('批量彻底删除网站失败:', error);
      this.result({ code: 500, message: '批量彻底删除网站失败' });
    }
  }

  /**
   * 增加点击次数
   */
  async click() {
    const { ctx } = this;
    try {
      const source = ctx.request.method === 'GET' ? (ctx.query || {}) : (ctx.request.body || {});
      const { id } = source;
      if (!id) {
        return this.result({ code: 400, message: '缺少网站ID' });
      }
      await ctx.service.uied.website.incrementClick(id);
      this.result({ message: '成功' });
    } catch (error) {
      ctx.logger.error('增加点击次数失败:', error);
      const message = String(error?.message || '').trim();
      if (message.includes('无效') || message.includes('不存在')) {
        return this.result({ code: 400, message });
      }
      this.result({ code: 500, message: '操作失败' });
    }
  }

  /**
   * 搜索网站（支持关键词搜索或ID列表查询）
   */
  async search() {
    const { ctx } = this;
    try {
      const { keyword, pageSlug, page = 1, pageNo, pageSize = 20, ids } = ctx.query;
      const currentPage = Number.parseInt(String(page || pageNo || 1), 10) || 1;
      const currentPageSize = Number.parseInt(String(pageSize || 20), 10) || 20;

      // 如果传入了 ids，通过ID列表查询
      if (ids) {
        const idList = ids.split(',').map(id => id.trim()).filter(Boolean);
        const websites = await ctx.service.uied.website.getByIds(idList);
        return this.result({ data: { lists: websites, count: websites.length } });
      }

      // 否则按关键词搜索
      if (!keyword) {
        return this.result({ code: 400, message: '请输入搜索关键词' });
      }
      const result = await ctx.service.uied.website.search({
        keyword,
        pageSlug,
        page: currentPage,
        pageSize: currentPageSize,
      });
      this.result({ data: result });
    } catch (error) {
      ctx.logger.error('搜索失败:', error);
      this.result({ code: 500, message: '搜索失败' });
    }
  }
}

module.exports = WebsiteController;
