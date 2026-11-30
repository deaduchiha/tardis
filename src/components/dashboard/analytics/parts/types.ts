import type { ApiClientOutputs } from '@/server/api/client';

export type CustomerAnalyticsRow =
  ApiClientOutputs['analytics']['getCustomerAnalytics']['data'][number];

export type ProductAnalyticsRow =
  ApiClientOutputs['analytics']['getProductAnalytics']['data'][number];

export type BankAnalyticsRow = ApiClientOutputs['analytics']['getBankAnalytics']['data'][number];

export type AnalyticsSummaryData = ApiClientOutputs['analytics']['getSummary'];

export type ReceivablesAnalyticsData = ApiClientOutputs['analytics']['getReceivables'];
