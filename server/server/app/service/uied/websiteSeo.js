'use strict';

/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-09
 */

const { Service } = require('egg');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { validShell, renderWebsiteHtml } = require('../../util/websiteSeo');

class WebsiteSeoService extends Service {
  /** 读取与实际部署的前端资源一起交付的页面入口。 */
  async loadShell() {
    const { baseDir } = this.app;
    const configured = process.env.UIED_WEBSITE_SHELL_FILE;
    const entries = configured ? [ configured ] : [
      resolve(baseDir, 'website-shell.html'),
      resolve(baseDir, '../../frontend/build/index.html'),
    ];
    for (const entry of entries) {
      try {
        const html = await readFile(entry, 'utf8');
        if (validShell(html)) return html;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return '';
  }

  /** 用当前公开记录和固定链接设置生成网站详情的 SEO 信息。 */
  async metadata(identifier, origin) {
    const { frontend, setting } = this.ctx.service.uied;
    const permalink = await setting.get('permalink_config') || {};
    const website = await frontend.getWebsiteDetail(identifier, { seoOnly: true, permalink });
    if (!website) return null;
    const site = await setting.getSiteInfo() || {};
    const name = website.name || `网站 ${website.id}`;
    const intro = website.description || '';
    const path = frontend.buildWebsitePermalinkPath(permalink, website.id, website.slug || '');
    const canonical = new URL(path, origin).href;
    const image = this.publicImage(website.thumbnail || website.iconUrl, origin);
    return {
      name, path, canonical, image, intro,
      title: frontend.buildSeoTitle(website.seoTitle || name, site.siteName || 'UIED AI工具导航'),
      description: website.seoDescription || intro || site.siteDescription || '',
      keywords: website.seoKeywords || [ name, site.siteKeywords ].filter(Boolean).join(','),
      bodyContent: website.detailContent,
    };
  }

  /** 生成网站页，真实区分未发布内容和前端入口暂不可用。 */
  async page(identifier, origin) {
    const metadata = await this.metadata(identifier, origin);
    if (!metadata) return { status: 404 };
    const shell = await this.loadShell();
    if (!shell) return { status: 503 };
    return { status: 200, canonical: metadata.canonical, html: renderWebsiteHtml(shell, metadata) };
  }

  /** 将共享图片规范化为公开 HTTP(S) 地址。 */
  publicImage(value, origin) {
    try {
      const url = new URL(value || '/logo512.png', origin);
      if ([ 'http:', 'https:' ].includes(url.protocol) && !url.username && !url.password) return url.href;
    } catch (_error) {
      // 无效图片使用站点图标。
    }
    return `${origin}/logo512.png`;
  }
}

module.exports = WebsiteSeoService;
