export const formatMinUnit = (unit) => {
  const map = {
    DAY: '天',
    HALF_DAY: '半天',
    HOUR: '小时'
  };
  return map[unit] || unit;
};

export const formatPaidType = (type) => {
  const map = {
    FULL: '全薪',
    UNPAID: '不计薪',
    PROPORTIONAL: '按比例计薪'
  };
  return map[type] || type;
};

export const formatRequestStatus = (status) => {
  const map = {
    PENDING: '待审批',
    APPROVED: '已通过',
    REJECTED: '已拒绝',
    CANCELLED: '已取消'
  };
  return map[status] || status;
};

export const formatIssueType = (type) => {
  const map = {
    AUTO: '自动发放',
    MANUAL: '手动导入',
    CARRYOVER: '结转',
    COMPENSATORY: '加班转入'
  };
  return map[type] || type;
};

export const formatDuration = (hours, unit) => {
  if (unit === 'HOUR') return `${hours} 小时`;
  if (unit === 'HALF_DAY') {
    const halfDays = hours / 4;
    return `${halfDays} 半天`;
  }
  const days = hours / 8;
  return `${days} 天`;
};

export const formatDate = (dateStr) => {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('zh-CN');
};

export const formatDateTime = (dateStr) => {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleString('zh-CN');
};

export const calculateDaysFromHours = (hours, minUnit) => {
  switch (minUnit) {
    case 'HOUR':
      return hours;
    case 'HALF_DAY':
      return hours / 4;
    case 'DAY':
    default:
      return hours / 8;
  }
};
