import prisma from '../../utils/prisma.js';
import config from '../../config.js';
import { sendEmail } from '../../emailService.js';

const STATUS_LABELS = {
  planned: '计划中',
  in_progress: '进行中',
  released: '已发布',
  rollback: '已回滚'
};

const ENV_LABELS = {
  dev: '开发环境',
  test: '测试环境',
  uat: 'UAT环境',
  prod: '生产环境'
};

function buildReleaseNotificationHtml(release) {
  const releaseDate = release.release_date
    ? new Date(release.release_date).toLocaleDateString('zh-CN')
    : '-';
  const statusLabel = STATUS_LABELS[(release.status || 'planned').toLowerCase()] || release.status || '-';
  const envLabel = ENV_LABELS[(release.release_environment || '').toLowerCase()] || release.release_environment || '-';

  const color = '#16a34a';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
    .container { max-width: 600px; margin: 40px auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1); border: 1px solid #e5e7eb; }
    .header { background: ${color}; padding: 40px 30px; text-align: center; }
    .logo-text { color: #ffffff; margin: 0; font-size: 28px; font-weight: 800; text-transform: uppercase; letter-spacing: 2px; text-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .content { padding: 40px; color: #374151; font-size: 16px; line-height: 1.6; }
    .title { color: #111827; margin-top: 0; margin-bottom: 24px; font-size: 22px; font-weight: 700; }
    .info-box { background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 24px 0; }
    .field-row { margin-bottom: 12px; border-bottom: 1px solid #f3f4f6; padding-bottom: 8px; }
    .field-row:last-child { margin-bottom: 0; border-bottom: none; padding-bottom: 0; }
    .label { font-size: 12px; text-transform: uppercase; color: #6b7280; font-weight: 600; letter-spacing: 0.5px; margin-bottom: 4px; display: block; }
    .value { color: #111827; font-weight: 500; font-size: 15px; margin-bottom: 4px; display: block; }
    .badge { display: inline-block; padding: 2px 10px; border-radius: 9999px; font-size: 13px; font-weight: 600; }
    .badge-green { background-color: #dcfce7; color: #166534; }
    .badge-purple { background-color: #f3e8ff; color: #6b21a8; }
    .notes-box { background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 16px; margin: 24px 0; }
    .button-container { text-align: center; margin-top: 40px; margin-bottom: 10px; }
    .button { background-color: ${color}; color: #ffffff !important; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
    .footer { background: #f9fafb; padding: 30px; text-align: center; color: #9ca3af; font-size: 13px; border-top: 1px solid #e5e7eb; }
    .footer p { margin: 8px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 class="logo-text">DSphere Internal</h1>
    </div>
    <div class="content">
      <h2 class="title">🚀 上线通知</h2>
      <p>以下产品版本已完成发布，请相关人员知悉。</p>

      <div class="info-box">
        <div class="field-row">
          <span class="label">产品名称</span>
          <span class="value">${release.product_name || '-'}</span>
        </div>
        <div class="field-row">
          <span class="label">版本号</span>
          <span class="value"><span class="badge badge-purple">${release.version || '-'}</span></span>
        </div>
        <div class="field-row">
          <span class="label">发布日期</span>
          <span class="value">${releaseDate}</span>
        </div>
        <div class="field-row">
          <span class="label">发布环境</span>
          <span class="value">${envLabel}</span>
        </div>
        <div class="field-row">
          <span class="label">状态</span>
          <span class="value"><span class="badge badge-green">${statusLabel}</span></span>
        </div>
      </div>

      ${release.release_notes ? `
      <div class="notes-box">
        <span class="label" style="margin-bottom: 8px;">发布说明</span>
        <div style="color: #374151; font-size: 14px; line-height: 1.6;">${release.release_notes}</div>
      </div>
      ` : ''}

      <div class="button-container">
        <a href="${release.detail_url || `${config.appUrl}/product/release/${release.id}`}" class="button">查看详情</a>
      </div>
    </div>
    <div class="footer">
      <p>&copy; ${new Date().getFullYear()} DSphere Solutions.</p>
      <p>仅限授权人员访问。请勿回复此自动消息。</p>
    </div>
  </div>
</body>
</html>
  `.trim();
}

export const sendReleaseNotificationEmail = async (release, memberIds = null) => {
  let users;
  if (Array.isArray(memberIds) && memberIds.length > 0) {
    const numericIds = memberIds.map(Number).filter(n => !isNaN(n));
    users = await prisma.users.findMany({
      where: { id: { in: numericIds }, email: { not: '' } },
      select: { id: true, name: true, email: true }
    });
  } else {
    users = await prisma.users.findMany({
      where: { email: { not: '' } },
      select: { id: true, name: true, email: true }
    });
  }
  const recipients = users.filter(u => u.email && u.email.trim().length > 0);
  if (recipients.length === 0) {
    console.warn('[ReleaseNotification] No recipients with email found, skipping.');
    return { sent: 0, total: 0 };
  }

  console.log(`[ReleaseNotification] Recipients for ${release.id}: ${recipients.map(r => r.email).join(', ')}`);

  const subject = `[DSphere] 上线通知：${release.product_name} - ${release.version}`;
  const html = buildReleaseNotificationHtml(release);

  let sentCount = 0;
  const errors = [];

  for (const recipient of recipients) {
    try {
      await sendEmail(recipient.email, subject, html);
      console.log(`[ReleaseNotification] ✓ Sent to ${recipient.email}`);
      sentCount++;
    } catch (err) {
      console.error(`[ReleaseNotification] ✗ Failed to send to ${recipient.email}:`, err.message);
      errors.push({ email: recipient.email, error: err.message });
    }
  }

  console.log(`[ReleaseNotification] Done: ${sentCount}/${recipients.length} emails for ${release.id}`);
  return { sent: sentCount, total: recipients.length, errors };
};
