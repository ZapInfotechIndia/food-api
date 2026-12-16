export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

export const ORDER_STATUS_LABELS = {
  placed: 'Order Placed',
  accepted: 'Order Accepted',
  preparing: 'Preparing Your Food',
  ready: 'Order Ready',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const ORDER_STATUS_TRANSITIONS = {
  placed: ['accepted', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered'],
  delivered: [],
  cancelled: [],
};

export const ACTIVE_ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
];

export const CANCELLABLE_ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready',
];

export const COMPLETED_ORDER_STATUSES = [
  'delivered',
  'cancelled',
];