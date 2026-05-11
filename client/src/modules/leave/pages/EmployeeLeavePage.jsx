import React, { useState } from 'react';
import { Card, Row, Col, Button, Table, Space, message, Modal, Form, DatePicker, Select, Input, Upload } from 'antd';
import { PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { useMyLeaveBalances, useMyLeaveRequests, useCreateLeaveRequest, useCancelLeaveRequest } from '../hooks/useLeaveRequests';
import { useLeaveTypes } from '../hooks/useLeaveTypes';
import { formatMinUnit, formatRequestStatus, formatDuration, formatDate, calculateDaysFromHours } from '../utils/formatters';
import LeaveBalanceCard from '../components/LeaveBalanceCard';

const { TextArea } = Input;

export default function EmployeeLeavePage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form] = Form.useForm();
  const { data: balancesRes, isLoading: balancesLoading } = useMyLeaveBalances();
  const { data: requestsRes, isLoading: requestsLoading } = useMyLeaveRequests({ page: 1, limit: 10 });
  const { data: typesRes } = useLeaveTypes();
  const createMutation = useCreateLeaveRequest();
  const cancelMutation = useCancelLeaveRequest();

  const balances = balancesRes?.data || [];
  const requests = requestsRes?.data?.items || [];
  const total = requestsRes?.meta?.total || 0;
  const leaveTypes = typesRes?.data?.filter(t => t.status === 'ACTIVE') || [];

  const handleCreate = async (values) => {
    try {
      await createMutation.mutateAsync({
        leaveTypeId: values.leaveTypeId,
        startTime: values.range[0].toISOString(),
        endTime: values.range[1].toISOString(),
        reason: values.reason,
        attachments: values.attachments?.fileList?.map(f => f.response?.url || f.url)
      });
      message.success('请假申请提交成功');
      setIsModalOpen(false);
      form.resetFields();
    } catch (err) {
      message.error(err.message || '提交失败');
    }
  };

  const handleCancel = (record) => {
    Modal.confirm({
      title: '确认撤销',
      content: '确定要撤销此请假申请吗？撤销后额度将返还。',
      onOk: async () => {
        try {
          await cancelMutation.mutateAsync({ id: record.id, reason: '用户撤销' });
          message.success('撤销成功');
        } catch (err) {
          message.error(err.message || '撤销失败');
        }
      }
    });
  };

  const columns = [
    {
      title: '假期类型',
      dataIndex: ['leave_type', 'name'],
      key: 'leaveType',
    },
    {
      title: '开始时间',
      dataIndex: 'start_time',
      key: 'startTime',
      render: formatDate,
    },
    {
      title: '结束时间',
      dataIndex: 'end_time',
      key: 'endTime',
      render: formatDate,
    },
    {
      title: '时长',
      dataIndex: 'duration_hours',
      key: 'duration',
      render: (hours, record) => {
        const type = leaveTypes.find(t => t.id === record.leave_type_id);
        return formatDuration(hours, type?.min_unit);
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: formatRequestStatus,
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'createdAt',
      render: formatDate,
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => {
        if (['PENDING', 'APPROVED'].includes(record.status)) {
          return (
            <Button danger size="small" onClick={() => handleCancel(record)}>
              撤销
            </Button>
          );
        }
        return null;
      },
    },
  ];

  return (
    <div style={{ padding: 16 }}>
      <Row gutter={[16, 16]}>
        <Col span={24}>
          <Card
            title="我的假期余额"
            extra={
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setIsModalOpen(true)}>
                发起请假
              </Button>
            }
          >
            <LeaveBalanceCard balances={balances} />
          </Card>
        </Col>
        <Col span={24}>
          <Card title="我的请假记录">
            <Table
              columns={columns}
              dataSource={requests}
              loading={requestsLoading}
              pagination={{
                total,
                pageSize: 10,
              }}
              rowKey="id"
            />
          </Card>
        </Col>
      </Row>

      <Modal
        title="发起请假申请"
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        width={600}
      >
        <Form form={form} layout="vertical" onFinish={handleCreate}>
          <Form.Item
            name="leaveTypeId"
            label="假期类型"
            rules={[{ required: true, message: '请选择假期类型' }]}
          >
            <Select placeholder="请选择假期类型">
              {leaveTypes.map(type => (
                <Select.Option key={type.id} value={type.id}>
                  {type.name} ({formatMinUnit(type.min_unit)})
                </Select.Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            name="range"
            label="起止时间"
            rules={[{ required: true, message: '请选择起止时间' }]}
          >
            <DatePicker.RangePicker
              showTime
              style={{ width: '100%' }}
              placeholder={['开始时间', '结束时间']}
            />
          </Form.Item>

          <Form.Item
            name="reason"
            label="请假原因"
            rules={[{ required: true, message: '请填写请假原因' }]}
          >
            <TextArea rows={3} placeholder="请输入请假原因" />
          </Form.Item>

          <Form.Item name="attachments" label="证明材料">
            <Upload action="/api/upload" listType="text">
              <Button icon={<UploadOutlined />}>上传文件</Button>
            </Upload>
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" loading={createMutation.isPending}>
                提交申请
              </Button>
              <Button onClick={() => setIsModalOpen(false)}>取消</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
