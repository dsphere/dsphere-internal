import React from 'react';
import { Row, Col, Card, Tag, Progress } from 'antd';
import { formatMinUnit, calculateDaysFromHours } from '../utils/formatters';

export default function LeaveBalanceCard({ balances }) {
  if (!balances || balances.length === 0) {
    return <div>暂无假期余额信息</div>;
  }

  return (
    <Row gutter={[16, 16]}>
      {balances.map((item) => {
        const total = item.available + item.used + item.frozen;
        const percent = total > 0 ? ((total - item.available) / total) * 100 : 0;
        return (
          <Col xs={24} sm={12} md={8} lg={6} key={item.typeId}>
            <Card size="small" hoverable>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong>{item.typeName}</strong>
                {item.willExpireOn && new Date(item.willExpireOn) < new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) && (
                  <Tag color="orange">即将过期</Tag>
                )}
              </div>
              <div style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 8 }}>
                {Number(item.available).toFixed(1)}
                <span style={{ fontSize: 14, fontWeight: 'normal', color: '#999', marginLeft: 4 }}>小时</span>
              </div>
              <div style={{ color: '#666', fontSize: 12 }}>
                已使用 {Number(item.used).toFixed(1)} / 冻结 {Number(item.frozen).toFixed(1)}
              </div>
              {total > 0 && (
                <Progress
                  percent={Math.round(percent)}
                  size="small"
                  strokeColor={percent > 80 ? '#faad14' : '#1890ff'}
                />
              )}
            </Card>
          </Col>
        );
      })}
    </Row>
  );
}
