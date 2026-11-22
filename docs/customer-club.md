# Customer club

The customer club is available in the Sales sidebar. Customers and invoices link to the relevant member or order workflow. Only the host owns the queue and Kavenegar credentials; clients use the authenticated API.

## Initial setup

1. Restart the updated host so migration `0028_customer_club` creates the new tables. Existing customer and financial records are preserved.
2. As an administrator, open **باشگاه مشتریان → تنظیمات**. Create a Kavenegar account and obtain a sender and API key. Save the key, then check the connection and balance.
3. Enter the shop name, telephone, pickup hours, sender, current per-part tariff, and maximum campaign budget. UI amounts use tomans; provider amounts and stored costs use rials.
4. Send a paid test message to your own number. Verify the sender's receiving, blocking/unsubscribe mechanism, and permitted service-message use with Kavenegar. Enter the actual unsubscribe instructions and explicitly verify these capabilities.
5. Enable sending. Account setup and live provider tests require your Kavenegar account; the automated tests use a fake provider and do not send SMS.

Keep the host running and online for scheduled sends. Quiet hours default to 20:00–09:00 Tehran time. The final review shows the actual allowed sending time. Promotions more than two hours overdue pause for renewed review. Expired offers are skipped; birthday-today messages never carry into the following day.

## Consent and audiences

Existing contacts do not automatically have promotional permission. In **اعضا → ترجیحات و تاریخچه**, record the customer's permission, source, tags, and service-message preference. The permission belongs to the normalized phone number; changing a phone number requires fresh consent. Equivalent Iranian number formats and Persian/Arabic digits are normalized for eligibility and deduplication.

Promotions require permission and exclude local/provider suppressions. Default limits are one promotional message per seven days and four per Persian calendar month, including birthday offers. Service messages are individual messages using administrator-approved templates. Supplier-only contacts are excluded from general audience searches.

Select specific rows across pages, choose all matching results, or save filters as a group. Preparing a campaign freezes the eligible recipients and personalized text. New customers cannot silently enter an already-reviewed send. Eligibility is checked again before dispatch.

## Personalization

Use `{greeting}` for a complete salutation: `رضا عزیز` or `مشتری گرامی`. `{first_name}` falls back to `مشتری`, so `{first_name} عزیز` remains readable for missing names. `{full_name}` falls back to `مشتری گرامی`.

Other fields are inserted through the labeled variable menu. Required values used by a template must be present. Missing fields remain visible as `{shop_phone}` or similar placeholders, are described in Persian, and block preparation. Shop telephone/name/pickup hours are set in club Settings. No phone requirement is imposed on templates that do not reference it. Incomplete examples do not display a misleading final segment estimate.

## Sending and order readiness

Campaign creation separates audience, message, time/budget, and final approval. Review recipient exclusions, exact rendered texts, estimated segments, and estimated cost before checking the confirmation box. Estimates depend on the configured tariff; final provider-reported charges are shown separately. Delivery is not a read receipt.

For an order, open its invoice and choose the ready/SMS action. Marking ready saves fulfillment independently of payment. Closing the message review does not send SMS or undo readiness. A new readiness version prevents accidental duplicate notices. Collected, canceled, or no-longer-ready orders do not receive queued pickup notifications. An intentional resend must be explicitly selected.

Pausing or canceling stops remaining work; messages already accepted by the provider may still arrive. Refreshing a paused review updates only unsent recipients and requires renewed confirmation. Ambiguous timeouts remain **نیازمند بررسی** and are reconciled using stable local/provider IDs, without blind resend.

Record a paid invoice against a promotional campaign to track an explicitly reported redemption. This records the relationship; it does not change discounts or claim causal attribution.

## Security, restore, and accessibility

API keys are encrypted using Electron's OS-backed `safeStorage` and stored outside the database. Plain-text Linux encryption backends are rejected. Ordinary database backups do not include the key. Restoring a backup disables sending and pauses pending campaigns; review/reconcile before re-enabling.

Administrators configure sending, edit versioned templates, and approve promotions. Accountants can prepare campaigns and approve individual service messages. Technicians cannot access the club or bulk-sending API.

The UI uses compact shadcn controls, Persian RTL layout, isolated phone/code direction, visible labels and descriptions, named selection checkboxes, table column headers, live status/error messages, explicit approval, and keyboard focus restoration for member dialogs. The isolated preview was used to check audience selection, template selection, final review, and consent dialogs. Formal assistive-technology certification and live carrier delivery require separate testing.

Loyalty points, tiers, rewards accounting, automatic birthday sending, hosted always-on scheduling, and automatic discount redemption are intentionally outside this SMS-first release.
