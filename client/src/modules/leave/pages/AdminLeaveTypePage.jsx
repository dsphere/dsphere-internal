import React, { useState } from 'react';
import { Card, Table, Button, Space, Tag, message, Modal, Form, Input, Select, Switch, Radio, Tree, Dropdown } from 'antd';
import { PlusOutlined, MoreOutlined, DownOutlined } from '@ant-design/icons';
import {
  useLeaveTypes,
  useCreateLeaveType,
  useUpdateLeaveType,
  useUpdateLeaveTypeStatus,
  useDeleteLeaveType,
  useBootstrapDefaultTypes
} from '../hooks/useLeaveTypes';
import { formatMinUnit, formatPaidType } from '../utils/formatters';
import LeaveTypeForm from '../components/LeaveTypeForm';

export default function AdminLeaveTypePage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form] = Form.useForm();
  const { data, isLoading } = useLeaveTypes();
  const createMutation = useCreateLeaveType();
  const updateMutation = useUpdateLeaveType();
  const statusMutation = useUpdateLeaveTypeStatus();
  const deleteMutation = useDeleteLeaveType();
  const bootstrapMutation = useBootstrapDefaultTypes();

  const leaveTypes = data?.data || [];

  const handleCreate = () => {
    setEditingId(null);
    form.resetFields();
    setIsModalOpen(true);
  };

  const handleEdit = (record) => {
    setEditingId(record.id);
    form.setFieldsValue({
      name: record.name,
      paid_type: record.paid_type,
      paid_ratio: record.paid_ratio,
      min_unit: record.min_unit,
      status: record.status === 'ACTIVE',
    });
    setIsModalOpen(true);
  };

  const handleDelete = (record) => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除此假期类型吗？只有无历史记录的类型才可删除。',
      onOk: async () => {
        try {
          await deleteMutation.mutateAsync(record.id);
          message.success('删除成功');
        } catch (err) {
          message.error(err.message || '删除失败');
        }
      }
    });
  };

  const handleToggleStatus = async (record) => {
    const newStatus = record.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await statusMutation.mutateAsync({ id: record.id, status: newStatus });
      message.success('状态更新成功');
    } catch (err) {
      message.error(err.message || '更新失败');
    }
  };

  const handleSubmit = async (values) => {
    try {
      const data = {
        ...values,
        status: values.status ? 'ACTIVE' : 'INACTIVE',
      };
      if (editingId) {
        await updateMutation.mutateAsync({ id: editingId, data });
        message.success('更新成功');
      } else {
        await createMutation.mutateAsync(data);
        message.success('创建成功');
      }
      setIsModalOpen(false);
    } catch (err) {
      message.error(err.message || '保存失败');
    }
  };

  const handleBootstrap = async () => {
    try {
      const res = await bootstrapMutation.mutateAsync();
      const { createdCount, updatedCount } = res.data;
      message.success(`初始化完成：创建 ${createdCount}，更新 ${updatedCount}`);
    } catch (err) {
      message.error(err.message || '初始化失败');
    }
  };

  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '计薪方式',
      dataIndex: 'paid_type',
      key: 'paidType',
      render: formatPaidType,
    },
    {
      title: '最小单位',
      dataIndex: 'min_unit',
      key: 'minUnit',
      render: formatMinUnit,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status) => (
        <Tag color={status === 'ACTIVE' ? 'green' : 'default'}>
          {status === 'ACTIVE' ? '启用' : '停用'}
        </Tag>
      ),
    },
    {
      title: '排序',
      dataIndex: 'sort_order',
      key: 'sortOrder',
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Space size="middle">
          <Button size="small" onClick={() => handleEdit(record)}>
            编辑
          </Button>
          <Button size="small" onClick={() => handleToggleStatus(record)}>
            {record.status === 'ACTIVE' ? '停用' : '启用'}
          </Button>
          <Button size="small" danger onClick={() => handleDelete(record)}>
            删除
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: 16 }}>
      <Card
        title="假期类型管理"
        extra={
          <Space>
            <Button onClick={handleBootstrap}>
              初始化默认假期
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
              新建假期类型
            </Button>
          </Space>
        }
      >
        <Table
          columns={columns}
          dataSource={leaveTypes}
          loading={isLoading}
          rowKey="id"
        />
      </Card>

      <Modal
        title={editingId ? '编辑假期类型' : '新建假期类型'}
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        width={700}
      >
        <LeaveTypeForm
          form={form}
          editingId={editingId}
          onSubmit={handleSubmit}
          onCancel={() => setIsModalOpen(false)}
          loading={createMutation.isPending || updateMutation.isPending}
        />
      </Modal>
    </div>
  );
}
