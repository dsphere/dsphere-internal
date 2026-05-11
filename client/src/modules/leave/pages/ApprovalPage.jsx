import React, { useState } from 'react';
import { Card, Table, Button, Space, message, Modal, Form, Input, Descriptions, Tag } from 'antd';
import { CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { usePendingApprovals, useApproveLeaveRequest, useRejectLeaveRequest, useLeaveRequestDetail } from '../hooks/useLeaveRequests';
import { formatRequestStatus, formatDate, formatDuration, formatDateTime } from '../utils/formatters';

export default function LeaveApprovalPage() {
  const [selectedId, setSelectedId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form] = Form.useForm();
  const { data, isLoading } = usePendingApprovals({ page: 1, limit: 20 });
  const { data: detail } = useLeaveRequestDetail(selectedId);
  const approveMutation = useApproveLeaveRequest();
  const rejectMutation = useRejectLeaveRequest();

  const requests = data?.data?.items || [];
  const total = data?.meta?.total || 0;

  const handleView = (record) => {
    setSelectedId(record.id);
    setIsModalOpen(true);
  };

  const handleApprove = async () => {
    try {
      const { comments } = form.getFieldsValue();
      await approveMutation.mutateAsync({ id: selectedId, comments });
      message.success('审批通过');
      setIsModalOpen(false);
      form.resetFields();
    } catch (err) {
      message.error(err.message || '审批失败');
    }
  };

  const handleReject = async () => {
    try {
      const { comments } = form.getFieldsValue();
      await rejectMutation.mutateAsync({ id: selectedId, comments });
      message.success('已拒绝');
      setIsModalOpen(false);
      form.resetFields();
    } catch (err) {
      message.error(err.message || '操作失败');
    }
  };

  const columns = [
    {
      title: '申请人',
      dataIndex: 'user_name',
      key: 'userName',
    },
    {
      title: '假期类型',
      dataIndex: 'leave_type_name',
      key: 'leaveTypeName',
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
      render: (hours) => formatDuration(hours),
    },
    {
      title: '申请时间',
      dataIndex: 'created_at',
      key: 'createdAt',
      render: formatDateTime,
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Button size="small" onClick={() => handleView(record)}>
          处理
        </Button>
      ),
    },
  ];

  const getStatusTag = (status) => {
    const colorMap = {
      PENDING: 'blue',
      APPROVED: 'green',
      REJECTED: 'red',
      CANCELLED: 'gray',
    };
    return <Tag color={colorMap[status]}>{formatRequestStatus(status)}</Tag>;
  };

  return (
    <div style={{ padding: 16 }}>
      <Card title="待我审批">
        <Table
          columns={columns}
          dataSource={requests}
          loading={isLoading}
          pagination={{
            total,
            pageSize: 20,
          }}
          rowKey="id"
        />
      </Card>

      <Modal
        title="审批请假申请"
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        width={700}
      >
        {detail?.data && (
          <>
            <Descriptions bordered column={1}>
              <Descriptions.Item label="申请人">{detail.data.user_name || detail.data.user_id}</Descriptions.Item>
              <Descriptions.Item label="假期类型">{detail.data.leave_type?.name || '-'}</Descriptions.Item>
              <Descriptions.Item label="开始时间">{formatDateTime(detail.data.start_time)}</Descriptions.Item>
              <Descriptions.Item label="结束时间">{formatDateTime(detail.data.end_time)}</Descriptions.Item>
              <Descriptions.Item label="时长">{formatDuration(detail.data.duration_hours)}</Descriptions.Item>
              <Descriptions.Item label="请假原因">{detail.data.reason || '-'}</Descriptions.Item>
              <Descriptions.Item label="状态">{getStatusTag(detail.data.status)}</Descriptions.Item>
            </Descriptions>

            <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
              <Form.Item name="comments" label="审批意见">
                <Input.TextArea rows={3} placeholder="请输入审批意见（可选）" />
              </Form.Item>
              <Form.Item>
                <Space>
                  <Button
                    type="primary"
                    icon={<CheckOutlined />}
                    onClick={handleApprove}
                    loading={approveMutation.isPending}
                  >
                    通过
                  </Button>
                  <Button
                    danger
                    icon={<CloseOutlined />}
                    onClick={handleReject}
                    loading={rejectMutation.isPending}
                  >
                    拒绝
                  </Button>
                  <Button onClick={() => setIsModalOpen(false)}>取消</Button>
                </Space>
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>
    </div>
  );
}
