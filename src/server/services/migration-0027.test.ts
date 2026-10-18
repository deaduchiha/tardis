import { expect, it } from 'bun:test';
import { createTestDbAt } from '@/server/test-utils/test-db';

it('turns pool commission rules into personal ones without touching frozen payslips', async () => {
  const { db, cleanup, migrateFully } = await createTestDbAt('0026_invoice_staff_shares');
  try {
    await db.$client.batch(
      [
        "INSERT INTO employees (id,firstName,lastName,isActive,createdAt,updatedAt) VALUES (1,'امیر','',1,1,1)",
        "INSERT INTO salary_plans (id,employeeId,baseSalary,effectiveFrom,createdAt) VALUES (1,1,1000,'1405-01',1)",
        "INSERT INTO commission_rules (id,planId,label,invoiceTypes,scope,rateBp,sortOrder) VALUES (1,1,'استخر','[\"service\"]','all',1000,0),(2,1,'شخصی','[\"sell\"]','own',500,1)",
        "INSERT INTO payslips (id,formNumber,employeeId,periodKey,periodStart,periodEnd,baseSalary,commissionTotal,netAmount,status,createdAt,updatedAt) VALUES (1,1,1,'1405-07',1,2,1000,200,1200,'finalized',1,1)",
        "INSERT INTO payslip_lines (id,payslipId,ruleId,label,invoiceTypes,rateBp,basisAmount,amount,invoiceCount) VALUES (1,1,1,'استخر','[\"service\"]',1000,2000,200,3)",
      ],
      'write',
    );
    await migrateFully();

    const rules = (
      await db.$client.execute('SELECT id,scope,rateBp FROM commission_rules ORDER BY id')
    ).rows;
    expect(rules.map((row) => row.scope)).toEqual(['own', 'own']);
    expect(rules.map((row) => row.rateBp)).toEqual([1000, 500]);

    // What was already paid out is history: unchanged
    expect(
      (await db.$client.execute('SELECT amount,basisAmount FROM payslip_lines')).rows[0],
    ).toMatchObject({
      amount: 200,
      basisAmount: 2000,
    });
    expect((await db.$client.execute('SELECT netAmount FROM payslips')).rows[0]!.netAmount).toBe(
      1200,
    );
  } finally {
    cleanup();
  }
});
