import { LocaleMap } from './types';

export const common_dialog = {
  en: {
    'dialog.confirmDelete.title': 'Confirm Deletion',
    'dialog.confirmDelete.message': 'Are you sure you want to delete this item? This action cannot be undone.',
    'dialog.confirm.btn': 'Confirm',
    'dialog.cancel.btn': 'Cancel',
    'dialog.ok.btn': 'OK',
    'dialog.warning.title': 'Validation Error',
    'dialog.discard.title': 'Unsaved Changes',
    'dialog.discard.message': 'You have unsaved changes. Are you sure you want to close this panel?',
    'dialog.discard.confirm': 'Discard Changes',
  } as LocaleMap,
  zh: {
    'dialog.confirmDelete.title': '确认删除',
    'dialog.confirmDelete.message': '您确定要删除此项目吗？此操作无法撤消。',
    'dialog.confirm.btn': '确认',
    'dialog.cancel.btn': '取消',
    'dialog.ok.btn': '确定',
    'dialog.warning.title': '验证提示',
    'dialog.discard.title': '未保存的更改',
    'dialog.discard.message': '您有未保存的更改。确定要关闭此面板吗？',
    'dialog.discard.confirm': '放弃更改',
  } as LocaleMap,
};
