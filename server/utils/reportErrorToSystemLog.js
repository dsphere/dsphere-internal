/**
 * 将异常上报到系统日志（error_reports）。
 * 有 req 时用 captureServerError，无 req 时用 captureCronError。非阻塞，可安全在 catch 中调用。
 * @param {Error} err 异常对象
 * @param {object} [req] 请求对象；有则按 HTTP 错误上报
 * @param {object} [context] 无 req 时使用，如 { path: '[module]', stage: '...' }
 */
export function reportErrorToSystemLog(err, req = null, context = {}) {
  if (!err) return;
  import('../modules/prod_issue_automation/prodIssueAutomation.service.js')
    .then((m) => {
      if (req) m.captureServerError(err, req);
      else m.captureCronError(err, context.path ? context : { path: '[server]', ...context });
    })
    .catch(() => {});
}
