import config from '../config.js';

const formatCurrency = (value, currency = 'CNY') => {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(value);
};

const baseTemplate = (title, content, color = '#2563eb', actionUrl = null, actionText = '查看详情') => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
    .container { max-width: 600px; margin: 40px auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1); border: 1px solid #e5e7eb; }
    .header { background: ${color}; padding: 40px 30px; text-align: center; background-image: linear-gradient(135deg, ${color} 0%, ${adjustColor(color, -20)} 100%); }
    .logo-text { color: #ffffff; margin: 0; font-size: 28px; font-weight: 800; text-transform: uppercase; letter-spacing: 2px; text-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .content { padding: 40px; color: #374151; font-size: 16px; line-height: 1.6; }
    .title { color: #111827; margin-top: 0; margin-bottom: 24px; font-size: 22px; font-weight: 700; }
    .info-box { background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 24px 0; }
    .field-row { margin-bottom: 12px; border-bottom: 1px solid #f3f4f6; padding-bottom: 8px; }
    .field-row:last-child { margin-bottom: 0; border-bottom: none; padding-bottom: 0; }
    .label { font-size: 12px; text-transform: uppercase; color: #6b7280; font-weight: 600; letter-spacing: 0.5px; margin-bottom: 4px; display: block; }
    .value { color: #111827; font-weight: 500; font-size: 15px; margin-bottom: 4px; display: block; }
    .button-container { text-align: center; margin-top: 40px; margin-bottom: 10px; }
    .button { background-color: ${color}; color: #ffffff !important; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block; transition: all 0.2s; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
    .button:hover { transform: translateY(-1px); box-shadow: 0 6px 8px -1px rgba(0, 0, 0, 0.15); filter: brightness(90%); }
    .footer { background: #f9fafb; padding: 30px; text-align: center; color: #9ca3af; font-size: 13px; border-top: 1px solid #e5e7eb; }
    .footer p { margin: 8px 0; }
    .highlight { color: ${color}; font-weight: 600; }
    .code-box { background-color: #f0f9ff; border: 2px dashed ${color}; border-radius: 12px; padding: 20px; text-align: center; margin: 30px 0; }
    .code-text { font-family: 'Courier New', Courier, monospace; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: ${color}; }
    strong { color: #111827; font-weight: 600; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 class="logo-text">DSphere Internal</h1>
    </div>
    <div class="content">
      <h2 class="title">${title}</h2>
      ${content}
      
      ${actionUrl ? `
      <div class="button-container">
        <a href="${actionUrl}" class="button">${actionText}</a>
      </div>
      ` : ''}
    </div>
    <div class="footer">
      <p>&copy; ${new Date().getFullYear()} DSphere Solutions.</p>
      <p>仅限授权人员访问。请勿回复此自动消息。</p>
    </div>
  </div>
</body>
</html>
`;

// Helper to darken color slightly for gradient
function adjustColor(color, _amount) {
  return color; // Simplification, keeping same color for now to strictly follow valid css
  // In real impl could parse hex and darken
}

export const getLoginCodeTemplate = (userName, code) => {
  const title = '安全登录验证';
  const color = '#2563eb'; // Blue-600

  const content = `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>欢迎回来，<strong>${userName}</strong>！</p>
        <p style="color: #6b7280;">请使用下方的验证码登录您的 DSphere 工作空间。</p>
    </div>

    <div class="code-box">
        <span class="code-text">${code}</span>
    </div>

    <div style="text-align: center;">
        <p style="color: #9ca3af; font-size: 14px;">此验证码有效期为 <strong>10 分钟</strong>。</p>
        <p style="color: #9ca3af; font-size: 13px;">如果您未请求此验证码，请忽略此邮件。</p>
    </div>
  `;

  return baseTemplate(title, content, color);
};

export const getActionVerificationTemplate = (userName, code, action = '验证此操作') => {
  const title = '安全操作验证';
  const color = '#ef4444'; // Red

  const content = `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>尊敬的 <strong>${userName}</strong>，</p>
        <p style="color: #6b7280;">您正在进行敏感操作（${action}）。请使用下方的验证码完成验证。</p>
    </div>

    <div class="code-box">
        <span class="code-text" style="color: #ef4444">${code}</span>
    </div>

    <div style="text-align: center;">
        <p style="color: #9ca3af; font-size: 14px;">此验证码有效期为 <strong>10 分钟</strong>。</p>
        <p style="color: #9ca3af; font-size: 13px;">如果您未请求此操作，请立即联系管理员。</p>
    </div>
  `;

  return baseTemplate(title, content, color);
};

export const getOrderChangeTemplate = (type, order, changes = null) => {
  let title = '';
  let color = '#2563eb';
  let details = '';

  switch (type) {
    case 'NEW':
      title = '新订单已创建';
      color = '#10b981'; // Emerald
      details = `<p><span class="highlight">${order.companyName}</span> 的新订单已创建。</p>`;
      break;
    case 'RENEW':
      title = '订单已续签';
      color = '#8b5cf6'; // Violet
      details = `<p><span class="highlight">${order.companyName}</span> 的合同已续签。</p>`;
      break;
    case 'UPGRADE':
      title = '订单已升级';
      color = '#f59e0b'; // Amber
      details = `<p><span class="highlight">${order.companyName}</span> 升级了订阅服务。</p>`;
      break;
    case 'PAYMENT':
      title = '收到付款';
      color = '#0ea5e9'; // Sky
      details = `<p><span class="highlight">${order.companyName}</span> 的回款记录已更新。</p>`;
      if (changes) {
        details += `<p>已收到：<strong>${formatCurrency(changes.old)}</strong> ➔ <strong class="highlight">${formatCurrency(changes.new)}</strong></p>`;
      }
      break;
    case 'INVOICE':
      title = '发票已上传';
      color = '#64748b'; // Slate
      details = `<p>已上传 <span class="highlight">${order.companyName}</span> 的新发票文件。</p>`;
      break;
    default:
      title = '订单已更新';
  }

  const content = `
    ${details}
    <div class="info-box">
      <div class="field-row">
        <span class="label">项目</span>
        <span class="value">${order.projectName}</span>
      </div>
      <div class="field-row">
        <span class="label">总金额</span>
        <span class="value">${formatCurrency(order.totalPrice)}</span>
      </div>
      <div class="field-row">
        <span class="label">付款状态</span>
        <span class="value">${formatCurrency(order.receivedPayment)} / ${formatCurrency(order.totalPrice)}</span>
      </div>
      <div class="field-row">
        <span class="label">合同期限</span>
        <span class="value">${order.startDate} 至 ${order.endDate}</span>
      </div>
      <div class="field-row">
        <span class="label">客户经理</span>
        <span class="value">${order.accountManager}</span>
      </div>
    </div>
  `;

  return baseTemplate(title, content, color);
};

export const getExpirationTemplate = (order, daysRemaining) => {
  const isUrgent = daysRemaining <= 30;
  const color = isUrgent ? '#ef4444' : '#f97316';
  const title = isUrgent ? `⚠️ 即将过期：剩余 ${daysRemaining} 天` : '合同续签提醒';

  const content = `
    <p><span class="highlight">${order.companyName}</span> 的合同将在 <strong>${daysRemaining} 天</strong>后过期。</p>
    <p>请尽快联系客户讨论续签事宜。</p>
    
    <div class="info-box">
      <div class="field-row">
        <span class="label">项目</span>
        <span class="value">${order.projectName}</span>
      </div>
      <div class="field-row">
        <span class="label">过期日期</span>
        <span class="value">${order.endDate}</span>
      </div>
      <div class="field-row">
        <span class="label">客户经理</span>
        <span class="value">${order.accountManager}</span>
      </div>
    </div>
  `;

  return baseTemplate(title, content, color);
};

export const getWelcomeTemplate = (member) => {
  const title = '欢迎加入 DSphere';
  const color = '#2563eb';
  const link = config.appUrl;

  const content = `
    <p>您好 <strong>${member.name}</strong>，</p>
    <p>很高兴欢迎您加入团队！您的 DSphere 平台账号已创建。</p>
    
    <div class="info-box">
      <div class="field-row">
        <span class="label">角色</span>
        <span class="value">${member.roleTitle || member.role}</span>
      </div>
      <div class="field-row">
        <span class="label">用户名 / 邮箱</span>
        <span class="value">${member.email}</span>
      </div>
    </div>

    <p>您可以立即访问工作空间。我们使用发送到您邮箱的安全一次性验证码 (OTP) 系统，无需设置密码。</p>
  `;

  return baseTemplate(title, content, color, link, '登录工作空间');
};

export const getExpenseReportTemplate = (type, report, reason = null) => {
  let title = '';
  let message = '';
  let color = '#2563eb';

  switch (type) {
    case 'SUBMITTED':
      title = '新报销单';
      message = `用户 <strong>${report.userName || 'Unknown'}</strong> 提交了新的报销单。`;
      break;
    case 'APPROVED_MANAGER':
      title = '待付款';
      message = `报销单 <strong>${report.title}</strong> 已通过管理层审批，等待财务审核。`;
      break;
    case 'APPROVED_FINAL':
      title = '报销单已批准';
      color = '#10b981';
      message = `您的报销单 <strong>${report.title}</strong> 已被批准并处理。`;
      break;
    case 'REJECTED':
      title = '报销单已驳回';
      color = '#ef4444';
      message = `您的报销单 <strong>${report.title}</strong> 已被驳回。`;
      break;
    default:
      title = '报销单更新';
  }

  const content = `
        <p>${message}</p>
        <div class="info-box">
             <div class="field-row">
                <span class="label">报销单标题</span>
                <span class="value">${report.title}</span>
             </div>
             <div class="field-row">
                <span class="label">总金额</span>
                <span class="value">${formatCurrency(report.totalAmount, report.currency)}</span>
             </div>
             ${reason ? `<div class="field-row"><span class="label">驳回原因</span><span class="value" style="color:#ef4444;">${reason}</span></div>` : ''}
        </div>
    `;

  // Default Link
  const link = config.appUrl;

  return baseTemplate(title, content, color, link, '查看仪表盘');
};

export const getInterviewAssignmentTemplate = (interview, interviewer) => {
  const lang = interviewer.preferred_language || interviewer.preferredLanguage || 'zh';
  const isZh = lang === 'zh';

  const title = isZh ? '面试任务分配' : 'Interview Assignment';
  const color = '#8b5cf6'; // Purple
  const link = config.appUrl + '/recruitment';

  const formatDate = (dateStr) => {
    try {
      return new Date(dateStr).toLocaleDateString(isZh ? 'zh-CN' : 'en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch {
      return dateStr;
    }
  };

  const formatTime = (timeStr) => {
    try {
      const [hours, minutes] = timeStr.split(':');
      const hour = parseInt(hours);
      if (isZh) {
        return `${hours}:${minutes}`;
      }
      const ampm = hour >= 12 ? 'PM' : 'AM';
      const displayHour = hour % 12 || 12;
      return `${displayHour}:${minutes} ${ampm}`;
    } catch {
      return timeStr;
    }
  };

  const content = isZh ? `
    <p>您好 <strong>${interviewer.name}</strong>，</p>
    <p>您已被分配进行一场面试。请查看以下详细信息并做好相应准备。</p>
    
    <div class="info-box">
      <div class="field-row">
        <span class="label">候选人</span>
        <span class="value">${interview.candidateName}</span>
      </div>
      <div class="field-row">
        <span class="label">面试类型</span>
        <span class="value">${interview.type === 'Phone' ? '电话' : interview.type === 'Video' ? '视频' : interview.type === 'On-site' || interview.type === 'On_site' ? '现场' : interview.type}</span>
      </div>
      <div class="field-row">
        <span class="label">计划日期</span>
        <span class="value">${formatDate(interview.scheduledAt || interview.interviewDate)}</span>
      </div>
      <div class="field-row">
        <span class="label">计划时间</span>
        <span class="value">${formatTime(interview.interviewTime)}</span>
      </div>
      ${interview.durationMinutes ? `
      <div class="field-row">
        <span class="label">时长</span>
        <span class="value">${interview.durationMinutes} 分钟</span>
      </div>
      ` : ''}
      <div class="field-row">
        <span class="label">状态</span>
        <span class="value">${interview.status === 'Scheduled' ? '已安排' : interview.status === 'Completed' ? '已完成' : interview.status === 'Cancelled' ? '已取消' : interview.status}</span>
      </div>
    </div>

    <p style="margin-top: 20px; color: #6b7280;">请确保您已为此次面试做好准备。您可以通过招聘管理面板访问候选人资料并更新面试结果。</p>
  ` : `
    <p>Hello <strong>${interviewer.name}</strong>,</p>
    <p>You have been assigned to conduct an interview. Please review the details below and prepare accordingly.</p>
    
    <div class="info-box">
      <div class="field-row">
        <span class="label">Candidate</span>
        <span class="value">${interview.candidateName}</span>
      </div>
      <div class="field-row">
        <span class="label">Interview Type</span>
        <span class="value">${interview.type}</span>
      </div>
      <div class="field-row">
        <span class="label">Scheduled Date</span>
        <span class="value">${formatDate(interview.scheduledAt || interview.interviewDate)}</span>
      </div>
      <div class="field-row">
        <span class="label">Scheduled Time</span>
        <span class="value">${formatTime(interview.interviewTime)}</span>
      </div>
      ${interview.durationMinutes ? `
      <div class="field-row">
        <span class="label">Duration</span>
        <span class="value">${interview.durationMinutes} minutes</span>
      </div>
      ` : ''}
      <div class="field-row">
        <span class="label">Status</span>
        <span class="value">${interview.status}</span>
      </div>
    </div>

    <p style="margin-top: 20px; color: #6b7280;">Please ensure you are prepared for this interview. You can access the candidate's profile and update the interview results through the recruitment dashboard.</p>
  `;

  const buttonText = isZh ? '查看招聘管理面板' : 'View Recruitment Dashboard';
  return baseTemplate(title, content, color, link, buttonText);
};

export const getAssignedNotificationTemplate = (assigneeName, type, title, link, details = '', lang = 'zh', assignedByName = '') => {
  const isZh = lang === 'zh';
  const typeText = type === 'Task' ? (isZh ? '任务' : 'Task') : (isZh ? '工单' : 'Ticket');
  const color = '#8b5cf6'; // Violet

  const content = isZh ? `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>你好，<strong>${assigneeName}</strong>！</p>
        <p style="color: #6b7280;">您有一个新的${typeText}被分配给您。</p>
    </div>

    <div style="background-color: #f3f4f6; border-radius: 8px; padding: 20px; margin-bottom: 25px; text-align: left;">
        <h2 style="color: #111827; margin-top: 0; font-size: 18px; margin-bottom: 10px;">${title}</h2>
        ${assignedByName ? `<p style="color: #4b5563; font-size: 14px; margin-bottom: 6px;">分配人: <strong>${assignedByName}</strong></p>` : ''}
        ${details ? `<p style="color: #4b5563; font-size: 14px; margin-bottom: 0;">${details}</p>` : ''}
    </div>

    <div style="text-align: center; margin-bottom: 30px;">
        <p style="color: #6b7280; font-size: 14px;">请点击下方按钮查看详情并处理。</p>
    </div>
  ` : `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>Hello, <strong>${assigneeName}</strong>!</p>
        <p style="color: #6b7280;">A new ${typeText} has been assigned to you.</p>
    </div>

    <div style="background-color: #f3f4f6; border-radius: 8px; padding: 20px; margin-bottom: 25px; text-align: left;">
        <h2 style="color: #111827; margin-top: 0; font-size: 18px; margin-bottom: 10px;">${title}</h2>
        ${assignedByName ? `<p style="color: #4b5563; font-size: 14px; margin-bottom: 6px;">Assigned by: <strong>${assignedByName}</strong></p>` : ''}
        ${details ? `<p style="color: #4b5563; font-size: 14px; margin-bottom: 0;">${details}</p>` : ''}
    </div>

    <div style="text-align: center; margin-bottom: 30px;">
        <p style="color: #6b7280; font-size: 14px;">Please click the button below to view details.</p>
    </div>
  `;

  const emailTitle = isZh ? `新${typeText}分配` : `New ${typeText} Assignment`;
  const buttonText = isZh ? '查看详情' : 'View Details';

  return baseTemplate(emailTitle, content, color, link, buttonText);
};

/**
 * Batch task assignment: one email for multiple tasks (subject: 你有多个任务需要处理)
 * @param {string} assigneeName
 * @param {Array<{ id: string, title: string }>} tasks
 * @param {string} projectName
 * @param {string} projectId - for link
 * @param {string} lang
 * @param {string} assignedByName
 */
export const getBatchAssignedTasksNotificationTemplate = (assigneeName, tasks, projectName, projectId, lang = 'zh', assignedByName = '') => {
  const isZh = lang === 'zh';
  const color = '#8b5cf6';
  const link = `${config.appUrl || ''}/rd-projects/${projectId || ''}`;
  const taskListHtml = (tasks || [])
    .slice(0, 50)
    .map((t, i) => `<tr><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${i + 1}</td><td style="padding:8px 12px; border-bottom:1px solid #e5e7eb;">${escapeHtml(String(t.title || ''))}</td></tr>`)
    .join('');
  const moreText = (tasks || []).length > 50 ? (isZh ? `等共 ${tasks.length} 个任务` : ` and ${tasks.length - 50} more (${tasks.length} total)`) : '';

  const content = isZh ? `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>你好，<strong>${escapeHtml(assigneeName)}</strong>！</p>
        <p style="color: #6b7280;">以下多个研发任务已分配给您处理。</p>
    </div>
    <div style="background-color: #f3f4f6; border-radius: 8px; padding: 20px; margin-bottom: 25px; text-align: left;">
        <p style="color: #4b5563; font-size: 14px; margin-bottom: 10px;">项目: <strong>${escapeHtml(projectName)}</strong></p>
        ${assignedByName ? `<p style="color: #4b5563; font-size: 14px; margin-bottom: 12px;">分配人: <strong>${escapeHtml(assignedByName)}</strong></p>` : ''}
        <table style="width:100%; border-collapse: collapse; font-size: 14px;">
            <thead><tr style="background:#e5e7eb;"><th style="padding:8px 12px; text-align:left;">#</th><th style="padding:8px 12px; text-align:left;">任务标题</th></tr></thead>
            <tbody>${taskListHtml}</tbody>
        </table>
        ${moreText ? `<p style="margin-top:8px; color:#6b7280; font-size:13px;">${moreText}</p>` : ''}
    </div>
    <div style="text-align: center; margin-bottom: 30px;">
        <p style="color: #6b7280; font-size: 14px;">请点击下方按钮进入项目查看并处理。</p>
    </div>
  ` : `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>Hello, <strong>${escapeHtml(assigneeName)}</strong>!</p>
        <p style="color: #6b7280;">The following tasks have been assigned to you.</p>
    </div>
    <div style="background-color: #f3f4f6; border-radius: 8px; padding: 20px; margin-bottom: 25px; text-align: left;">
        <p style="color: #4b5563; font-size: 14px; margin-bottom: 10px;">Project: <strong>${escapeHtml(projectName)}</strong></p>
        ${assignedByName ? `<p style="color: #4b5563; font-size: 14px; margin-bottom: 12px;">Assigned by: <strong>${escapeHtml(assignedByName)}</strong></p>` : ''}
        <table style="width:100%; border-collapse: collapse; font-size: 14px;">
            <thead><tr style="background:#e5e7eb;"><th style="padding:8px 12px; text-align:left;">#</th><th style="padding:8px 12px; text-align:left;">Task Title</th></tr></thead>
            <tbody>${taskListHtml}</tbody>
        </table>
        ${moreText ? `<p style="margin-top:8px; color:#6b7280; font-size:13px;">${moreText}</p>` : ''}
    </div>
    <div style="text-align: center; margin-bottom: 30px;">
        <p style="color: #6b7280; font-size: 14px;">Please click the button below to view and handle them.</p>
    </div>
  `;

  const emailTitle = isZh ? '你有多个任务需要处理' : 'You have multiple tasks to handle';
  const buttonText = isZh ? '查看项目任务' : 'View Project Tasks';
  return baseTemplate(emailTitle, content, color, link, buttonText);
};

/**
 * Daily RD task deadline digest: same visual language as batch task assignment (violet, baseTemplate, table in gray card).
 * @param {string} recipientName
 * @param {Array<{ taskTitle: string, projectName: string, daysLeft: number, openUrl: string }>} rows
 * @param {string} lang - 'zh' | 'en'
 */
export const getRdTaskDeadlineDigestTemplate = (recipientName, rows, lang = 'zh') => {
  const isZh = lang === 'zh';
  const color = '#8b5cf6';
  const list = (rows || []).slice(0, 50);
  const primaryLink = `${config.appUrl || ''}/rd-projects`;

  const dueLabel = (daysLeft) => {
    if (daysLeft < 0) {
      return isZh ? `已逾期 ${Math.abs(daysLeft)} 天` : `Overdue by ${Math.abs(daysLeft)} day(s)`;
    }
    if (daysLeft === 0) {
      return isZh ? '今日到期' : 'Due today';
    }
    return isZh ? `剩余 ${daysLeft} 天` : `Due in ${daysLeft} day(s)`;
  };

  const taskRowsHtml = list
    .map((r, i) => {
      const label = dueLabel(r.daysLeft);
      const urgencyStyle =
        r.daysLeft < 0 ? 'color:#b91c1c;font-weight:600;' : r.daysLeft === 0 ? 'color:#c2410c;font-weight:600;' : 'color:#4b5563;';
      return `<tr>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; vertical-align:top;">${i + 1}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; vertical-align:top;">${escapeHtml(String(r.taskTitle || ''))}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; vertical-align:top;">${escapeHtml(String(r.projectName || ''))}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; vertical-align:top; ${urgencyStyle}">${escapeHtml(label)}</td>
        <td style="padding:8px 12px; border-bottom:1px solid #e5e7eb; vertical-align:top;"><a href="${escapeHtml(String(r.openUrl || ''))}" style="color:${color};font-weight:600;">${isZh ? '打开' : 'Open'}</a></td>
      </tr>`;
    })
    .join('');

  const moreCount = (rows || []).length - list.length;
  const moreText =
    moreCount > 0
      ? isZh
        ? `另有 ${moreCount} 个任务未列出，请在系统中查看。`
        : `${moreCount} more task(s) not shown — open RD projects to see all.`
      : '';

  const content = isZh
    ? `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>你好，<strong>${escapeHtml(recipientName)}</strong>！</p>
        <p style="color: #6b7280;">以下研发任务即将到期或已逾期（含您负责或作为项目负责人的任务），请及时处理。</p>
    </div>
    <div style="background-color: #f3f4f6; border-radius: 8px; padding: 20px; margin-bottom: 25px; text-align: left;">
        <table style="width:100%; border-collapse: collapse; font-size: 14px;">
            <thead><tr style="background:#e5e7eb;">
              <th style="padding:8px 12px; text-align:left;">#</th>
              <th style="padding:8px 12px; text-align:left;">任务</th>
              <th style="padding:8px 12px; text-align:left;">项目</th>
              <th style="padding:8px 12px; text-align:left;">期限</th>
              <th style="padding:8px 12px; text-align:left;">操作</th>
            </tr></thead>
            <tbody>${taskRowsHtml}</tbody>
        </table>
        ${moreText ? `<p style="margin-top:8px; color:#6b7280; font-size:13px;">${moreText}</p>` : ''}
    </div>
    <div style="text-align: center; margin-bottom: 30px;">
        <p style="color: #6b7280; font-size: 14px;">请点击下方按钮进入研发项目列表。</p>
    </div>
  `
    : `
    <div style="text-align: center; margin-bottom: 20px;">
        <p>Hello, <strong>${escapeHtml(recipientName)}</strong>!</p>
        <p style="color: #6b7280;">These RD tasks are due within three days or are overdue (assignee or team lead).</p>
    </div>
    <div style="background-color: #f3f4f6; border-radius: 8px; padding: 20px; margin-bottom: 25px; text-align: left;">
        <table style="width:100%; border-collapse: collapse; font-size: 14px;">
            <thead><tr style="background:#e5e7eb;">
              <th style="padding:8px 12px; text-align:left;">#</th>
              <th style="padding:8px 12px; text-align:left;">Task</th>
              <th style="padding:8px 12px; text-align:left;">Project</th>
              <th style="padding:8px 12px; text-align:left;">Due</th>
              <th style="padding:8px 12px; text-align:left;"></th>
            </tr></thead>
            <tbody>${taskRowsHtml}</tbody>
        </table>
        ${moreText ? `<p style="margin-top:8px; color:#6b7280; font-size:13px;">${moreText}</p>` : ''}
    </div>
    <div style="text-align: center; margin-bottom: 30px;">
        <p style="color: #6b7280; font-size: 14px;">Use the button below to open the RD projects list.</p>
    </div>
  `;

  const n = (rows || []).length;
  const emailTitle = isZh ? `研发任务到期提醒（${n}）` : `RD task deadline reminders (${n})`;
  const buttonText = isZh ? '查看研发项目' : 'View RD projects';
  return baseTemplate(emailTitle, content, color, primaryLink, buttonText);
};

function escapeHtml(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
