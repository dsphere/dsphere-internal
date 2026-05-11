import React, { useState } from 'react';
import { Card, Table, Button, Space, Input, message, Modal, Form, DatePicker, InputNumber } from 'antd';
import { PlusOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { useAdminLeaveBalances, useAdjustLeaveBalance, useGenerateLeaveBalances } from '../hooks/useLeaveBalance';
import { useLeaveTypes } from '../hooks/useLeaveTypes';
import { formatDate } from '../utils/formatters';

export default function AdminBalancePage() {
  const [params, setParams] = useState({ page: 1, limit: 20 });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form] = Form.useForm();
  const { data, isLoading } = useAdminLeaveBalances(params);
  const { data: typesRes } = useLeaveTypes();
  const adjustMutation = useAdjustLeaveBalance();
  const generateMutation = useGenerateLeaveBalances();

  const items = data?.data?.items || [];
  const total = data?.meta?.total || 0;
  const leaveTypes = typesRes?.data || [];

  const handleAdjust = () => {
    form.resetFields();
    setIsModalOpen(true);
  };

  const handleSubmit = async (values) => {
    try {
      await adjustMutation.mutateAsync(values);
      message.success('调整成功');
      setIsModalOpen(false);
    } catch (err) {
      message.error(err.message || '调整失败');
    }
  };

  const handleGenerate = async () => {
    Modal.confirm({
      title: '生成年度额度',
      content: '确认要生成当前年度的自动额度吗？这会更新所有符合条件用户的额度。',
      onOk: async () => {
        try {
          const year = new Date().getFullYear();
          await generateMutation.mutateAsync(year);
          message.success('生成成功');
        } catch (err) {
          message.error(err.message || '生成失败');
        }
      }
    });
  };

  const columns = [
    {
      title: '员工ID',
      dataIndex: 'user_id',
      key: 'userId',
    },
    {
      title: '员工姓名',
      dataIndex: ['user', 'name'],
      key: 'userName',
    },
    {
      title: '假期类型',
      dataIndex: ['leave_type', 'name'],
      key: 'leaveType',
    },
    {
      title: '总额度',
      dataIndex: 'total_amount',
      key: 'totalAmount',
      render: (v) => Number(v).toFixed(2),
    },
    {
      title: '已使用',
      dataIndex: 'used_amount',
      key: 'usedAmount',
      render: (v) => Number(v).toFixed(2),
    },
    {
      title: '已冻结',
      dataIndex: 'frozen_amount',
      key: 'frozenAmount',
      render: (v) => Number(v).toFixed(2),
    },
    {
      title: '可用',
      key: 'available',
      render: (_, record) => {
        const available = Number(record.total_amount) - Number(record.used_amount || 0) - Number(record.frozen_amount || 0);
        return available.toFixed(2);
      },
    },
    {
      title: '有效期至',
      dataIndex: 'valid_to',
      key: 'validTo',
      render: formatDate,
    },
  ];

  const handleTableChange = (pagination) => {
    setParams({
      ...params,
      page: pagination.current,
      limit: pagination.pageSize,
    });
  };

  return (
    <div style={{ padding: 16 }}>
      <Card
        title="假期余额管理"
        extra={
          <Space>
            <Button onClick={handleGenerate} loading={generateMutation.isPending}>
              生成年度额度
            </Button>
            <Button icon={<DownloadOutlined />}>导出报表</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdjust}>
              调整额度
            </Button>
          </Space>
        }
      >
        <Table
          columns={columns}
          dataSource={items}
          loading={isLoading}
          pagination={{
            current: params.page,
            pageSize: params.limit,
            total,
          }}
          onChange={handleTableChange}
          rowKey="id"
        />
      </Card>

      <Modal
        title="调整额度"
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        width={500}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item
            name="userId"
            label="员工ID"
            rules={[{ required: true, message: '请输入员工ID' }]}
          >
            <InputNumber style={{ width: '100%' }} placeholder="输入员工ID" />
          </Form.Item>

          <Form.Item
            name="leaveTypeId"
            label="假期类型"
            rules={[{ required: true, message: '请选择假期类型' }]}
          >
            <Select placeholder="选择假期类型">
              {leaveTypes.map(t => (
                <Select.Option key={t.id} value={t.id}>
                  {t.name}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            name="amount"
            label="调整数量 (小时)"
            rules={[{ required: true }]}
          >
            <InputNumber
              style={{ width: '100%' }}
              placeholder="正数增加，负数减少"
              step={0.5}
            />
          </Form.Item>

          <Form.Item
            name="validFrom"
            label="生效起始日期"
            initialValue={new Date()}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item
            name="validTo"
            label="有效期至"
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, message: '请填写调整原因' }]}
          >
            <Input.TextArea rows={2} placeholder="请填写调整原因" />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" loading={adjustMutation.isPending}>
                确认调整
              </Button>
              <Button onClick={() => setIsModalOpen(false)}>取消</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
