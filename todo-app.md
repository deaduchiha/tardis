## Invoices

Each invoice should support:

- **Core fields**
  - **deliveryDate**: تاریخ تحویل
  - **createdDate**: تاریخ ایجاد
  - **totalPrice**: مبلغ کل (auto-calculated from items)
  - **discount**: تخفیف (اختیاری)
  - **paidAmount**: مبلغ پرداخت شده
  - **description**: توضیحات
  - **type**: نوع فاکتور (`sell`, `service`, `repair`, `buy`)
  - **customer**: مشتری (ارجاع به مشتری)
  - **bank**: حساب بانکی (ارجاع به بانک)

- **Items by invoice type**
  - **service**
    - لیست سرویس‌ها: `[ { name, price } ]`
    - مثال: نصب بازی، نصب نرم‌افزار
  - **repair**
    - لیست تعمیرات: `[ { name, description, price } ]`
  - **sell**
    - لیست فروش کالا: `[ { productId, productName, qty, price, totalPrice } ]`
    - **productId**: اجباری است و از لیست محصولات انتخاب می‌شود.
    - **productName**: فقط برای نمایش بوده و از محصول انتخاب‌شده (بر اساس `productId`) خوانده می‌شود، نه ورودی دستی.
    - **qty**:
      - باید از موجودی فعلی محصول (`product.qty`) بیشتر نباشد.
      - اگر `qty` در فاکتور فروش > موجودی باشد، ثبت فاکتور باید خطا بدهد و انجام نشود.
    - `totalPrice` هر آیتم = `qty * price`
  - **buy**
    - لیست خرید کالا: `[ { productId, productName, qty, price } ]`

- **Actions**
  - **Cancel invoice**: برای هر فاکتور یک دکمه "لغو فاکتور" اضافه شود (status = `canceled`).

---

## Products

- **Structure**
  - هر محصول: `{ name, category, qty, price }`
  - **category**: دسته محصول
    - مقادیر مجاز: `secondHand` (دسته دوم)، `new` (نو)، `accessory` (لوازم جانبی)
- **Notes**
  - موجودی (`qty`) باید با فاکتورهای `sell` و `buy` به‌روز شود.
  - هر محصول به‌کمک `category` به یکی از دسته‌های **دسته دوم**، **نو** یا **لوازم جانبی** تعلق دارد.
  - در صفحه محصولات:
    - امکان **فیلتر لیست محصولات بر اساس دسته** (مثلاً یک `Select` برای انتخاب دسته).
    - نمایش **جمع موجودی هر دسته** (مجموع `qty` برای `secondHand`، `new` و `accessory`) برای گزارش‌گیری سریع.
  - برای هر محصول بتوانیم ببینیم:
    - **totalBoughtQty**: مجموع تعداد خریداری‌شده این محصول (از همه فاکتورهای نوع `buy`).
    - **purchaseInvoices**: لیست فاکتورهایی که این محصول در آن‌ها خریداری شده است.
      - ستون‌های پیشنهادی در ویو جزئیات محصول:
        - `invoiceId`
        - `createdDate`
        - `qty`
        - `price`
        - `totalPrice` (qty * price)
        - `bank` (اختیاری برای نمایش منبع پرداخت)
      - این ویو از جدول محصولات (products table) با یک دکمه مثل «مشاهده خریدها» باز شود.

---

## Banks

- **Structure**
  - هر حساب بانکی: `[{ name, balance }]`
- **Notes**
  - موجودی (`balance`) با پرداخت‌ها و دریافت‌های فاکتورها به‌روز شود:
    - برای فاکتورهای نوع `sell`:
      - هر مبلغی که مشتری پرداخت می‌کند (`paidAmount`) به موجودی بانک **اضافه** شود.
    - برای فاکتورهای نوع `buy`:
      - هر مبلغ پرداخت‌شده بابت خرید (`paidAmount`) از موجودی بانک **کسر** شود.
    - پشتیبانی از پرداخت جزئی:
      - اگر فاکتور به‌صورت قسطی یا چند پرداخت انجام شود، هر تراکنش جداگانه روی `balance` اعمال شود.
