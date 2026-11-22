import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { CalendarDays, MessageSquare, Plus, Send, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { JalaliDateField } from '@/components/jalali-date-field';
import { usePermission } from '@/hooks/use-permission';
import {
  SMS_LABELS,
  SMS_VARIABLES,
  SMS_VARIABLE_LABELS,
  describeSmsVariables,
  smsName,
  renderSms,
  smsParts,
} from '@/lib/customer-club';
import { getTehranDayKey } from '@/lib/analytics-periods';
import { api, apiClient, type ApiClientOutputs, type ApiClientInputs } from '@/server/api/client';

type Overview = ApiClientOutputs['customerClub']['overview'];
type Member = ApiClientOutputs['customerClub']['members']['data'][number];
type Filter = ApiClientInputs['customerClub']['members'];
type Settings = Overview['settings'];
type Perform = (work: () => Promise<unknown>, message?: string) => Promise<boolean>;
const number = (value: number) => value.toLocaleString('fa-IR');
const money = (rials: number) => `${number(rials / 10)} تومان`;
const consentLabel = (value: string) =>
  value === 'unknown' ? 'رضایت ثبت نشده' : (SMS_LABELS[value] ?? value);
const when = (at?: number | null) =>
  at ? new Date(at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' }) : '—';
const defaultFilter: Filter = {
  segment: 'all',
  search: '',
  tag: '',
  category: '',
  ids: [],
  page: 1,
};
const segments = [
  ['all', 'همه مخاطبان'],
  ['recent', 'خریداران ۳۰ روز اخیر'],
  ['inactive', 'بیش از ۹۰ روز بدون خرید'],
  ['birthday', 'تولد این ماه'],
  ['birthdayToday', 'تولد امروز'],
  ['category', 'خریداران دسته محصول'],
  ['tag', 'برچسب'],
  ['selected', 'مشتریان انتخاب‌شده'],
];

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: (id: string) => ReactNode;
  hint?: string;
}) {
  const id = useId();
  const control = children(id);
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
      </label>
      {hint && isValidElement<{ 'aria-describedby'?: string }>(control)
        ? cloneElement(control, {
            'aria-describedby': `${control.props['aria-describedby'] ?? ''} ${id}-help`.trim(),
          })
        : control}
      {hint && (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
function Choice({
  id,
  value,
  onChange,
  options,
  'aria-describedby': describedBy,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: string[][];
  'aria-describedby'?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (v !== null) onChange(v);
      }}
    >
      <SelectTrigger id={id} size="sm" aria-describedby={describedBy} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {options.map(([v, label]) => (
          <SelectItem key={v} value={v}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}
function FilterFields({ value, onChange }: { value: Filter; onChange: (v: Filter) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="جستجوی نام یا شماره">
        {(id) => (
          <Input
            id={id}
            type="search"
            value={value.search}
            onChange={(e) => onChange({ ...value, search: e.target.value, page: 1 })}
          />
        )}
      </Field>
      <Field label="گروه مشتریان">
        {(id) => (
          <Choice
            id={id}
            value={value.segment ?? 'all'}
            options={segments}
            onChange={(segment) =>
              onChange({ ...value, segment: segment as Filter['segment'], page: 1 })
            }
          />
        )}
      </Field>
      {value.segment === 'tag' && (
        <Field label="برچسب">
          {(id) => (
            <Input
              id={id}
              value={value.tag}
              onChange={(e) => onChange({ ...value, tag: e.target.value, page: 1 })}
            />
          )}
        </Field>
      )}
      {value.segment === 'category' && (
        <Field label="دسته محصول">
          {(id) => (
            <Choice
              id={id}
              value={value.category || 'accessory'}
              options={[
                ['accessory', 'لوازم جانبی'],
                ['new', 'نو'],
                ['secondHand', 'دست دوم'],
                ['other', 'متفرقه'],
              ]}
              onChange={(category) => onChange({ ...value, category, page: 1 })}
            />
          )}
        </Field>
      )}
    </div>
  );
}
function MemberEditor({
  member,
  perform,
  close,
}: {
  member: Member;
  perform: Perform;
  close: () => void;
}) {
  const [consent, setConsent] = useState(member.consent);
  const [source, setSource] = useState('');
  const [tags, setTags] = useState(member.tags.join('، '));
  const [service, setService] = useState(member.serviceEnabled);
  const [explicit, setExplicit] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const modalError = useRef<HTMLParagraphElement>(null);
  const history = useQuery(
    apiClient.customerClub.member.queryOptions({ input: { id: member.id } }),
  );
  const admin = usePermission('api:customer-club:admin');
  return (
    <div className="space-y-4">
      {saveError && (
        <p role="alert" tabIndex={-1} ref={modalError} className="text-destructive">
          ذخیره انجام نشد. شماره معتبر، منبع رضایت و اتصال میزبان را بررسی کنید.
        </p>
      )}
      <p>
        <bdi dir="ltr">{member.phone || 'شماره ثبت نشده'}</bdi> ·{' '}
        {member.normalizedPhone ? 'شماره معتبر' : 'شماره نامعتبر'}
      </p>
      <Field label="وضعیت رضایت تبلیغاتی">
        {(id) => (
          <Choice
            id={id}
            value={consent}
            onChange={(v) => {
              setConsent(v);
              setExplicit(false);
            }}
            options={[
              ['unknown', 'ثبت نشده'],
              ['opted_in', 'رضایت ثبت‌شده'],
              ['opted_out', 'لغو دریافت'],
            ]}
          />
        )}
      </Field>
      <Field
        label="منبع / توضیح تغییر"
        hint="مثلاً درخواست حضوری مشتری در فروشگاه؛ رضایت را از طرف مشتری فرض نکنید."
      >
        {(id) => <Input id={id} value={source} onChange={(e) => setSource(e.target.value)} />}
      </Field>
      {consent === 'opted_in' && (
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={explicit}
            onChange={(e) => setExplicit(e.target.checked)}
            className="mt-0.5 size-4"
          />
          رضایت واقعی مشتری برای پیام‌های تبلیغاتی این شماره را دریافت کرده‌ام.
        </label>
      )}
      <Field label="برچسب‌ها" hint="با ویرگول جدا کنید؛ مانند لوازم جانبی، مشتری وفادار">
        {(id) => <Input id={id} value={tags} onChange={(e) => setTags(e.target.value)} />}
      </Field>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="size-4"
          checked={service}
          onChange={(e) => setService(e.target.checked)}
        />
        دریافت پیام خدماتی
      </label>
      <p className="text-xs text-muted-foreground">
        ثبت رضایت جدید، لغو دریافت شماره را خودکار رفع نمی‌کند.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!source.trim() || (consent === 'opted_in' && !explicit)}
          onClick={async () => {
            if (
              await perform(
                () =>
                  api.customerClub.preferences({
                    customerId: member.id,
                    consent: consent as 'unknown' | 'opted_in' | 'opted_out',
                    source,
                    tags: tags
                      .split(/[,،]/)
                      .map((t) => t.trim())
                      .filter(Boolean),
                    serviceEnabled: service,
                  }),
                'ترجیحات ذخیره شد',
              )
            )
              close();
            else {
              setSaveError(true);
              requestAnimationFrame(() => modalError.current?.focus());
            }
          }}
        >
          ذخیره ترجیحات
        </Button>
        {admin && member.normalizedPhone && (
          <Button
            variant="outline"
            size="sm"
            disabled={!explicit || !source.trim()}
            onClick={() =>
              void perform(
                () => api.customerClub.removeLocalBlock({ phone: member.normalizedPhone!, source }),
                'لغو محلی با رضایت مجدد رفع شد؛ وضعیت کاوه‌نگار جداگانه بررسی می‌شود',
              )
            }
          >
            رفع لغو محلی با رضایت مجدد
          </Button>
        )}
      </div>
      <h3 className="font-medium">تاریخچه پیام و رضایت</h3>
      {history.isPending && <p role="status">در حال دریافت…</p>}
      {history.isError && <p role="alert">تاریخچه دریافت نشد.</p>}
      <ul className="max-h-56 space-y-2 overflow-y-auto">
        {history.data?.messages.map((m) => (
          <li key={m.id} className="border-b pb-2">
            <p>
              {when(m.updatedAt)} · {SMS_LABELS[m.status] ?? m.status}
            </p>
            <p className="whitespace-pre-wrap text-muted-foreground">{m.text}</p>
            {m.reason && <p>{m.reason}</p>}
          </li>
        ))}
      </ul>
      <ul className="space-y-1 text-muted-foreground">
        {history.data?.consent.map((c) => (
          <li key={c.id}>
            {when(c.at)} · {consentLabel(c.consent)} · {c.source}
          </li>
        ))}
      </ul>
    </div>
  );
}
function Members({
  perform,
  onAudience,
  customerId,
}: {
  perform: Perform;
  onAudience: (f: Filter) => void;
  customerId?: string | null;
}) {
  const [filter, setFilter] = useState<Filter>(
    customerId
      ? { ...defaultFilter, segment: 'selected', ids: [Number(customerId)] }
      : defaultFilter,
  );
  const [selected, setSelected] = useState<number[]>([]);
  const [editing, setEditing] = useState<Member | null>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);
  const [segmentName, setSegmentName] = useState('');
  const rows = useQuery(apiClient.customerClub.members.queryOptions({ input: filter }));
  return (
    <Panel title="اعضا و گروه‌ها">
      <FilterFields
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setSelected([]);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!selected.length}
          onClick={() => onAudience({ ...defaultFilter, segment: 'selected', ids: selected })}
        >
          کمپین برای {number(selected.length)} انتخاب‌شده
        </Button>
        <Button size="sm" variant="outline" onClick={() => onAudience(filter)}>
          کمپین برای همه نتایج ({number(rows.data?.total ?? 0)})
        </Button>
        <Input
          aria-label="نام گروه ذخیره‌شده"
          placeholder="نام گروه"
          className="w-40"
          value={segmentName}
          onChange={(e) => setSegmentName(e.target.value)}
        />
        <Button
          size="sm"
          variant="ghost"
          disabled={!segmentName.trim()}
          onClick={() =>
            void perform(
              () => api.customerClub.saveSegment({ name: segmentName, filter }),
              'گروه ذخیره شد',
            )
          }
        >
          ذخیره گروه
        </Button>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {number(rows.data?.total ?? 0)} مخاطب · {number(selected.length)} ردیف انتخاب‌شده؛ انتخاب در
        صفحه‌های بعد حفظ می‌شود.
      </p>
      {rows.isPending ? (
        <p role="status">در حال دریافت مخاطبان…</p>
      ) : rows.isError ? (
        <p role="alert">
          مخاطبان دریافت نشدند.{' '}
          <Button size="sm" onClick={() => void rows.refetch()}>
            تلاش دوباره
          </Button>
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">انتخاب</TableHead>
              <TableHead scope="col">مشتری</TableHead>
              <TableHead scope="col">شماره تماس</TableHead>
              <TableHead scope="col">رضایت تبلیغاتی</TableHead>
              <TableHead scope="col">برچسب‌ها</TableHead>
              <TableHead scope="col">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.data?.data.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <input
                    className="size-4"
                    type="checkbox"
                    aria-label={`انتخاب ${c.firstName} ${c.lastName}`}
                    checked={selected.includes(c.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, c.id]
                          : selected.filter((id) => id !== c.id),
                      )
                    }
                  />
                </TableCell>
                <TableCell>
                  <Link className="underline" to={`/dashboard/customers/${c.id}`}>
                    {c.firstName} {c.lastName}
                  </Link>
                </TableCell>
                <TableCell>
                  <bdi dir="ltr">{c.phone || '—'}</bdi>
                  {!c.normalizedPhone && (
                    <span className="block text-destructive">شماره نامعتبر</span>
                  )}
                </TableCell>
                <TableCell>{consentLabel(c.consent)}</TableCell>
                <TableCell>{c.tags.join('، ') || '—'}</TableCell>
                <TableCell>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={(event) => {
                      returnFocus.current = event.currentTarget;
                      setEditing(c);
                    }}
                  >
                    ترجیحات و تاریخچه
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={(filter.page ?? 1) <= 1}
          onClick={() => setFilter({ ...filter, page: (filter.page ?? 1) - 1 })}
        >
          صفحه قبل
        </Button>
        <span>صفحه {number(filter.page ?? 1)}</span>
        <Button
          size="sm"
          variant="outline"
          disabled={(filter.page ?? 1) * 25 >= (rows.data?.total ?? 0)}
          onClick={() => setFilter({ ...filter, page: (filter.page ?? 1) + 1 })}
        >
          صفحه بعد
        </Button>
      </div>
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent
          finalFocus={returnFocus}
          className="sm:max-w-xl max-h-[85vh] overflow-y-auto"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle>
              ترجیحات {editing?.firstName} {editing?.lastName}
            </DialogTitle>
            <DialogDescription>
              رضایت مربوط به همین شماره است؛ تغییر شماره نیاز به رضایت جدید دارد.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <MemberEditor
              key={editing.id}
              member={editing}
              perform={perform}
              close={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

type Draft = {
  name: string;
  templateId: number;
  body: string;
  audience: Filter;
  code: string;
  expiry: number | null;
  scheduled: number | null;
  time: string;
  budget: string;
  invoiceId: string;
  resend: boolean;
};
function loadDraft(): Draft {
  const empty: Draft = {
    name: '',
    templateId: 0,
    body: '',
    audience: defaultFilter,
    code: '',
    expiry: null,
    scheduled: null,
    time: '10:00',
    budget: '',
    invoiceId: '',
    resend: false,
  };
  try {
    const saved = JSON.parse(localStorage.getItem('club-campaign-draft-v1') ?? 'null');
    return saved &&
      typeof saved.name === 'string' &&
      typeof saved.body === 'string' &&
      saved.audience
      ? { ...empty, ...saved }
      : empty;
  } catch {
    return empty;
  }
}
function CampaignComposer({
  data,
  perform,
  initialAudience,
  onReview,
  orderId,
  onSettings,
}: {
  data: Overview;
  perform: Perform;
  initialAudience: Filter | null;
  onReview: (id: number) => void;
  orderId: string | null;
  onSettings: () => void;
}) {
  const [draft, setDraft] = useState(() => ({
    ...loadDraft(),
    ...(initialAudience ? { audience: initialAudience } : {}),
    ...(orderId ? { invoiceId: orderId } : {}),
  }));
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const template = data.templates.find((t) => t.id === draft.templateId);
  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  useEffect(() => {
    try {
      localStorage.setItem('club-campaign-draft-v1', JSON.stringify(draft));
    } catch {
      /* Editing remains available when persistent browser storage is unavailable. */
    }
  }, [draft]);
  const order = useQuery({
    ...apiClient.customerClub.order.queryOptions({ input: { id: Number(draft.invoiceId) || 1 } }),
    enabled: !!draft.invoiceId && Number(draft.invoiceId) > 0,
  });
  const audience = useQuery(apiClient.customerClub.members.queryOptions({ input: draft.audience }));
  const changeStep = (value: number) => {
    setStep(value);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const insert = (variable: string) => {
    const el = textarea.current;
    const start = el?.selectionStart ?? draft.body.length;
    const end = el?.selectionEnd ?? start;
    const token = `{${variable}}`;
    update({ body: draft.body.slice(0, start) + token + draft.body.slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };
  const examples = [
    { label: 'نام کوتاه', firstName: 'رضا', lastName: 'احمدی' },
    { label: 'نام بلند', firstName: 'سید محمدحسین', lastName: 'موسوی' },
    { label: 'بدون نام ثبت‌شده', firstName: 'بدون نام', lastName: '' },
  ];
  const previews = examples.map((customer) => {
    const rendered = renderSms(draft.body, {
      ...smsName(customer),
      shop_name: data.settings.shopName,
      shop_phone: data.settings.shopPhone,
      pickup_hours: data.settings.pickupHours,
      order_number: draft.invoiceId,
      discount_code: draft.code,
      expiry_date: draft.expiry ? new Date(draft.expiry).toLocaleDateString('fa-IR') : '',
    });
    return {
      label: customer.label,
      ...rendered,
      text:
        rendered.text +
        (template?.kind === 'promotion' ? `\n${data.settings.unsubscribeText}` : ''),
    };
  });
  const missingVariables = [...new Set(previews.flatMap((preview) => preview.missing))];
  const missingSettings = missingVariables.some((key) =>
    ['shop_name', 'shop_phone', 'pickup_hours'].includes(key),
  );
  const canConfigure = usePermission('api:customer-club:admin');
  return (
    <Panel title="کمپین جدید / پیام خدماتی">
      <nav aria-label="مراحل ساخت پیام" className="flex flex-wrap gap-2">
        {['مخاطبان', 'متن پیام', 'زمان و بودجه'].map((label, i) => (
          <Button
            key={label}
            size="sm"
            variant={step === i ? 'secondary' : 'ghost'}
            aria-current={step === i ? 'step' : undefined}
            onClick={() => changeStep(i)}
          >
            {number(i + 1)}. {label}
          </Button>
        ))}
      </nav>
      <h3 ref={heading} tabIndex={-1} className="text-sm font-medium outline-none">
        {['انتخاب مخاطبان', 'نوشتن و شخصی‌سازی', 'زمان‌بندی و آماده‌سازی پیش‌نمایش'][step]}
      </h3>
      {step === 0 && (
        <div className="space-y-4">
          <Field label="گروه ذخیره‌شده">
            {(id) => (
              <Choice
                id={id}
                value="none"
                options={[
                  ['none', 'انتخاب گروه'],
                  ...data.segments.map((s) => [String(s.id), s.name]),
                ]}
                onChange={(v) => {
                  const segment = data.segments.find((s) => String(s.id) === v);
                  if (segment) update({ audience: JSON.parse(segment.filter) });
                }}
              />
            )}
          </Field>
          <FilterFields value={draft.audience} onChange={(v) => update({ audience: v })} />
          {draft.audience.segment === 'selected' && (
            <p>
              {number(draft.audience.ids?.length ?? 0)} مشتری به‌صورت مشخص انتخاب شده‌اند. انتخاب را
              از بخش اعضا تغییر دهید.
            </p>
          )}
          <p role="status">
            {number(audience.data?.total ?? 0)} مخاطب؛ در مرحله مرور، رضایت و محدودیت‌ها بررسی
            می‌شوند.
          </p>
          <Field
            label="شماره فاکتور برای پیام آماده دریافت"
            hint="آمادگی مستقل از تسویه است. بستن مرور پیام، وضعیت آماده را تغییر نمی‌دهد."
          >
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                value={draft.invoiceId}
                onChange={(e) => update({ invoiceId: e.target.value })}
              />
            )}
          </Field>
          {order.data?.invoice && (
            <div className="space-y-2 rounded-md border p-3">
              <p>
                سفارش #{order.data.invoice.id} · {order.data.customer?.firstName}{' '}
                {order.data.customer?.lastName} ·{' '}
                {SMS_LABELS[order.data.fulfillment?.status ?? 'pending']}
              </p>
              <div className="flex flex-wrap gap-2">
                {(['ready', 'pending', 'collected'] as const).map((status) => (
                  <Button
                    key={status}
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      if (
                        await perform(
                          () => api.customerClub.setReady({ id: Number(draft.invoiceId), status }),
                          status === 'ready'
                            ? 'سفارش آماده شد؛ هنوز پیامکی ارسال نشده است'
                            : 'وضعیت سفارش ذخیره شد',
                        )
                      ) {
                        await order.refetch();
                        if (status === 'ready' && order.data?.invoice?.customerId) {
                          const t = data.templates.find(
                            (candidate) => candidate.key === 'order_ready',
                          );
                          update({
                            audience: {
                              ...defaultFilter,
                              segment: 'selected',
                              ids: [order.data.invoice.customerId],
                            },
                            ...(t
                              ? {
                                  templateId: t.id,
                                  body: t.body,
                                  name: `آماده دریافت #${draft.invoiceId}`,
                                }
                              : {}),
                          });
                          changeStep(1);
                        }
                      }
                    }}
                  >
                    {status === 'ready'
                      ? 'آماده و مرور پیام'
                      : status === 'pending'
                        ? 'بازگشت به انتظار'
                        : 'ثبت تحویل'}
                  </Button>
                ))}
              </div>
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={draft.resend}
                  onChange={(e) => update({ resend: e.target.checked })}
                />
                ارسال مجدد عمدی پیام آماده دریافت
              </label>
            </div>
          )}
        </div>
      )}
      {step === 1 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <Field label="نام کمپین">
              {(id) => (
                <Input
                  id={id}
                  value={draft.name}
                  onChange={(e) => update({ name: e.target.value })}
                />
              )}
            </Field>
            <Field label="الگوی پیام">
              {(id) => (
                <Choice
                  id={id}
                  value={String(draft.templateId || 'none')}
                  options={[
                    ['none', 'انتخاب الگو'],
                    ...data.templates.map((t) => [
                      String(t.id),
                      `${t.name} · ${t.kind === 'service' ? 'خدماتی' : 'تبلیغاتی'}`,
                    ]),
                  ]}
                  onChange={(v) => {
                    const t = data.templates.find((candidate) => String(candidate.id) === v);
                    if (t) update({ templateId: t.id, body: t.body });
                  }}
                />
              )}
            </Field>
            <Field
              label="متن پیام"
              hint={
                template?.kind === 'service'
                  ? 'متن خدماتی از الگوی تأییدشده استفاده می‌کند.'
                  : 'نام فروشگاه و راهنمای لغو دریافت در پیام نهایی بررسی می‌شوند.'
              }
            >
              {(id) => (
                <Textarea
                  ref={textarea}
                  id={id}
                  className="min-h-36"
                  value={draft.body}
                  readOnly={template?.kind === 'service'}
                  onChange={(e) => update({ body: e.target.value })}
                />
              )}
            </Field>
            {template?.kind !== 'service' && (
              <Field label="درج متغیر در محل نشانگر">
                {(id) => (
                  <Choice
                    id={id}
                    value="none"
                    options={[
                      ['none', 'درج متغیر'],
                      ...SMS_VARIABLES.map((v) => [v, `${SMS_VARIABLE_LABELS[v]} — {${v}}`]),
                    ]}
                    onChange={insert}
                  />
                )}
              </Field>
            )}
            <Field label="کد تخفیف">
              {(id) => (
                <Input
                  id={id}
                  dir="ltr"
                  value={draft.code}
                  onChange={(e) => update({ code: e.target.value })}
                />
              )}
            </Field>
          </div>
          <div className="space-y-3">
            <h4 className="font-medium">نمونه متن شخصی‌سازی‌شده</h4>
            <p className="text-xs text-muted-foreground">
              برای مشتری بدون نام، «مشتری» جایگزین نام می‌شود. از متغیر خطاب محترمانه برای «مشتری
              گرامی» استفاده کنید.
            </p>
            {!!missingVariables.length && (
              <div
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="space-y-2 rounded-md border border-destructive/30 p-3 text-xs"
              >
                <p>
                  برای تکمیل پیام، این موارد را وارد کنید: {describeSmsVariables(missingVariables)}.
                </p>
                {missingSettings && (
                  <p>
                    اطلاعات فروشگاه در تنظیمات باشگاه ثبت می‌شود.{' '}
                    {canConfigure ? (
                      <Button type="button" size="sm" variant="link" onClick={onSettings}>
                        تکمیل تنظیمات فروشگاه
                      </Button>
                    ) : (
                      'برای تکمیل اطلاعات با مدیر فروشگاه تماس بگیرید.'
                    )}
                  </p>
                )}
                <p className="text-muted-foreground">
                  متغیرهای داخل آکولاد هنوز مقدار ندارند؛ تا تکمیل آن‌ها پیام قابل ارسال نیست.
                </p>
              </div>
            )}
            {previews.map((preview) => (
              <div key={preview.label} className="space-y-2 rounded-md border bg-muted/20 p-3">
                <p className="text-xs font-medium text-muted-foreground">{preview.label}</p>
                <p className="whitespace-pre-wrap">
                  {preview.text || 'ابتدا الگو را انتخاب کنید.'}
                </p>
                {preview.missing.length ? (
                  <p className="text-xs text-muted-foreground">
                    پیش‌نمایش ناقص؛ تعداد بخش‌ها پس از تکمیل اطلاعات محاسبه می‌شود.
                  </p>
                ) : (
                  preview.text && (
                    <p className="text-xs text-muted-foreground">
                      {number(preview.text.length)} واحد متن · حدود {number(smsParts(preview.text))}{' '}
                      بخش
                    </p>
                  )
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="زمان ارسال">
            {(id) => (
              <Choice
                id={id}
                value={draft.scheduled ? 'later' : 'now'}
                options={[
                  ['now', 'اکنون در ساعات مجاز'],
                  ['later', 'زمان‌بندی'],
                ]}
                onChange={(v) => update({ scheduled: v === 'later' ? Date.now() : null })}
              />
            )}
          </Field>
          {draft.scheduled && (
            <>
              <Field label="تاریخ ارسال (شمسی)">
                {(id) => (
                  <JalaliDateField
                    id={id}
                    value={new Date(draft.scheduled!)}
                    onChange={(d) => update({ scheduled: d.getTime() })}
                  />
                )}
              </Field>
              <Field label="ساعت تهران">
                {(id) => (
                  <Input
                    id={id}
                    type="time"
                    value={draft.time}
                    onChange={(e) => update({ time: e.target.value })}
                  />
                )}
              </Field>
            </>
          )}
          <Field label="پایان اعتبار پیشنهاد (اختیاری)">
            {(id) => (
              <JalaliDateField
                id={id}
                value={draft.expiry ? new Date(draft.expiry) : undefined}
                onChange={(d) =>
                  update({ expiry: new Date(`${getTehranDayKey(d)}T23:59:59+03:30`).getTime() })
                }
              />
            )}
          </Field>
          <Field
            label="سقف هزینه این ارسال (تومان)"
            hint={`حداکثر مجاز: ${money(data.settings.campaignCapRials)}`}
          >
            {(id) => (
              <Input
                id={id}
                type="number"
                min="1"
                value={draft.budget}
                onChange={(e) => update({ budget: e.target.value })}
              />
            )}
          </Field>
          <p className="sm:col-span-2 text-xs text-muted-foreground">
            ارسال بین ساعت {number(data.settings.startHour)} تا {number(data.settings.endHour)}{' '}
            تهران است. میزبان باید روشن و آنلاین باشد. تأخیر تبلیغاتی بیش از دو ساعت نیاز به مرور
            مجدد دارد.
          </p>
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="outline" disabled={!step} onClick={() => changeStep(step - 1)}>
          مرحله قبل
        </Button>
        {step < 2 ? (
          <Button size="sm" onClick={() => changeStep(step + 1)}>
            مرحله بعد
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={async () => {
              await perform(async () => {
                const result = await api.customerClub.prepare({
                  name: draft.name,
                  templateId: draft.templateId,
                  body: draft.body,
                  audience: draft.audience,
                  variables: {
                    discount_code: draft.code,
                    expiry_date: draft.expiry
                      ? new Date(draft.expiry).toLocaleDateString('fa-IR')
                      : '',
                  },
                  scheduledAt: draft.scheduled
                    ? new Date(
                        `${getTehranDayKey(new Date(draft.scheduled))}T${draft.time}:00+03:30`,
                      ).getTime()
                    : Date.now(),
                  expiresAt: draft.expiry,
                  budgetRials: Number(draft.budget) * 10,
                  invoiceId:
                    template?.key === 'order_ready'
                      ? Number(draft.invoiceId) || undefined
                      : undefined,
                  intentionalResend: draft.resend,
                });
                onReview(result.id);
              });
            }}
          >
            ساخت پیش‌نمایش نهایی؛ بدون ارسال
          </Button>
        )}
      </div>
    </Panel>
  );
}
function CampaignReport({ id, perform }: { id: number; perform: Perform }) {
  const query = useQuery({
    ...apiClient.customerClub.detail.queryOptions({ input: { id } }),
    refetchInterval: 15000,
  });
  const [invoice, setInvoice] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const attempts = useQuery({
    ...apiClient.customerClub.attempts.queryOptions({ input: { id: attemptId ?? 1 } }),
    enabled: !!attemptId,
  });
  const admin = usePermission('api:customer-club:admin');
  if (query.isPending) return <p role="status">در حال دریافت گزارش…</p>;
  if (query.isError || !query.data?.campaign) return <p role="alert">گزارش دریافت نشد.</p>;
  const { campaign: c, messages, redemptions } = query.data;
  const counts = messages.reduce<Record<string, number>>((out, m) => {
    out[m.status] = (out[m.status] ?? 0) + 1;
    return out;
  }, {});
  const canSend = c.kind === 'service' || admin;
  const spent = messages.reduce((sum, m) => sum + (m.costRials ?? 0), 0);
  return (
    <Panel title={`${c.name} · ${SMS_LABELS[c.status] ?? c.status}`}>
      <dl className="grid gap-3 sm:grid-cols-4">
        <div>
          <dt>گیرندگان</dt>
          <dd>{number(messages.length)}</dd>
        </div>
        <div>
          <dt>برآورد</dt>
          <dd>{money(c.estimatedRials)}</dd>
        </div>
        <div>
          <dt>هزینه گزارش‌شده</dt>
          <dd>{money(spent)}</dd>
        </div>
        <div>
          <dt>زمان تهران</dt>
          <dd>{when(c.scheduledAt)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        سقف بودجه: {money(c.budgetRials)} · تعداد بخش‌ها:{' '}
        {number(messages.reduce((s, m) => s + m.parts, 0))} · ثبت استفاده از پیشنهاد:{' '}
        {number(redemptions.length)}
      </p>
      <div className="flex flex-wrap gap-3">
        {Object.entries(counts).map(([state, count]) => (
          <span key={state}>
            {SMS_LABELS[state] ?? state}: {number(count)}
          </span>
        ))}
      </div>
      <div className="text-xs text-muted-foreground">
        حذف‌شده از مخاطبان:{' '}
        {Object.entries(JSON.parse(c.exclusions) as Record<string, number>)
          .map(([reason, count]) => `${reason}: ${number(count)}`)
          .join(' · ') || 'هیچ‌کدام'}
      </div>
      {canSend && ['draft', 'paused'].includes(c.status) && (
        <div className="space-y-3 rounded-md border p-3">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 size-4"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            متن‌ها، {number(messages.length)} گیرنده و برآورد {money(c.estimatedRials)} را مرور کردم.
            زمان ارسال: {when(c.scheduledAt)}.
          </label>
          <Button
            size="sm"
            disabled={!acknowledged}
            onClick={() =>
              void perform(
                () => api.customerClub.confirm({ id }),
                'ارسال تأیید شد؛ میزبان در ساعت مجاز صف را پردازش می‌کند',
              )
            }
          >
            <Send className="size-3.5" />
            {c.status === 'paused' ? 'تأیید ادامه ارسال' : 'تأیید ارسال / زمان‌بندی'}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {canSend && ['draft', 'paused'].includes(c.status) && (
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              if (
                await perform(
                  () => api.customerClub.refreshReview({ id }),
                  'مرور به‌روز شد؛ متن‌ها و هزینه را دوباره تأیید کنید',
                )
              )
                setAcknowledged(false);
            }}
          >
            مرور مجدد با تنظیمات جدید
          </Button>
        )}
        {canSend && ['scheduled', 'queued', 'paused'].includes(c.status) && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void perform(
                () => api.customerClub.control({ id, action: 'pause' }),
                'ارسال‌های باقی‌مانده متوقف شدند',
              )
            }
          >
            توقف
          </Button>
        )}
        {canSend && ['draft', 'scheduled', 'queued', 'paused'].includes(c.status) && (
          <Button
            size="sm"
            variant="destructive"
            onClick={() =>
              void perform(
                () => api.customerClub.control({ id, action: 'cancel' }),
                'ارسال‌های باقی‌مانده لغو شدند',
              )
            }
          >
            لغو ارسال‌های باقی‌مانده
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        پیام‌های پذیرفته‌شده ممکن است همچنان تحویل شوند. تحویل پیام به معنی خوانده‌شدن یا خرید نیست.
        نتایج نامشخص خودکار دوباره ارسال نمی‌شوند.
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">مشتری / شماره</TableHead>
            <TableHead scope="col">متن نهایی</TableHead>
            <TableHead scope="col">وضعیت</TableHead>
            <TableHead scope="col">هزینه</TableHead>
            <TableHead scope="col">جزئیات</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {messages.map((m) => (
            <TableRow key={m.id}>
              <TableCell>
                {m.name}
                <bdi dir="ltr" className="block">
                  {m.phone}
                </bdi>
              </TableCell>
              <TableCell className="min-w-56 max-w-xl whitespace-pre-wrap">{m.text}</TableCell>
              <TableCell>
                {SMS_LABELS[m.status] ?? m.status}
                {m.reason && <p className="text-xs text-muted-foreground">{m.reason}</p>}
              </TableCell>
              <TableCell>{m.costRials === null ? 'هنوز گزارش نشده' : money(m.costRials)}</TableCell>
              <TableCell>
                <Button size="sm" variant="ghost" onClick={() => setAttemptId(m.id)}>
                  تلاش‌ها
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {attemptId && (
        <div role="status" className="rounded-md border p-3">
          تلاش‌های پیام #{attemptId}:{' '}
          {attempts.data
            ?.map((a) => `${when(a.at)} · ${SMS_LABELS[a.result] ?? a.result}`)
            .join(' / ') || 'هنوز تلاشی ثبت نشده است'}
        </div>
      )}
      {c.kind === 'promotion' && (
        <div className="flex flex-wrap items-end gap-2">
          <Field
            label="فاکتور استفاده از پیشنهاد"
            hint="صرفاً ثبت ارتباط؛ تخفیف فاکتور را تغییر نمی‌دهد."
          >
            {(fieldId) => (
              <Input
                id={fieldId}
                inputMode="numeric"
                value={invoice}
                onChange={(e) => setInvoice(e.target.value)}
              />
            )}
          </Field>
          <Button
            size="sm"
            variant="outline"
            disabled={!Number(invoice)}
            onClick={() =>
              void perform(
                () => api.customerClub.redemption({ campaignId: id, invoiceId: Number(invoice) }),
                'استفاده از پیشنهاد ثبت شد',
              )
            }
          >
            ثبت استفاده
          </Button>
        </div>
      )}
    </Panel>
  );
}
function TemplateEditor({
  template,
  perform,
}: {
  template: Overview['templates'][number];
  perform: Perform;
}) {
  const [name, setName] = useState(template.name);
  const [body, setBody] = useState(template.body);
  const admin = usePermission('api:customer-club:admin');
  return (
    <Panel
      title={`${template.name} · نسخه ${number(template.version)} · ${template.kind === 'service' ? 'خدماتی' : 'تبلیغاتی'}`}
    >
      <Field label="نام الگو">
        {(id) => (
          <Input id={id} value={name} readOnly={!admin} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label="متن الگو">
        {(id) => (
          <Textarea
            id={id}
            value={body}
            className="min-h-28"
            readOnly={!admin}
            onChange={(e) => setBody(e.target.value)}
          />
        )}
      </Field>
      {admin && (
        <Button
          size="sm"
          variant="outline"
          disabled={body === template.body && name === template.name}
          onClick={() =>
            void perform(
              () => api.customerClub.saveTemplate({ id: template.id, name, body }),
              'نسخه جدید الگو ذخیره شد',
            )
          }
        >
          ذخیره نسخه جدید
        </Button>
      )}
    </Panel>
  );
}
function SettingsPanel({
  settings,
  hasKey,
  perform,
}: {
  settings: Settings;
  hasKey: boolean;
  perform: Perform;
}) {
  const [value, setValue] = useState(settings);
  const [key, setKey] = useState('');
  const [phone, setPhone] = useState('');
  const change = <K extends keyof Settings>(field: K, next: Settings[K]) =>
    setValue((current) => ({ ...current, [field]: next }));
  return (
    <div className="space-y-4">
      <Panel title="اتصال امن کاوه‌نگار">
        <p className="text-xs text-muted-foreground">
          ۱. حساب و خط ارسال را در کاوه‌نگار تهیه کنید. ۲. کلید را ذخیره و اتصال را بررسی کنید. ۳.
          تنظیمات را ذخیره و پیام تست را ارسال کنید. ۴. لغو دریافت و مجوز مسیر خدماتی را روی خط
          بررسی کنید، سپس ارسال را فعال کنید.
        </p>
        <a
          className="inline-block underline"
          href="https://console.kavenegar.com"
          target="_blank"
          rel="noreferrer"
        >
          پنل کاوه‌نگار
        </a>
        <p>کلید: {hasKey ? 'به‌صورت رمزگذاری‌شده روی میزبان ذخیره شده' : 'ثبت نشده'}</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="API Key" hint="کلید نمایش داده نمی‌شود و در پشتیبان دیتابیس نیست.">
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete="new-password"
                dir="ltr"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            )}
          </Field>
          <Button
            size="sm"
            disabled={!key}
            onClick={async () => {
              if (
                await perform(
                  () => api.customerClub.setKey({ key }),
                  'کلید ذخیره شد؛ ارسال تا فعال‌سازی مجدد خاموش است',
                )
              )
                setKey('');
            }}
          >
            ذخیره کلید
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!hasKey}
            onClick={() =>
              void perform(async () => {
                const r = await api.customerClub.checkConnection();
                return r;
              }, 'اتصال برقرار است؛ موجودی در نمای کلی نمایش داده می‌شود')
            }
          >
            بررسی اتصال و موجودی
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="شماره موبایل تست">
            {(id) => (
              <Input
                id={id}
                dir="ltr"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            )}
          </Field>
          <Button
            size="sm"
            variant="outline"
            disabled={!hasKey || !phone}
            onClick={() =>
              void perform(async () => {
                const r = await api.customerClub.testMessage({ phone });
                if (!r.accepted) throw new Error('پیام تست پذیرفته نشد');
              }, 'پیام آزمایشی به اپراتور ارسال شد؛ دریافت روی گوشی را بررسی کنید')
            }
          >
            ارسال پیام آزمایشی (دارای هزینه)
          </Button>
        </div>
      </Panel>
      <Panel title="تنظیمات ارسال و بودجه">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(['sender', 'shopName', 'shopPhone', 'pickupHours', 'unsubscribeText'] as const).map(
            (field) => (
              <Field
                key={field}
                label={
                  {
                    sender: 'شماره خط ارسال',
                    shopName: 'نام فروشگاه',
                    shopPhone: 'تلفن فروشگاه',
                    pickupHours: 'ساعات مراجعه',
                    unsubscribeText: 'راهنمای لغو دریافت تأییدشده خط',
                  }[field]
                }
              >
                {(id) => (
                  <Input
                    id={id}
                    value={value[field]}
                    onChange={(e) => change(field, e.target.value)}
                  />
                )}
              </Field>
            ),
          )}
          <Field
            label="تعرفه هر بخش (تومان)"
            hint="از تعرفه همین خط وارد کنید؛ هزینه نهایی از کاوه‌نگار دریافت می‌شود."
          >
            {(id) => (
              <Input
                id={id}
                type="number"
                min="0"
                value={value.partPriceRials / 10}
                onChange={(e) => change('partPriceRials', Math.round(Number(e.target.value) * 10))}
              />
            )}
          </Field>
          <Field label="حداکثر بودجه هر کمپین (تومان)">
            {(id) => (
              <Input
                id={id}
                type="number"
                min="0"
                value={value.campaignCapRials / 10}
                onChange={(e) =>
                  change('campaignCapRials', Math.round(Number(e.target.value) * 10))
                }
              />
            )}
          </Field>
          <Field label="شروع ساعت مجاز تهران">
            {(id) => (
              <Input
                id={id}
                type="number"
                min="0"
                max="23"
                value={value.startHour}
                onChange={(e) => change('startHour', Number(e.target.value))}
              />
            )}
          </Field>
          <Field label="پایان ساعت مجاز تهران">
            {(id) => (
              <Input
                id={id}
                type="number"
                min="1"
                max="24"
                value={value.endHour}
                onChange={(e) => change('endHour', Number(e.target.value))}
              />
            )}
          </Field>
        </div>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={value.optOutVerified}
            onChange={(e) => change('optOutVerified', e.target.checked)}
          />
          روش لغو دریافت و قابلیت دریافت/مسدودسازی این خط را با شماره تست بررسی کرده‌ام.
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={value.serviceRouteVerified}
            onChange={(e) => change('serviceRouteVerified', e.target.checked)}
          />
          کاربرد خدماتی این خط را با کاوه‌نگار بررسی کرده‌ام. پیام تبلیغاتی به مسیر خدماتی منتقل
          نمی‌شود.
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={value.enabled}
            onChange={(e) => change('enabled', e.target.checked)}
          />
          فعال‌سازی ارسال روی میزبان
        </label>
        <Button
          size="sm"
          onClick={() =>
            void perform(
              () => api.customerClub.saveSettings(value),
              'تنظیمات ذخیره شد؛ مرورهای قبلی باید با تنظیمات جدید ساخته شوند',
            )
          }
        >
          ذخیره تنظیمات
        </Button>
      </Panel>
    </div>
  );
}
export default function CustomerClub() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(
    params.get('orderId') ? 'campaigns' : params.get('customerId') ? 'members' : 'overview',
  );
  const [compose, setCompose] = useState(!!params.get('orderId'));
  const [initialAudience, setInitialAudience] = useState<Filter | null>(null);
  const [composeVersion, setComposeVersion] = useState(0);
  const [reportId, setReportId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const admin = usePermission('api:customer-club:admin');
  const cache = useQueryClient();
  const overview = useQuery({
    ...apiClient.customerClub.overview.queryOptions(),
    refetchInterval: 30000,
  });
  const perform: Perform = async (work, message = '') => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      await cache.invalidateQueries({ queryKey: apiClient.customerClub.key() });
      setNotice(message);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'عملیات انجام نشد');
      requestAnimationFrame(() => errorRef.current?.focus());
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const newAudience = (filter: Filter) => {
    setComposeVersion((v) => v + 1);
    setInitialAudience(filter);
    setCompose(true);
    setReportId(null);
    setTab('campaigns');
  };
  const data = overview.data;
  return (
    <div dir="rtl" className="space-y-5 text-sm" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">باشگاه مشتریان</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            پیام‌های شخصی، اطلاع‌رسانی سفارش و پیشنهادهای مرتبط
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setComposeVersion((v) => v + 1);
            setInitialAudience(null);
            setCompose(true);
            setReportId(null);
            setTab('campaigns');
          }}
        >
          <Plus className="size-3.5" />
          پیام / کمپین جدید
        </Button>
      </div>
      <div className="rounded-md border bg-muted/20 px-3 py-2 text-xs">
        <p>ارسال زمان‌بندی‌شده فقط با میزبان روشن و اینترنت فعال انجام می‌شود.</p>
        {data && (
          <p className="mt-1">
            {data.settings.enabled ? 'ارسال فعال' : 'ارسال غیرفعال'} · آخرین بررسی:{' '}
            {when(data.runtime.checkedAt)} · آخرین همگام‌سازی لغو دریافت: {when(data.runtime.syncAt)}
          </p>
        )}
        {data?.runtime.error && <p className="mt-1 text-destructive">{data.runtime.error}</p>}
      </div>
      {error && (
        <div
          role="alert"
          tabIndex={-1}
          ref={errorRef}
          className="rounded-md border border-destructive p-3 text-destructive"
        >
          {error}
        </div>
      )}
      <p role="status" aria-live="polite" aria-atomic="true" className="text-xs">
        {busy ? 'در حال انجام…' : notice}
      </p>
      {overview.isPending ? (
        <p role="status">در حال دریافت باشگاه…</p>
      ) : overview.isError ? (
        <div role="alert">
          اتصال به باشگاه برقرار نشد.{' '}
          <Button size="sm" variant="outline" onClick={() => void overview.refetch()}>
            تلاش دوباره
          </Button>
        </div>
      ) : (
        data && (
          <Tabs value={tab} onValueChange={setTab} dir="rtl">
            <TabsList aria-label="بخش‌های باشگاه مشتریان" className="max-w-full overflow-x-auto">
              <TabsTrigger value="overview">نمای کلی</TabsTrigger>
              <TabsTrigger value="members">اعضا</TabsTrigger>
              <TabsTrigger value="campaigns">کمپین‌ها</TabsTrigger>
              <TabsTrigger value="templates">الگوها</TabsTrigger>
              {admin && <TabsTrigger value="settings">تنظیمات</TabsTrigger>}
            </TabsList>
            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'مخاطبان', value: number(data.members), Icon: Users },
                  { label: 'دارای رضایت', value: number(data.optedIn), Icon: MessageSquare },
                  {
                    label: 'موجودی کاوه‌نگار',
                    value:
                      data.runtime.balanceRials === null
                        ? 'بررسی نشده'
                        : money(data.runtime.balanceRials),
                    Icon: Wallet,
                  },
                  {
                    label: 'کمپین زمان‌بندی‌شده',
                    value: number(data.campaigns.filter((c) => c.status === 'scheduled').length),
                    Icon: CalendarDays,
                  },
                ].map(({ label, value, Icon }) => (
                  <Card key={label}>
                    <CardContent className="space-y-2 pt-4">
                      <p className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Icon aria-hidden className="size-4" />
                        {label}
                      </p>
                      <p className="text-lg font-semibold">{value}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <Panel title="نتایج پیام‌ها">
                <div className="flex flex-wrap gap-4">
                  {data.totals.map((t) => (
                    <span key={t.status}>
                      {SMS_LABELS[t.status] ?? t.status}: {number(t.count)}
                    </span>
                  ))}
                </div>
                <p>
                  هزینه گزارش‌شده: {money(data.totals.reduce((sum, t) => sum + t.cost, 0))} ·
                  شماره‌های لغو / مسدود: {number(data.optOuts)}
                </p>
                <p className="text-xs text-muted-foreground">
                  تحویل پیام، نشان‌دهنده خواندن یا اثرگذاری فروش نیست.
                </p>
              </Panel>
              <Panel title="تولدهای امروز">
                <p className="text-xs text-muted-foreground">
                  ارسال خودکار نیست؛ رضایت و سقف دفعات هنگام مرور بررسی می‌شود.
                </p>
                {data.birthdays.length ? (
                  <>
                    <p>{data.birthdays.map((c) => c.name).join('، ')}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => newAudience({ ...defaultFilter, segment: 'birthdayToday' })}
                    >
                      ساخت پیام تبریک
                    </Button>
                  </>
                ) : (
                  <p>تولدی برای امروز ثبت نشده است.</p>
                )}
              </Panel>
              <Panel title="نیازمند پیگیری">
                <ul className="space-y-2">
                  {!data.hasKey && <li>کلید کاوه‌نگار ثبت نشده است.</li>}
                  {!data.settings.optOutVerified && <li>روش لغو دریافت تأیید نشده است.</li>}
                  {data.campaigns
                    .filter((c) => c.status === 'paused')
                    .map((c) => (
                      <li key={c.id}>
                        <Button
                          size="sm"
                          variant="link"
                          onClick={() => {
                            setReportId(c.id);
                            setCompose(false);
                            setTab('campaigns');
                          }}
                        >
                          {c.name} · متوقف
                        </Button>
                      </li>
                    ))}
                </ul>
              </Panel>
            </TabsContent>
            <TabsContent value="members">
              <Members
                perform={perform}
                onAudience={newAudience}
                customerId={params.get('customerId')}
              />
            </TabsContent>
            <TabsContent value="campaigns" className="space-y-4">
              {compose ? (
                <CampaignComposer
                  key={composeVersion}
                  data={data}
                  perform={perform}
                  initialAudience={initialAudience}
                  orderId={params.get('orderId')}
                  onSettings={() => setTab('settings')}
                  onReview={(id) => {
                    setReportId(id);
                    setCompose(false);
                  }}
                />
              ) : reportId ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => setReportId(null)}>
                    بازگشت به کمپین‌ها
                  </Button>
                  <CampaignReport key={reportId} id={reportId} perform={perform} />
                </>
              ) : (
                <Panel title="کمپین‌ها و پیام‌های اخیر">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">نام</TableHead>
                        <TableHead scope="col">نوع</TableHead>
                        <TableHead scope="col">وضعیت</TableHead>
                        <TableHead scope="col">زمان</TableHead>
                        <TableHead scope="col">برآورد هزینه</TableHead>
                        <TableHead scope="col">عملیات</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.campaigns.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell>{c.name}</TableCell>
                          <TableCell>{c.kind === 'service' ? 'خدماتی' : 'تبلیغاتی'}</TableCell>
                          <TableCell>{SMS_LABELS[c.status] ?? c.status}</TableCell>
                          <TableCell>{when(c.scheduledAt)}</TableCell>
                          <TableCell>{money(c.estimatedRials)}</TableCell>
                          <TableCell>
                            <Button variant="outline" size="sm" onClick={() => setReportId(c.id)}>
                              مرور و گزارش
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {!data.campaigns.length && <p>هنوز کمپینی ساخته نشده است.</p>}
                </Panel>
              )}
            </TabsContent>
            <TabsContent value="templates" className="space-y-4">
              <p className="text-xs text-muted-foreground">
                ویرایش، نسخه جدید ایجاد می‌کند؛ پیام‌های مرورشده متن قبلی را حفظ می‌کنند.
              </p>
              {data.templates.map((t) => (
                <TemplateEditor key={t.id} template={t} perform={perform} />
              ))}
            </TabsContent>
            {admin && (
              <TabsContent value="settings">
                <SettingsPanel
                  key={JSON.stringify(data.settings)}
                  settings={data.settings}
                  hasKey={data.hasKey}
                  perform={perform}
                />
              </TabsContent>
            )}
          </Tabs>
        )
      )}
    </div>
  );
}
