import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export default function Parts() {
  return (
    <Card className="border border-border/60 shadow-none ring-0">
      <CardHeader>
        <CardTitle>قطعات</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          مدیریت قطعات به‌زودی اینجا اضافه می‌شود.
        </p>
      </CardContent>
    </Card>
  )
}
