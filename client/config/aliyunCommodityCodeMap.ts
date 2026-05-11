export const ALIYUN_COMMODITY_CODE_LABELS: Record<string, string> = {
    scu_DataProcessing_dp_cn: '存储容量单位（SCU）数据处理资源包',
    dmbag: 'Direct Mail 邮件推送资源包',
    '2ossbag': 'OSS 预付费资源包',
    sls_plan_bag: 'SLS 预付费计划资源包',
    dcdnpaybag: 'DCDN/CDN 流量或请求资源包',
    selectdb_storage_dp_cn: 'SelectDB 存储资源包'
};

export const ALIYUN_COMMODITY_MAP_SETTING_KEY = 'aliyun_commodity_map_json';

export const resolveAliyunCommodityName = (
    commodityCode: string | undefined,
    options: {
        dynamicMap?: Record<string, string>;
        customMap?: Record<string, string>;
    } = {}
) => {
    const normalized = String(commodityCode || '').trim();
    if (!normalized) return '-';
    const dynamicMap = options.dynamicMap || {};
    const customMap = options.customMap || {};

    return customMap[normalized]
        || dynamicMap[normalized]
        || ALIYUN_COMMODITY_CODE_LABELS[normalized]
        || normalized;
};
