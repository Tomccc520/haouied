/**
 * @copyright Tomda (https://www.tomda.top)
 * @copyright UIED技术团队 (https://fsuied.com)
 * @author UIED技术团队
 * @createDate 2026-12-12
 */

'use strict';

// 按连接实例隔离，不跨库共享。DDL 依赖前一列，必须顺序执行。
const columns = {
  show_banner: "tinyint(1) unsigned NOT NULL DEFAULT 1 COMMENT '是否显示Banner' AFTER `search_enabled`",
  hot_search_mode: "varchar(30) NOT NULL DEFAULT 'custom_then_dynamic' COMMENT '热门搜索模式: custom_only/dynamic_only/custom_then_dynamic' AFTER `hot_search_tags`",
  hot_search_fixed_count: "int unsigned NOT NULL DEFAULT 4 COMMENT '固定词数量' AFTER `hot_search_mode`",
  hot_search_dynamic_count: "int unsigned NOT NULL DEFAULT 6 COMMENT '动态补齐数量' AFTER `hot_search_fixed_count`",
  hot_search_window_days: "int unsigned NOT NULL DEFAULT 7 COMMENT '动态热词窗口天数' AFTER `hot_search_dynamic_count`",
  hot_search_min_score: "int unsigned NOT NULL DEFAULT 1 COMMENT '动态热词最低阈值' AFTER `hot_search_window_days`",
  latest_updates_title: "varchar(120) NOT NULL DEFAULT '最新网站更新' COMMENT '最新网站更新区标题' AFTER `show_hot_recommendations`",
  latest_updates_more_text: "varchar(60) NOT NULL DEFAULT '查看更多' COMMENT '最新网站更新查看更多文案' AFTER `latest_updates_title`",
  latest_updates_loading_text: "varchar(120) NOT NULL DEFAULT '正在加载最新网站...' COMMENT '最新网站更新加载文案' AFTER `latest_updates_more_text`",
  latest_updates_empty_text: "varchar(120) NOT NULL DEFAULT '近 7 天暂无更新数据' COMMENT '最新网站更新空状态文案' AFTER `latest_updates_loading_text`",
  hot_recommendations_title: "varchar(80) NOT NULL DEFAULT '热门推荐' COMMENT '热门推荐区标题' AFTER `latest_updates_empty_text`",
};

/** 同一模型只运行一次检查。并发请求共享结果，失败时允许后续请求重试。 */
function oncePerModel(check) {
  const tasks = new WeakMap();
  /** 查询开始前先登记任务，避免并发冷启动重复补表。 */
  return function ensureSchema(ctx) {
    const model = ctx.app.model;
    if (!tasks.has(model)) {
      const task = Promise.resolve().then(() => check(ctx)).then(complete => {
        if (complete === false) tasks.delete(model);
      }, error => {
        tasks.delete(model);
        throw error;
      });
      tasks.set(model, task);
    }
    return tasks.get(model);
  };
}

/** 已升级的库只需读取列名。旧库或无法读取元数据时仍按原顺序逐列尝试。 */
async function checkPageColumns({ app, logger }) {
  const types = app.Sequelize.QueryTypes;
  const rows = await app.model.query('SHOW COLUMNS FROM `uied_page`', { type: types.SELECT }).catch(() => []);
  const existing = new Set(rows.map(row => row.Field));
  let complete = true;
  for (const [ name, definition ] of Object.entries(columns)) {
    if (existing.has(name)) continue;
    try {
      await app.model.query(`ALTER TABLE \`uied_page\` ADD COLUMN \`${name}\` ${definition}`, { type: types.RAW });
    } catch (error) {
      // 其他进程可能刚完成同一列的迁移。
      if (error.original?.code === 'ER_DUP_FIELDNAME' || /Duplicate column name/i.test(error.message)) continue;
      complete = false;
      logger.warn('[uied.page] 自动补齐 %s 失败，请手动执行 SQL 补丁: %s', name, error.message);
    }
  }
  return complete;
}

/** 保留旧库的自动建表能力，只缓存成功的建表结果。 */
async function checkClickDailyTable({ app }) {
  await app.model.query(
    `CREATE TABLE IF NOT EXISTS \`uied_website_click_daily\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`website_id\` BIGINT UNSIGNED NOT NULL COMMENT '网站ID',
      \`metric_date\` INT UNSIGNED NOT NULL COMMENT '统计日期(YYYYMMDD)',
      \`click_count\` BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '当日点击数',
      \`create_time\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
      \`update_time\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uniq_website_date\` (\`website_id\`, \`metric_date\`),
      KEY \`idx_metric_date\` (\`metric_date\`),
      KEY \`idx_website_date\` (\`website_id\`, \`metric_date\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='网站点击日统计表'`,
    { type: app.Sequelize.QueryTypes.RAW }
  );
}

/** 保留旧库的自动建表能力，只缓存成功的建表结果。 */
async function checkCategoryTable({ app }) {
  await app.model.query(
    `CREATE TABLE IF NOT EXISTS \`uied_website_category\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`website_id\` BIGINT UNSIGNED NOT NULL COMMENT '网站ID',
      \`category_id\` BIGINT UNSIGNED NOT NULL COMMENT '分类ID',
      \`sort\` INT NOT NULL DEFAULT 0 COMMENT '排序（同网站内）',
      \`is_delete\` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否删除',
      \`create_time\` BIGINT NOT NULL DEFAULT 0,
      \`update_time\` BIGINT NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uniq_website_category\` (\`website_id\`, \`category_id\`),
      KEY \`idx_category\` (\`category_id\`, \`is_delete\`),
      KEY \`idx_website\` (\`website_id\`, \`is_delete\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='网站-分类多对多关联表'`,
    { type: app.Sequelize.QueryTypes.RAW }
  );
}

module.exports = {
  ensurePageColumns: oncePerModel(checkPageColumns),
  ensureWebsiteCategoryTable: oncePerModel(checkCategoryTable),
  ensureWebsiteClickDailyTable: oncePerModel(checkClickDailyTable),
};
