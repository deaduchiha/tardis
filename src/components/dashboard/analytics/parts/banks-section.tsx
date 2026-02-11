import type { BankAnalyticsRow } from './types'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatRial } from './utils'

interface AnalyticsBanksSectionProps {
  banksLoading: boolean
  banks: BankAnalyticsRow[]
}

export function AnalyticsBanksSection(props: AnalyticsBanksSectionProps) {
  const { banksLoading, banks } = props

  const hasData = (banks?.length ?? 0) > 0

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle>وضعیت بانک‌ها / نقدینگی</CardTitle>
      </CardHeader>
      <CardContent>
        {banksLoading
          ? (
              <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
            )
          : !hasData
              ? (
                  <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                )
              : (
                  <>
                    <Table className="border" dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right text-[11px]">حساب بانکی</TableHead>
                          <TableHead className="text-right text-[11px]">موجودی فعلی</TableHead>
                          <TableHead className="text-right text-[11px]">تعداد فاکتور</TableHead>
                          <TableHead className="text-right text-[11px]">ورودی در بازه</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {banks.map(row => (
                          <TableRow key={row.id}>
                            <TableCell className="text-right text-xs">
                              {row.name}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {formatRial(row.balance)}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.invoiceCount}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {formatRial(row.totalIn)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <div className="mt-4 h-40">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={banks}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="name" />
                          <YAxis tickFormatter={v => formatRial(v as number)} />
                          <Tooltip
                            formatter={value => `${formatRial(value as number)} تومان`}
                            labelFormatter={label => `بانک: ${label as string}`}
                          />
                          <Bar dataKey="totalIn" fill="#0f766e" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}
      </CardContent>
    </Card>
  )
}
