import React from 'react';
import { Form, Input, Select, Radio, Button, Space, Switch } from 'antd';

const { Option } = Select;

export default function LeaveTypeForm({ form, editingId, onSubmit, onCancel, loading }) {
  return (
    <Form form={form} layout="vertical" onFinish={onSubmit}>
      <Form.Item
        name="name"
        label="假期名称"
        rules={[{ required: true, message: '请输入假期名称' }]}
      >
        <Input placeholder="例如：年假、事假" />
      </Form.Item>

      <Form.Item
        name="paid_type"
        label="计薪方式"
        initialValue="FULL"
        rules={[{ required: true }]}
      >
        <Radio.Group>
          <Radio value="FULL">全薪</Radio>
          <Radio value="PROPORTIONAL">按比例计薪</Radio>
          <Radio value="UNPAID">不计薪</Radio>
        </Radio.Group>
      </Form.Item>

      <Form.Item
        shouldUpdate={(prev, curr) => prev.paid_type !== curr.paid_type}
      >
        {({ getFieldValue }) => 
          getFieldValue('paid_type') === 'PROPORTIONAL' ? (
            <Form.Item
              name="paid_ratio"
              label="计薪比例 (%)"
              rules={[{ required: true }]}
            >
              <Input type="number" min={0} max={100} placeholder="例如 80 表示 80%" />
            </Form.Item>
          ) : null
        }
      </Form.Item>

      <Form.Item
        name="min_unit"
        label="最小请假单位"
        initialValue="HALF_DAY"
        rules={[{ required: true }]}
      >
        <Select placeholder="选择最小单位">
          <Option value="DAY">天</Option>
          <Option value="HALF_DAY">半天</Option>
          <Option value="HOUR">小时</Option>
        </Select>
      </Form.Item>

      <Form.Item
        name="status"
        label="是否启用"
        valuePropName="checked"
        initialValue={true}
      >
        <Switch checkedChildren="启用" unCheckedChildren="停用" />
      </Form.Item>

      <Form.Item>
        <Space>
          <Button type="primary" htmlType="submit" loading={loading}>
            保存
          </Button>
          <Button onClick={onCancel}>取消</Button>
        </Space>
      </Form.Item>
    </Form>
  );
}
