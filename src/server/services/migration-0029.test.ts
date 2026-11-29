import { expect, it } from 'bun:test';
import { createTestDbAt } from '@/server/test-utils/test-db';

it('adds kind column defaulting to salary while preserving existing payslip payments', async () => {
  const { db, cleanup, migrateFully } = await createTestDbAt('0028_customer_club');
  try {
    await db.$client.batch(
      [
        "INSERT INTO employees (id,firstName,lastName,isActive,createdAt,updatedAt) VALUES (1,'امیر','احمدی',1,1,1)",
        "INSERT INTO banks (id,name,balance,createdAt,updatedAt) VALUES (1,'ملی',50000000,1,1)",
        "INSERT INTO payslips (id,formNumber,employeeId,periodKey,periodStart,periodEnd,baseSalary,commissionTotal,netAmount,status,createdAt,updatedAt) VALUES (1,1,1,'1405-07',1,2,10000000,0,10000000,'finalized',1,1)",
        "INSERT INTO payslip_payments (id,payslipId,amount,method,bankId,paidAt,notes,status,clientRequestId,createdAt) VALUES (1,1,4000000,'bank_transfer',1,1700000000,'مرحله اول','active','mig-0029-pay-1',1)",
      ],
      'write',
    );
    await migrateFully();

    const rows = (
      await db.$client.execute(
        'SELECT id,payslipId,amount,kind,paidAt,notes FROM payslip_payments ORDER BY id',
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 1,
      payslipId: 1,
      amount: 4_000_000,
      kind: 'salary',
      paidAt: 1_700_000_000,
      notes: 'مرحله اول',
    });
  } finally {
    cleanup();
  }
});
