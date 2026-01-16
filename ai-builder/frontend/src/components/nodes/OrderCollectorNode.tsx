'use client';

import { memo } from 'react';
import { NodeProps, Handle, Position } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { OrderCollectorNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';
import { ShoppingCart, CreditCard, Truck, Send } from 'lucide-react';

function OrderCollectorNode({ data, selected }: NodeProps) {
  const nodeData = data as OrderCollectorNodeData;
  const { t } = useLanguage();

  // Check if channel is configured
  const hasChannel = !!nodeData.telegramChannelId;

  return (
    <BaseNode
      type="orderCollector"
      label={nodeData.label}
      selected={selected}
      hasOutput={false}
    >
      <div className="space-y-2 text-sm">
        {/* Channel configuration */}
        <div className="flex items-center gap-2">
          <Send className="w-3 h-3" style={{ color: hasChannel ? '#10b981' : '#ef4444' }} />
          <span className="text-xs" style={{ color: 'var(--muted)' }}>
            {hasChannel ? 'Kanal sozlangan' : 'Kanal sozlanmagan'}
          </span>
        </div>

        {/* Payment info */}
        <div className="flex items-center gap-2">
          <CreditCard className="w-3 h-3" style={{ color: nodeData.alwaysRequirePayment ? '#10b981' : '#3b82f6' }} />
          <span className="text-xs" style={{ color: 'var(--muted)' }}>
            {nodeData.alwaysRequirePayment
              ? 'Hammasi: oldindan to\'lov'
              : nodeData.requirePaymentForRegion
                ? 'Viloyat: oldindan to\'lov'
                : 'To\'lovsiz'}
          </span>
        </div>

        {/* Payment routing indicator */}
        <div className="pt-2 border-t mt-2" style={{ borderColor: 'var(--border)' }}>
          <div className="text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span style={{ color: '#10b981' }}>Toshkent</span>
              <span style={{ color: 'var(--muted)' }}>25,000 so'm</span>
            </div>
            <div className="flex items-center justify-between">
              <span style={{ color: '#f59e0b' }}>Viloyat</span>
              <span style={{ color: 'var(--muted)' }}>25-50k so'm</span>
            </div>
          </div>
        </div>
      </div>

      {/* Output handles: success (no payment needed) and payment_required */}
      <Handle
        type="source"
        position={Position.Right}
        id="success"
        style={{
          background: '#10b981',
          top: '40%'
        }}
        title="Muvaffaqiyatli (to'lovsiz)"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="payment_required"
        style={{
          background: '#f59e0b',
          top: '70%'
        }}
        title="To'lov kerak"
      />
    </BaseNode>
  );
}

export default memo(OrderCollectorNode);
