import { LocaleMap } from './types';

export const common_error = {
  en: {
    'error.auth.required': 'Please sign in. Your session may have expired.',
    'error.permission.denied': 'Insufficient permissions',
    'error.access.insufficientPage': 'Insufficient page access permission.',
    'error.access.missingPage': 'Missing page access permission.',
    'error.save.generic': 'Failed to save',
    'error.delete.generic': 'Failed to delete',
    'error.load.generic': 'Failed to load',
    'error.upload.generic': 'Failed to upload',
    'error.upload.image': 'Failed to upload image. Please try again.',
    'error.upload.file': 'Failed to upload file.',
    'error.network': 'Network error. Please try again.',
    'error.unknown': 'An unknown error occurred',
    'error.dsphere.workspaceNotReady':
      'No task workspace is visible to this server yet. The folder may only exist on the runner machine, or DSPHERE_WORKSPACE_ROOT may not point at shared storage. Set ao_tasks.workspace_path when the path is known.',
  } as LocaleMap,
  zh: {
    'error.auth.required': '请先登录，或会话已失效，请重新登录。',
    'error.permission.denied': '权限不足',
    'error.access.insufficientPage': '页面访问权限不足。',
    'error.access.missingPage': '缺少页面访问权限。',
    'error.save.generic': '保存失败',
    'error.delete.generic': '删除失败',
    'error.load.generic': '加载失败',
    'error.upload.generic': '上传失败',
    'error.upload.image': '图片上传失败。请重试。',
    'error.upload.file': '文件上传失败。',
    'error.network': '网络错误。请重试。',
    'error.unknown': '发生未知错误',
    'error.dsphere.workspaceNotReady':
      '当前 API 服务器还看不到该任务的工作区目录（可能只在 Runner 本机，或未挂载共享盘）。可在已知路径时写入 ao_tasks.workspace_path，或配置 DSPHERE_WORKSPACE_ROOT 指向共享存储。',
  } as LocaleMap,
};
