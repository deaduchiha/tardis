import type { ReactNode } from 'react';
import { numberToPersianWords } from '@/lib/number-to-persian-words';

export interface PayslipPrintLine {
  label: string;
  /** e.g. «۵۰٪ از سود ۱۲٬۰۰۰٬۰۰۰ تومان» */
  detail: string;
  amount: number;
}

export interface PayslipPrintProps {
  formNumber: number;
  periodLabel: string;
  paymentDate: string;
  paymentMethodLabel: string;
  employeeName: string;
  fatherName: string;
  nationalId: string;
  department: string;
  baseSalary: number;
  commissionLines: PayslipPrintLine[];
  bonus: number;
  bonusNote: string;
  deductions: number;
  deductionNote: string;
  netAmount: number;
  /** «نسخه کارمند» or «نسخه فروشگاه» */
  copyLabel: string;
  storeName?: string;
}

function formatMoney(n: number) {
  return new Intl.NumberFormat('fa-IR').format(n);
}

function Divider() {
  return <div className="border-t border-dashed border-neutral-500 my-2" />;
}

/** Label on the right, value on the left — same rhythm as the invoice receipt. */
function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div
      className="grid w-full gap-2 py-0.5"
      style={{ gridTemplateColumns: '1fr auto', direction: 'rtl' }}
    >
      <span
        className={`text-right text-[23px] leading-snug text-neutral-600 ${bold ? 'font-bold text-neutral-900 text-[26px]' : ''}`}
      >
        {label}
      </span>
      <span
        className={`text-left text-[23px] text-neutral-900 leading-snug ${bold ? 'text-[26px] font-bold' : 'font-semibold'}`}
        dir="ltr"
      >
        {value}
      </span>
    </div>
  );
}

/** Empty bordered box for a wet signature or a fingerprint. */
function SignatureBox({ title, nameLabel }: { title: string; nameLabel: string }) {
  return (
    <div className="border-2 border-neutral-900 p-2 flex flex-col gap-2 min-h-[170px]">
      <div className="text-right text-[24px] font-bold">{title}</div>
      <div className="text-right text-[21px] text-neutral-700">{nameLabel}: ……………………………</div>
      <div className="mt-auto text-right text-[21px] text-neutral-700">امضا:</div>
    </div>
  );
}

/** Payslip body shared by the thermal print document and any live preview. */
export function PayslipReceiptBody(props: PayslipPrintProps): ReactNode {
  const storeName = props.storeName?.trim() || 'فروشگاه تاردیس';
  const words = `${numberToPersianWords(props.netAmount)} تومان`;

  return (
    <div data-receipt className="flex flex-col gap-3 text-neutral-900 text-[24px] leading-snug">
      <div className="text-center border-b-2 border-neutral-900 pb-2">
        <h1 className="m-0 text-[34px] font-bold leading-tight text-neutral-900">{storeName}</h1>
        <p className="m-0 mt-1 text-[24px] font-bold text-neutral-700">
          فرم پرداخت و دریافت حقوق ماهانه
        </p>
        <p className="m-0 mt-1 text-[20px] text-neutral-500">{props.copyLabel}</p>
      </div>

      <div className="space-y-0.5">
        <Row label="شماره فرم" value={`#${props.formNumber}`} bold />
        <Row label="دوره حقوق" value={props.periodLabel} />
        <Row label="تاریخ پرداخت" value={props.paymentDate} />
        <Row label="روش پرداخت" value={props.paymentMethodLabel} />
      </div>

      <Divider />

      <div className="text-right space-y-1 text-[23px] leading-relaxed">
        <p className="m-0">
          اینجانب <b>{props.employeeName}</b> فرزند <b>{props.fatherName || '…………'}</b>
        </p>
        <p className="m-0">
          به شماره ملی <b dir="ltr">{props.nationalId || '…………………'}</b> شاغل در بخش{' '}
          <b>{props.department || '…………'}</b>
        </p>
        <p className="m-0 text-[21px] text-neutral-700">
          تأیید می‌نمایم مبلغ زیر بابت حقوق و پورسانت دوره فوق محاسبه و به اینجانب پرداخت گردیده است.
        </p>
      </div>

      <Divider />

      <div className="space-y-1">
        <Row label="مبلغ حقوق ثابت" value={`${formatMoney(props.baseSalary)} ت`} />
        {props.commissionLines.map((line) => (
          <div key={line.label} className="py-0.5">
            <Row label={line.label} value={`${formatMoney(line.amount)} ت`} />
            {line.detail ? (
              <p className="m-0 text-right text-[19px] text-neutral-500">{line.detail}</p>
            ) : null}
          </div>
        ))}
        {props.bonus > 0 ? (
          <Row
            label={props.bonusNote ? `پاداش (${props.bonusNote})` : 'پاداش'}
            value={`${formatMoney(props.bonus)} ت`}
          />
        ) : null}
        {props.deductions > 0 ? (
          <Row
            label={props.deductionNote ? `کسورات (${props.deductionNote})` : 'کسورات'}
            value={`-${formatMoney(props.deductions)} ت`}
          />
        ) : null}
      </div>

      <div className="border-2 border-neutral-900 p-2">
        <Row label="مجموع کل دریافتی" value={`${formatMoney(props.netAmount)} ت`} bold />
      </div>

      <div className="text-right text-[23px]">
        <span className="font-bold">مبلغ به حروف: </span>
        {words}
      </div>

      <p className="m-0 text-right text-[20px] text-neutral-700">
        دریافت مبلغ فوق بابت حقوق و مزایای دوره ذکرشده مورد تأیید اینجانب است.
      </p>

      <div className="grid grid-cols-1 gap-3 mt-2">
        <SignatureBox title="دریافت‌کننده" nameLabel="نام و نام خانوادگی" />
        <SignatureBox title="مدیریت تاردیس" nameLabel="نام و نام خانوادگی" />
      </div>

      <div className="text-right text-[21px] text-neutral-600">تاریخ امضا: ……… / ……… / ………</div>

      <div className="text-center text-[19px] text-neutral-400 border-t border-dashed border-neutral-400 pt-2">
        {storeName} • IT&apos;S BIGGER ON THE INSIDE
      </div>
      <div aria-hidden="true" className="h-12 shrink-0" />
    </div>
  );
}

/** Full HTML document used by the thermal raster print pipeline. */
export function PayslipPrint(props: PayslipPrintProps): ReactNode {
  return (
    <html dir="rtl" lang="fa">
      <head>
        <meta charSet="utf-8" />
        <title>{`فیش حقوق ${props.formNumber}`}</title>
        <style>
          {`
            * { box-sizing: border-box; }
            html, body {
              width: 576px;
              max-width: 576px;
              margin: 0;
              padding: 0;
              direction: rtl;
              unicode-bidi: isolate;
              font-family: Arad, Tahoma, sans-serif;
              -webkit-font-smoothing: antialiased;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            [data-receipt] {
              width: 576px;
              max-width: 576px;
              margin: 0;
              padding: 16px 16px 72px;
            }
          `}
        </style>
      </head>
      <body className="bg-white m-0 p-0">
        <PayslipReceiptBody {...props} />
      </body>
    </html>
  );
}
